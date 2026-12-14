import crypto from "node:crypto";
import type { DbExecutor } from "../../infrastructure/db/client";
import { sha256Hex } from "../../infrastructure/security/crypto";

/**
 * Section 3.8.4 & 5.6.3: Single-use, short-lived, purpose-bound OTP challenge issuer.
 * Login OTP cannot be reused as Withdrawal OTP.
 */
export async function issuePurposeBoundOtp(
  tx: DbExecutor,
  params: {
    userId: string;
    purpose: "LOGIN" | "PHONE_VERIFY" | "WITHDRAWAL_CONFIRM" | "RECOVERY";
    destinationMasked: string;
  },
): Promise<{ challengeId: string; demoOtpCode: string; expiresAt: string }> {
  const code = String(crypto.randomInt(100000, 999999));
  const challengeHash = sha256Hex(`${params.purpose}:${code}`);
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();

  const res = await tx.query<{ id: string }>(
    `INSERT INTO otp_challenges (user_id, purpose, challenge_hash, destination_masked, provider_name, max_attempts, expires_at)
     VALUES ($1, $2, $3, $4, 'sms-primary-sandbox', 5, $5)
     RETURNING id`,
    [params.userId, params.purpose, challengeHash, params.destinationMasked, expiresAt],
  );

  // In non-production demo mode only, expose OTP code cleanly via dev response helper; never log in production logs.
  return {
    challengeId: res.rows[0].id,
    demoOtpCode: code,
    expiresAt,
  };
}

export async function verifyPurposeBoundOtp(
  tx: DbExecutor,
  params: {
    challengeId: string;
    userId: string;
    purpose: "LOGIN" | "PHONE_VERIFY" | "WITHDRAWAL_CONFIRM" | "RECOVERY";
    otpCode: string;
  },
): Promise<{ ok: true } | { ok: false; code: "OTP_INVALID" | "OTP_EXPIRED" | "OTP_REPLAYED" }> {
  const res = await tx.query<{
    id: string;
    user_id: string;
    purpose: string;
    challenge_hash: string;
    attempts: number;
    max_attempts: number;
    expires_at: string;
    consumed_at: string | null;
    revoked_at: string | null;
  }>(
    `SELECT id, user_id, purpose, challenge_hash, attempts, max_attempts, expires_at::TEXT, consumed_at::TEXT, revoked_at::TEXT
     FROM otp_challenges
     WHERE id = $1
     FOR UPDATE`,
    [params.challengeId],
  );

  if (res.rows.length === 0) return { ok: false, code: "OTP_INVALID" };
  const row = res.rows[0];
  if (row.user_id !== params.userId || row.purpose !== params.purpose) {
    return { ok: false, code: "OTP_INVALID" };
  }
  if (row.consumed_at) return { ok: false, code: "OTP_REPLAYED" };
  if (row.revoked_at || new Date(row.expires_at).getTime() < Date.now() || row.attempts >= row.max_attempts) {
    return { ok: false, code: "OTP_EXPIRED" };
  }

  const candidateHash = sha256Hex(`${params.purpose}:${params.otpCode.trim()}`);
  if (candidateHash !== row.challenge_hash) {
    await tx.query(`UPDATE otp_challenges SET attempts = attempts + 1 WHERE id = $1`, [row.id]);
    return { ok: false, code: "OTP_INVALID" };
  }

  await tx.query(`UPDATE otp_challenges SET consumed_at = now() WHERE id = $1`, [row.id]);
  return { ok: true };
}
