import { cookies } from "next/headers";
import type { NextRequest } from "next/server";
import type { DbExecutor } from "../db/client";
import { withSystemContext } from "../db/client";
import { maskEmail, sha256Hex } from "../security/crypto";
import { getAuthenticatedCustomer } from "../security/session";

export const REG_EMAIL_PROOF_COOKIE = "ss_reg_email_proof";
export const ADMIN_REG_EMAIL_PROOF_COOKIE = "ss_admin_reg_email_proof";

export function getRequestContextHints(req: NextRequest): {
  ipAddress: string;
  sessionHint: string;
} {
  const fwd = req.headers.get("x-forwarded-for");
  const ipAddress = (fwd ? fwd.split(",")[0].trim() : req.headers.get("x-real-ip")?.trim()) || "127.0.0.1";
  const ua = req.headers.get("user-agent") || "unknown-ua";
  const sessionCookie =
    req.cookies.get("ss_customer_session")?.value || req.cookies.get(REG_EMAIL_PROOF_COOKIE)?.value || "";
  const sessionHint = sessionCookie ? sessionCookie.slice(0, 24) : `${ipAddress}:${ua.slice(0, 64)}`;
  return { ipAddress, sessionHint };
}

export async function setVerificationProofCookie(name: string, token: string): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(name, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 30 * 60,
    secure: process.env.NODE_ENV === "production",
  });
}

export async function clearRegistrationProofCookies(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(REG_EMAIL_PROOF_COOKIE);
}

export async function consumeEmailRegistrationProofInTx(
  tx: DbExecutor,
  params: {
    normalizedEmail: string;
    emailProofToken: string;
  },
): Promise<
  | {
      ok: true;
      emailVerifiedAt: string;
      consumedProofId: string;
    }
  | {
      ok: false;
      code: "VERIFICATION_INCOMPLETE" | "OTP_REPLAYED" | "OTP_EXPIRED";
      message: string;
    }
> {
  const emailHash = sha256Hex(params.emailProofToken);

  const emailRes = await tx.query<{
    id: string;
    channel: string;
    target_normalized: string;
    verified_at: string;
    expires_at: string;
    consumed_at: string | null;
    revoked_at: string | null;
  }>(
    `SELECT id, channel, target_normalized, verified_at::TEXT, expires_at::TEXT, consumed_at::TEXT, revoked_at::TEXT
     FROM verification_proofs
     WHERE proof_token_hash = $1
     FOR UPDATE`,
    [emailHash],
  );

  if (emailRes.rows.length === 0) {
    return {
      ok: false,
      code: "VERIFICATION_INCOMPLETE",
      message: "Email verification proof is missing or invalid. Please verify your email via 6-digit OTP.",
    };
  }
  const eRow = emailRes.rows[0];
  if (eRow.consumed_at) {
    return { ok: false, code: "OTP_REPLAYED", message: "Email verification proof was already used." };
  }
  if (eRow.revoked_at || new Date(eRow.expires_at).getTime() < Date.now()) {
    return { ok: false, code: "OTP_EXPIRED", message: "Email verification expired. Please verify again." };
  }
  if (eRow.channel !== "EMAIL" || eRow.target_normalized.toLowerCase() !== params.normalizedEmail.toLowerCase()) {
    return {
      ok: false,
      code: "VERIFICATION_INCOMPLETE",
      message: "Verified email does not match the email address entered in the form.",
    };
  }

  await tx.query(`UPDATE verification_proofs SET consumed_at = now() WHERE id = $1`, [eRow.id]);

  return {
    ok: true,
    emailVerifiedAt: eRow.verified_at,
    consumedProofId: eRow.id,
  };
}

export async function getVerificationStatusForRequest(req: NextRequest) {
  const customer = await getAuthenticatedCustomer();
  if (customer) {
    const row = await withSystemContext(async (tx) => {
      const res = await tx.query<{
        email: string | null;
        email_verified_at: string | null;
      }>(`SELECT email::TEXT, email_verified_at::TEXT FROM users WHERE id = $1`, [customer.userId]);
      return res.rows[0] ?? null;
    });
    const emailVerified = Boolean(row?.email_verified_at);
    return {
      mode: "AUTHENTICATED" as const,
      emailVerified,
      emailVerifiedAt: row?.email_verified_at ?? null,
      emailMasked: row?.email ? maskEmail(row.email) : null,
      registrationReady: emailVerified,
    };
  }

  const emailProof =
    req.cookies.get(REG_EMAIL_PROOF_COOKIE)?.value || req.headers.get("x-email-proof") || "";

  const proofState = await withSystemContext(async (tx) => {
    let emailVerifiedAt: string | null = null;
    let emailMasked: string | null = null;

    if (emailProof) {
      const e = await tx.query<{ target_normalized: string; verified_at: string }>(
        `SELECT target_normalized, verified_at::TEXT
         FROM verification_proofs
         WHERE proof_token_hash = $1 AND channel = 'EMAIL' AND consumed_at IS NULL AND revoked_at IS NULL AND expires_at > now()`,
        [sha256Hex(emailProof)],
      );
      if (e.rows[0]) {
        emailVerifiedAt = e.rows[0].verified_at;
        emailMasked = maskEmail(e.rows[0].target_normalized);
      }
    }

    const emailVerified = Boolean(emailVerifiedAt);
    return {
      emailVerified,
      emailVerifiedAt,
      emailMasked,
      registrationReady: emailVerified,
    };
  });

  return {
    mode: "PRE_REGISTRATION" as const,
    ...proofState,
  };
}
