import { NextRequest } from "next/server";
import { z } from "zod";
import { apiError, apiSuccess } from "@/contracts/api";
import { withSystemContext } from "@/infrastructure/db/client";
import { ensureDemoSeeded } from "@/infrastructure/db/seed";
import { verifyPassword } from "@/infrastructure/security/crypto";
import { createCustomerSession, revokeCustomerSession } from "@/infrastructure/security/session";
import { handleRouteError } from "@/infrastructure/http/routeHelpers";
import { normalizePhoneE164 } from "@/infrastructure/security/otpEnvelope";

const LoginSchema = z.object({
  identifier: z.string().min(3),
  password: z.string().min(1),
});

export async function POST(req: NextRequest) {
  try {
    await ensureDemoSeeded();
    const input = LoginSchema.parse(await req.json());
    const idTrimmed = input.identifier.trim();
    const phoneCandidate = /^[+\d][\d\s-]{8,15}$/.test(idTrimmed) ? normalizePhoneE164(idTrimmed) : idTrimmed;

    const user = await withSystemContext(async (tx) => {
      const res = await tx.query<{
        id: string;
        customer_code: string;
        password_hash: string | null;
        status: string;
        legal_name_verified: boolean;
        full_legal_name: string;
        preferred_language: string;
        onboarding_step: number;
        onboarding_completed_at: string | null;
        latest_kyc_status: string | null;
      }>(
        `SELECT u.id, u.customer_code, u.password_hash, u.status::TEXT, u.legal_name_verified,
                COALESCE(p.full_legal_name, 'Customer') AS full_legal_name,
                COALESCE(p.preferred_language, 'en') AS preferred_language,
                COALESCE(p.onboarding_step, 1) AS onboarding_step,
                p.onboarding_completed_at::TEXT,
                (SELECT iv.status::TEXT FROM identity_verifications iv
                 WHERE iv.user_id = u.id ORDER BY iv.created_at DESC LIMIT 1) AS latest_kyc_status
         FROM users u
         LEFT JOIN user_profiles p ON p.user_id = u.id
         WHERE (LOWER(u.email::TEXT) = LOWER($1) OR u.phone_e164 = $1 OR u.phone_e164 = $2 OR UPPER(u.customer_code) = UPPER($1))
           AND u.archived_at IS NULL
         LIMIT 1`,
        [idTrimmed, phoneCandidate],
      );
      return res.rows[0] ?? null;
    });

    if (!user || !user.password_hash) {
      return apiError("INVALID_CREDENTIALS", "Invalid phone/email or password.");
    }
    if (user.status === "SUSPENDED" || user.status === "CLOSED") {
      return apiError("ACCOUNT_SUSPENDED", "This account is currently suspended or closed.");
    }

    const ok = await verifyPassword(user.password_hash, input.password);
    if (!ok) {
      return apiError("INVALID_CREDENTIALS", "Invalid phone/email or password.");
    }

    await createCustomerSession({
      userId: user.id,
      userAgent: req.headers.get("user-agent") ?? undefined,
    });

    return apiSuccess({
      userId: user.id,
      customerCode: user.customer_code,
      fullLegalName: user.full_legal_name,
      preferredLanguage: user.preferred_language,
      onboardingStep: user.onboarding_step,
      onboardingCompleted: Boolean(user.onboarding_completed_at),
      kycVerified: Boolean(user.legal_name_verified) || user.latest_kyc_status === "VERIFIED",
      kycStatus: user.latest_kyc_status ?? "NOT_SUBMITTED",
    });
  } catch (err) {
    return handleRouteError(err);
  }
}

export async function DELETE() {
  await revokeCustomerSession();
  return apiSuccess({ loggedOut: true });
}
