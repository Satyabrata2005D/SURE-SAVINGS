import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { z } from "zod";
import { apiError, apiSuccess } from "@/contracts/api";
import { withSystemContext, withUserContext } from "@/infrastructure/db/client";
import { handleRouteError, requireCustomer } from "@/infrastructure/http/routeHelpers";
import { createCustomerSession, revokeCustomerSession } from "@/infrastructure/security/session";
import { issuePurposeBoundOtp, verifyPurposeBoundOtp } from "@/integrations/notifications";
import { maskPhone } from "@/infrastructure/security/crypto";
import { normalizePhoneE164, signOtpEnvelope, verifyOtpEnvelope } from "@/infrastructure/security/otpEnvelope";

const SendPreauthOtpSchema = z.object({
  action: z.literal("SEND_REGISTER_OTP"),
  phone: z.string().regex(/^\+?[0-9\s-]{10,16}$/, "Valid 10-digit Indian mobile number required"),
});

const VerifyPreauthOtpSchema = z.object({
  action: z.literal("VERIFY_REGISTER_OTP"),
  phone: z.string().min(10).max(16),
  otpCode: z.string().length(6),
  challengeToken: z.string().min(12),
});

const SendLoginOtpSchema = z.object({
  action: z.literal("SEND_LOGIN_OTP"),
  phone: z.string().min(10).max(16),
});

const VerifyLoginOtpSchema = z.object({
  action: z.literal("VERIFY_LOGIN_OTP"),
  challengeId: z.string().uuid(),
  userId: z.string().uuid(),
  otpCode: z.string().length(6),
});

const SendOtpSchema = z.object({
  purpose: z.enum(["LOGIN", "PHONE_VERIFY", "WITHDRAWAL_CONFIRM", "RECOVERY"]),
  phone: z.string().optional(),
});

const VerifyOtpSchema = z.object({
  challengeId: z.string().uuid(),
  purpose: z.enum(["LOGIN", "PHONE_VERIFY", "WITHDRAWAL_CONFIRM", "RECOVERY"]),
  otpCode: z.string().length(6),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();

    // REG-04: Pre-registration mobile OTP verification (stateless HMAC-signed challenge)
    if (body?.action === "SEND_REGISTER_OTP") {
      const input = SendPreauthOtpSchema.parse(body);
      const phoneE164 = normalizePhoneE164(input.phone);
      const dup = await withSystemContext((tx) =>
        tx.query(`SELECT id FROM users WHERE phone_e164 = $1 AND archived_at IS NULL`, [phoneE164]),
      );
      if (dup.rows.length > 0) {
        return apiError("PHONE_EXISTS", "This phone number is already registered (one number per account).");
      }
      const code = String(crypto.randomInt(100000, 999999));
      const exp = String(Date.now() + 10 * 60 * 1000);
      const nonce = crypto.randomBytes(6).toString("hex");
      const codeHash = crypto.createHash("sha256").update(`REGISTER:${phoneE164}:${code}:${nonce}`).digest("hex");
      const challengeToken = signOtpEnvelope({
        purpose: "REGISTER_CHALLENGE",
        phone: phoneE164,
        nonce,
        codeHash,
        exp,
      });
      return apiSuccess({
        challengeToken,
        phoneMasked: maskPhone(phoneE164),
        expiresAt: new Date(Number(exp)).toISOString(),
        ...(process.env.SURE_SAVINGS_ENV !== "PRODUCTION" ? { sandboxDemoOtp: code } : {}),
      });
    }

    if (body?.action === "VERIFY_REGISTER_OTP") {
      const input = VerifyPreauthOtpSchema.parse(body);
      const phoneE164 = normalizePhoneE164(input.phone);
      const check = verifyOtpEnvelope(input.challengeToken, "REGISTER_CHALLENGE");
      if (!check.ok || check.payload.phone !== phoneE164) {
        return apiError("OTP_EXPIRED", "OTP challenge is invalid or expired. Request a new code.");
      }
      const candidateHash = crypto
        .createHash("sha256")
        .update(`REGISTER:${phoneE164}:${input.otpCode.trim()}:${check.payload.nonce}`)
        .digest("hex");
      if (candidateHash !== check.payload.codeHash) {
        return apiError("OTP_INVALID", "Invalid 6-digit OTP code.");
      }
      const verifiedPhoneToken = signOtpEnvelope({
        purpose: "REGISTER_VERIFIED",
        phone: phoneE164,
        exp: String(Date.now() + 30 * 60 * 1000),
      });
      return apiSuccess({
        verified: true,
        phoneMasked: maskPhone(phoneE164),
        verifiedPhoneToken,
      });
    }

    // REG-10: Returning customer phone OTP login
    if (body?.action === "SEND_LOGIN_OTP") {
      const input = SendLoginOtpSchema.parse(body);
      const phoneE164 = normalizePhoneE164(input.phone);
      const userRow = await withSystemContext(async (tx) => {
        const res = await tx.query<{ id: string; customer_code: string; status: string }>(
          `SELECT id, customer_code, status::TEXT FROM users WHERE phone_e164 = $1 AND archived_at IS NULL LIMIT 1`,
          [phoneE164],
        );
        if (res.rows.length === 0) return null;
        const u = res.rows[0];
        if (u.status === "SUSPENDED" || u.status === "CLOSED") return { suspended: true as const };
        const issued = await issuePurposeBoundOtp(tx, {
          userId: u.id,
          purpose: "LOGIN",
          destinationMasked: maskPhone(phoneE164),
        });
        return { userId: u.id, customerCode: u.customer_code, issued };
      });
      if (!userRow) return apiError("INVALID_CREDENTIALS", "No customer account matches that mobile number.");
      if ("suspended" in userRow) return apiError("ACCOUNT_SUSPENDED", "This account is suspended or closed.");
      return apiSuccess({
        challengeId: userRow.issued.challengeId,
        userId: userRow.userId,
        phoneMasked: maskPhone(phoneE164),
        expiresAt: userRow.issued.expiresAt,
        ...(process.env.SURE_SAVINGS_ENV !== "PRODUCTION" ? { sandboxDemoOtp: userRow.issued.demoOtpCode } : {}),
      });
    }

    if (body?.action === "VERIFY_LOGIN_OTP") {
      const input = VerifyLoginOtpSchema.parse(body);
      const res = await withSystemContext(async (tx) => {
        const verified = await verifyPurposeBoundOtp(tx, {
          challengeId: input.challengeId,
          userId: input.userId,
          purpose: "LOGIN",
          otpCode: input.otpCode,
        });
        if (!verified.ok) return { ok: false as const, code: verified.code };
        const u = await tx.query<{
          customer_code: string;
          full_legal_name: string;
          preferred_language: string;
          onboarding_step: number;
          onboarding_completed_at: string | null;
        }>(
          `SELECT u.customer_code, COALESCE(p.full_legal_name, 'Customer') AS full_legal_name,
                  COALESCE(p.preferred_language, 'en') AS preferred_language,
                  COALESCE(p.onboarding_step, 1) AS onboarding_step,
                  p.onboarding_completed_at::TEXT
           FROM users u LEFT JOIN user_profiles p ON p.user_id = u.id WHERE u.id = $1`,
          [input.userId],
        );
        return { ok: true as const, user: u.rows[0] };
      });
      if (!res.ok) return apiError(res.code, "Invalid or expired login OTP.");
      await createCustomerSession({
        userId: input.userId,
        userAgent: req.headers.get("user-agent") ?? undefined,
      });
      return apiSuccess({
        verified: true,
        userId: input.userId,
        customerCode: res.user?.customer_code,
        fullLegalName: res.user?.full_legal_name,
        preferredLanguage: res.user?.preferred_language,
        onboardingStep: res.user?.onboarding_step ?? 1,
        onboardingCompleted: Boolean(res.user?.onboarding_completed_at),
      });
    }

    if ("challengeId" in body) {
      const input = VerifyOtpSchema.parse(body);
      const auth = await requireCustomer();
      if (!auth.ok) return auth.response;

      const res = await withSystemContext((tx) =>
        verifyPurposeBoundOtp(tx, {
          challengeId: input.challengeId,
          userId: auth.customer.userId,
          purpose: input.purpose,
          otpCode: input.otpCode,
        }),
      );
      if (!res.ok) {
        return apiError(res.code, "OTP verification failed.");
      }
      if (input.purpose === "PHONE_VERIFY") {
        await withSystemContext((tx) =>
          tx.query(`UPDATE users SET phone_verified_at = now() WHERE id = $1`, [auth.customer.userId]),
        );
      }
      return apiSuccess({ verified: true, purpose: input.purpose });
    }

    const input = SendOtpSchema.parse(body);
    const auth = await requireCustomer();
    if (!auth.ok) return auth.response;

    const issued = await withSystemContext((tx) =>
      issuePurposeBoundOtp(tx, {
        userId: auth.customer.userId,
        purpose: input.purpose,
        destinationMasked: maskPhone(input.phone ?? auth.customer.phoneE164 ?? "+919800000000"),
      }),
    );

    return apiSuccess({
      challengeId: issued.challengeId,
      expiresAt: issued.expiresAt,
      purpose: input.purpose,
      ...(process.env.SURE_SAVINGS_ENV !== "PRODUCTION" ? { sandboxDemoOtp: issued.demoOtpCode } : {}),
    });
  } catch (err) {
    return handleRouteError(err);
  }
}

export async function GET() {
  const auth = await requireCustomer();
  if (!auth.ok) return auth.response;
  const sessions = await withUserContext(auth.customer.userId, async (tx) => {
    const res = await tx.query<{
      id: string;
      device_label: string | null;
      issued_at: string;
      last_activity_at: string | null;
      expires_at: string;
    }>(
      `SELECT id, device_label, issued_at::TEXT, last_activity_at::TEXT, expires_at::TEXT
       FROM auth_sessions
       WHERE user_id = $1 AND revoked_at IS NULL AND expires_at > now()
       ORDER BY issued_at DESC`,
      [auth.customer.userId],
    );
    return res.rows.map((r) => ({ ...r, current: r.id === auth.customer.sessionId }));
  });
  return apiSuccess({ sessions });
}

export async function DELETE(req: NextRequest) {
  const sessionId = req.nextUrl.searchParams.get("sessionId") ?? undefined;
  if (!sessionId) {
    await revokeCustomerSession();
    return apiSuccess({ loggedOut: true });
  }
  const auth = await requireCustomer();
  if (!auth.ok) return auth.response;
  await withSystemContext((tx) =>
    tx.query(`UPDATE auth_sessions SET revoked_at = now() WHERE id = $1 AND user_id = $2`, [
      sessionId,
      auth.customer.userId,
    ]),
  );
  return apiSuccess({ revoked: sessionId });
}
