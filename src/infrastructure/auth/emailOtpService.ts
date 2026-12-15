import crypto from "node:crypto";
import type { DbExecutor } from "../db/client";
import { withSystemContext } from "../db/client";
import { generateOpaqueToken, maskEmail, sha256Hex } from "../security/crypto";
import { appendAuditLog } from "../security/audit";
import { normalizeEmailAddress } from "./phone";
import {
  buildEmailOtpTemplate,
  dispatchTransactionalEmail,
  getHttpsEmailRelayConfig,
  SmtpDeliveryError,
  validateSmtpEnvironment,
} from "../notifications/emailAdapter";

export type EmailOtpPurpose =
  | "REGISTER_EMAIL"
  | "EMAIL_VERIFY"
  | "REGISTER_ADMIN_EMAIL"
  | "ADMIN_LOGIN_MFA";

function getOtpHmacKey(): string {
  const key = process.env.OTP_HMAC_SECRET?.trim() || process.env.SESSION_SECRET?.trim();
  if (!key) {
    if (process.env.SURE_SAVINGS_ENV === "PRODUCTION") {
      throw new Error("SECURITY_CONFIG_MISSING: OTP_HMAC_SECRET must be set in PRODUCTION.");
    }
    return "sure-savings-local-otp-hmac-key-2026";
  }
  return key;
}

export function getEmailOtpPolicy() {
  const ttlSeconds = Math.max(60, Math.min(900, Number(process.env.EMAIL_OTP_TTL_SECONDS || 300)));
  const maxAttempts = Math.max(3, Math.min(10, Number(process.env.EMAIL_OTP_MAX_ATTEMPTS || 5)));
  const resendCooldownSeconds = Math.max(
    10,
    Math.min(300, Number(process.env.EMAIL_OTP_RESEND_COOLDOWN_SECONDS || 60)),
  );
  return { ttlSeconds, maxAttempts, resendCooldownSeconds };
}

export function computeEmailOtpDigest(params: {
  normalizedEmail: string;
  purpose: EmailOtpPurpose;
  otpCode: string;
}): string {
  const hmacKey = getOtpHmacKey();
  return crypto
    .createHmac("sha256", hmacKey)
    .update(`${params.purpose}:${params.normalizedEmail}:${params.otpCode.trim()}`, "utf8")
    .digest("hex");
}

function constantTimeHexEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  const bufA = Buffer.from(a, "hex");
  const bufB = Buffer.from(b, "hex");
  if (bufA.length !== bufB.length || bufA.length === 0) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

async function checkAndRecordRateLimit(
  tx: DbExecutor,
  params: {
    action: "EMAIL_SEND" | "EMAIL_VERIFY" | "PHONE_VERIFY";
    targetHash?: string;
    ipHash?: string;
    sessionHintHash?: string;
  },
): Promise<{ allowed: true } | { allowed: false; reason: string; retryAfterSeconds: number }> {
  const windowMinutes = 15;
  const sinceIso = new Date(Date.now() - windowMinutes * 60_000).toISOString();

  const limits =
    params.action === "EMAIL_SEND"
      ? { targetMax: 5, ipMax: 15, sessionMax: 10 }
      : { targetMax: 20, ipMax: 40, sessionMax: 30 };

  if (params.targetHash) {
    const res = await tx.query<{ cnt: string }>(
      `SELECT COUNT(*)::TEXT AS cnt FROM otp_rate_events
       WHERE action = $1 AND target_hash = $2 AND created_at > $3`,
      [params.action, params.targetHash, sinceIso],
    );
    if (Number(res.rows[0]?.cnt || "0") >= limits.targetMax) {
      return {
        allowed: false,
        reason: "Too many verification requests for this identifier. Please wait 15 minutes.",
        retryAfterSeconds: windowMinutes * 60,
      };
    }
  }

  if (params.ipHash) {
    const res = await tx.query<{ cnt: string }>(
      `SELECT COUNT(*)::TEXT AS cnt FROM otp_rate_events
       WHERE action = $1 AND ip_hash = $2 AND created_at > $3`,
      [params.action, params.ipHash, sinceIso],
    );
    if (Number(res.rows[0]?.cnt || "0") >= limits.ipMax) {
      return {
        allowed: false,
        reason: "Too many verification requests from this network. Please retry shortly.",
        retryAfterSeconds: windowMinutes * 60,
      };
    }
  }

  if (params.sessionHintHash) {
    const res = await tx.query<{ cnt: string }>(
      `SELECT COUNT(*)::TEXT AS cnt FROM otp_rate_events
       WHERE action = $1 AND session_hint_hash = $2 AND created_at > $3`,
      [params.action, params.sessionHintHash, sinceIso],
    );
    if (Number(res.rows[0]?.cnt || "0") >= limits.sessionMax) {
      return {
        allowed: false,
        reason: "Verification rate limit reached for this session. Please wait before retrying.",
        retryAfterSeconds: windowMinutes * 60,
      };
    }
  }

  await tx.query(
    `INSERT INTO otp_rate_events (action, target_hash, ip_hash, session_hint_hash)
     VALUES ($1, $2, $3, $4)`,
    [params.action, params.targetHash ?? null, params.ipHash ?? null, params.sessionHintHash ?? null],
  );

  return { allowed: true };
}

export async function sendEmailOtpChallenge(params: {
  email: string;
  purpose: EmailOtpPurpose;
  userId?: string;
  ipAddress?: string;
  sessionHint?: string;
}): Promise<
  | {
      ok: true;
      challengeId: string;
      emailMasked: string;
      expiresAt: string;
      resendAvailableAt: string;
      cooldownSeconds: number;
    }
    | {
        ok: false;
        code:
          | "INVALID_REQUEST"
          | "EMAIL_EXISTS"
          | "SEVEN_SEATS_FULL"
          | "UNAUTHORIZED"
          | "RATE_LIMITED"
          | "PROVIDER_UNAVAILABLE";
        message: string;
        retryAfterSeconds?: number;
        missingEnvVars?: string[];
        smtpCategory?: string;
      }
> {
  let normalizedEmail: string;
  try {
    normalizedEmail = normalizeEmailAddress(params.email);
  } catch (err) {
    return {
      ok: false,
      code: "INVALID_REQUEST",
      message: err instanceof Error ? err.message : "Valid email address is required.",
    };
  }

  // Fail fast before creating challenges or counting cooldown when neither HTTPS relay nor SMTP is configured
  if (process.env.NODE_ENV !== "test" && !getHttpsEmailRelayConfig()) {
    const smtpCheck = validateSmtpEnvironment();
    if (!smtpCheck.ok) {
      return {
        ok: false,
        code: "PROVIDER_UNAVAILABLE",
        message: smtpCheck.invalidSenderIssue
          ? smtpCheck.invalidSenderIssue
          : `Email OTP delivery is unavailable: missing/placeholder ${smtpCheck.missingEnvVars.join(", ")}.`,
        missingEnvVars: smtpCheck.missingEnvVars,
        smtpCategory: smtpCheck.invalidSenderIssue ? "INVALID_SENDER" : "CONFIG_MISSING",
      };
    }
  }

  const policy = getEmailOtpPolicy();
  const targetHash = sha256Hex(`email:${normalizedEmail}`);
  const ipHash = params.ipAddress ? sha256Hex(`ip:${params.ipAddress}`) : undefined;
  const sessionHintHash = params.sessionHint ? sha256Hex(`sess:${params.sessionHint}`) : undefined;

  const prep = await withSystemContext(async (tx) => {
    if (params.purpose === "REGISTER_ADMIN_EMAIL") {
      const seatCount = await tx.query<{ cnt: string }>(
        `SELECT COUNT(*)::TEXT AS cnt FROM admin_accounts WHERE status = 'ACTIVE'`,
      );
      if (Number(seatCount.rows[0]?.cnt ?? "0") >= 7) {
        return {
          ok: false as const,
          code: "SEVEN_SEATS_FULL" as const,
          message:
            "All 7 active admin seats are currently occupied. No new admin can register until an existing admin permanently deletes their account.",
        };
      }
      const existingAdmin = await tx.query<{ id: string }>(
        `SELECT id FROM admin_accounts WHERE email = $1`,
        [normalizedEmail],
      );
      if (existingAdmin.rows.length > 0) {
        return {
          ok: false as const,
          code: "EMAIL_EXISTS" as const,
          message:
            "This admin email ID is already registered. Please sign in to the Admin Portal instead.",
        };
      }
    } else if (params.purpose === "ADMIN_LOGIN_MFA") {
      const existingAdmin = await tx.query<{ id: string; status: string }>(
        `SELECT id, status::TEXT FROM admin_accounts WHERE email = $1`,
        [normalizedEmail],
      );
      if (existingAdmin.rows.length === 0 || existingAdmin.rows[0].status !== "ACTIVE") {
        return {
          ok: false as const,
          code: "UNAUTHORIZED" as const,
          message: "No active admin account matches this email address.",
        };
      }
    } else {
      // Enforce exclusive email ID ownership: once verified & registered, no one else can reuse this email ID
      const existingOwner = await tx.query<{ id: string }>(
        `SELECT id FROM users WHERE email = $1 AND archived_at IS NULL`,
        [normalizedEmail],
      );
      if (existingOwner.rows.some((r) => r.id !== params.userId)) {
        return {
          ok: false as const,
          code: "EMAIL_EXISTS" as const,
          message: "This email ID is already taken. You need to sign in — you do not need to sign up.",
        };
      }
    }

    // Check resend cooldown BEFORE writing rate event or issuing new code
    const recent = await tx.query<{ created_at: string }>(
      `SELECT created_at::TEXT
       FROM email_otp_challenges
       WHERE target_email = $1 AND purpose = $2 AND delivery_status <> 'FAILED'
       ORDER BY created_at DESC
       LIMIT 1`,
      [normalizedEmail, params.purpose],
    );
    if (recent.rows.length > 0) {
      const elapsedMs = Date.now() - new Date(recent.rows[0].created_at).getTime();
      const remainingSec = Math.ceil((policy.resendCooldownSeconds * 1000 - elapsedMs) / 1000);
      if (remainingSec > 0) {
        return {
          ok: false as const,
          code: "RATE_LIMITED" as const,
          message: `Please wait ${remainingSec} seconds before requesting another email OTP.`,
          retryAfterSeconds: remainingSec,
        };
      }
    }

    const rl = await checkAndRecordRateLimit(tx, {
      action: "EMAIL_SEND",
      targetHash,
      ipHash,
      sessionHintHash,
    });
    if (!rl.allowed) {
      return {
        ok: false as const,
        code: "RATE_LIMITED" as const,
        message: rl.reason,
        retryAfterSeconds: rl.retryAfterSeconds,
      };
    }

    // Invalidate previous unconsumed codes when a new code is issued
    await tx.query(
      `UPDATE email_otp_challenges
       SET revoked_at = now()
       WHERE target_email = $1 AND purpose = $2 AND consumed_at IS NULL AND revoked_at IS NULL`,
      [normalizedEmail, params.purpose],
    );

    const rawOtp = String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
    const otpDigest = computeEmailOtpDigest({
      normalizedEmail,
      purpose: params.purpose,
      otpCode: rawOtp,
    });
    const expiresAt = new Date(Date.now() + policy.ttlSeconds * 1000).toISOString();

    const ins = await tx.query<{ id: string; created_at: string }>(
      `INSERT INTO email_otp_challenges (
         user_id, target_email, purpose, otp_hmac_digest, max_attempts, ip_hash, session_hint_hash, expires_at
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id, created_at::TEXT`,
      [
        params.userId ?? null,
        normalizedEmail,
        params.purpose,
        otpDigest,
        policy.maxAttempts,
        ipHash ?? null,
        sessionHintHash ?? null,
        expiresAt,
      ],
    );

    return {
      ok: true as const,
      challengeId: ins.rows[0].id,
      rawOtp,
      expiresAt,
      resendAvailableAt: new Date(Date.now() + policy.resendCooldownSeconds * 1000).toISOString(),
    };
  });

  if (!prep.ok) {
    return prep;
  }

  const purposeLabel =
    params.purpose === "REGISTER_ADMIN_EMAIL"
      ? "Admin Registration"
      : params.purpose === "ADMIN_LOGIN_MFA"
        ? "Admin Portal MFA"
        : params.purpose === "REGISTER_EMAIL"
          ? "Email Registration"
          : "Email Verification";
  const tpl = buildEmailOtpTemplate({
    otpCode: prep.rawOtp,
    ttlMinutes: Math.round(policy.ttlSeconds / 60),
    purposeLabel,
  });

  try {
    const dispatch = await dispatchTransactionalEmail({
      to: normalizedEmail,
      subject: tpl.subject,
      text: tpl.text,
      html: tpl.html,
    });
    await withSystemContext(async (tx) => {
      await tx.query(
        `UPDATE email_otp_challenges SET delivery_provider = $1, delivery_status = 'SENT' WHERE id = $2`,
        [dispatch.provider, prep.challengeId],
      );
      await appendAuditLog(tx, {
        actorType: params.userId ? "CUSTOMER" : "SYSTEM",
        actorId: params.userId ?? null,
        action: "EMAIL_OTP_SENT",
        resourceType: "EMAIL_OTP_CHALLENGE",
        resourceId: prep.challengeId,
        customerId: params.userId ?? null,
        newState: {
          purpose: params.purpose,
          emailMasked: maskEmail(normalizedEmail),
          provider: dispatch.provider,
        },
      });
    });

    return {
      ok: true,
      challengeId: prep.challengeId,
      emailMasked: maskEmail(normalizedEmail),
      expiresAt: prep.expiresAt,
      resendAvailableAt: prep.resendAvailableAt,
      cooldownSeconds: policy.resendCooldownSeconds,
    };
  } catch (err) {
    await withSystemContext((tx) =>
      tx.query(
        `UPDATE email_otp_challenges SET delivery_status = 'FAILED', revoked_at = now() WHERE id = $1`,
        [prep.challengeId],
      ),
    );
    if (err instanceof SmtpDeliveryError) {
      return {
        ok: false,
        code: "PROVIDER_UNAVAILABLE",
        message: err.message,
        missingEnvVars: err.missingEnvVars.length ? err.missingEnvVars : undefined,
        smtpCategory: err.category,
      };
    }
    return {
      ok: false,
      code: "PROVIDER_UNAVAILABLE",
      message: "Unable to deliver email verification code right now. Check SMTP configuration and retry.",
    };
  }
}

export async function verifyEmailOtpChallenge(params: {
  email: string;
  otpCode: string;
  purpose: EmailOtpPurpose;
  challengeId?: string;
  userId?: string;
  ipAddress?: string;
  sessionHint?: string;
}): Promise<
  | {
      ok: true;
      challengeId: string;
      email: string;
      emailMasked: string;
      verifiedAt: string;
      verifiedEmailProof: string;
    }
  | {
      ok: false;
      code:
        | "INVALID_REQUEST"
        | "EMAIL_EXISTS"
        | "OTP_INVALID"
        | "OTP_EXPIRED"
        | "OTP_REPLAYED"
        | "OTP_ATTEMPTS_EXCEEDED"
        | "RATE_LIMITED";
      message: string;
      remainingAttempts?: number;
    }
> {
  let normalizedEmail: string;
  try {
    normalizedEmail = normalizeEmailAddress(params.email);
  } catch (err) {
    return {
      ok: false,
      code: "INVALID_REQUEST",
      message: err instanceof Error ? err.message : "Valid email address is required.",
    };
  }

  const trimmedCode = params.otpCode.trim();
  if (!/^\d{6}$/.test(trimmedCode)) {
    return {
      ok: false,
      code: "OTP_INVALID",
      message: "Enter a valid 6-digit numeric email verification code.",
    };
  }

  const targetHash = sha256Hex(`email:${normalizedEmail}`);
  const ipHash = params.ipAddress ? sha256Hex(`ip:${params.ipAddress}`) : undefined;
  const sessionHintHash = params.sessionHint ? sha256Hex(`sess:${params.sessionHint}`) : undefined;

  return withSystemContext(async (tx) => {
    if (params.purpose === "REGISTER_ADMIN_EMAIL") {
      const existingAdmin = await tx.query<{ id: string }>(
        `SELECT id FROM admin_accounts WHERE email = $1`,
        [normalizedEmail],
      );
      if (existingAdmin.rows.length > 0) {
        return {
          ok: false as const,
          code: "EMAIL_EXISTS" as const,
          message:
            "This admin email ID is already registered. Please sign in to the Admin Portal instead.",
        };
      }
    } else if (params.purpose === "REGISTER_EMAIL" || params.purpose === "EMAIL_VERIFY") {
      const existingOwner = await tx.query<{ id: string }>(
        `SELECT id FROM users WHERE email = $1 AND archived_at IS NULL`,
        [normalizedEmail],
      );
      if (existingOwner.rows.some((r) => r.id !== params.userId)) {
        return {
          ok: false as const,
          code: "EMAIL_EXISTS" as const,
          message: "This email ID is already taken. You need to sign in — you do not need to sign up.",
        };
      }
    }

    const rl = await checkAndRecordRateLimit(tx, {
      action: "EMAIL_VERIFY",
      targetHash,
      ipHash,
      sessionHintHash,
    });
    if (!rl.allowed) {
      return {
        ok: false as const,
        code: "RATE_LIMITED" as const,
        message: rl.reason,
      };
    }

    const res = params.challengeId
      ? await tx.query<{
          id: string;
          target_email: string;
          purpose: string;
          otp_hmac_digest: string;
          attempts_count: number;
          max_attempts: number;
          expires_at: string;
          consumed_at: string | null;
          revoked_at: string | null;
        }>(
          `SELECT id, target_email::TEXT, purpose, otp_hmac_digest, attempts_count, max_attempts,
                  expires_at::TEXT, consumed_at::TEXT, revoked_at::TEXT
           FROM email_otp_challenges
           WHERE id = $1
           FOR UPDATE`,
          [params.challengeId],
        )
      : await tx.query<{
          id: string;
          target_email: string;
          purpose: string;
          otp_hmac_digest: string;
          attempts_count: number;
          max_attempts: number;
          expires_at: string;
          consumed_at: string | null;
          revoked_at: string | null;
        }>(
          `SELECT id, target_email::TEXT, purpose, otp_hmac_digest, attempts_count, max_attempts,
                  expires_at::TEXT, consumed_at::TEXT, revoked_at::TEXT
           FROM email_otp_challenges
           WHERE target_email = $1 AND purpose = $2
           ORDER BY created_at DESC
           LIMIT 1
           FOR UPDATE`,
          [normalizedEmail, params.purpose],
        );

    if (res.rows.length === 0) {
      return {
        ok: false as const,
        code: "OTP_INVALID" as const,
        message: "No active email verification challenge found. Request a new code.",
      };
    }

    const row = res.rows[0];
    if (row.target_email.toLowerCase() !== normalizedEmail || row.purpose !== params.purpose) {
      return {
        ok: false as const,
        code: "OTP_INVALID" as const,
        message: "Verification code does not match this email address.",
      };
    }
    if (row.consumed_at) {
      return {
        ok: false as const,
        code: "OTP_REPLAYED" as const,
        message: "This email verification code has already been used.",
      };
    }
    if (row.revoked_at) {
      return {
        ok: false as const,
        code: "OTP_EXPIRED" as const,
        message: "A newer code was requested. Please use the latest code sent to your email.",
      };
    }
    if (new Date(row.expires_at).getTime() < Date.now()) {
      return {
        ok: false as const,
        code: "OTP_EXPIRED" as const,
        message: "Email verification code expired. Please request a new code.",
      };
    }
    if (row.attempts_count >= row.max_attempts) {
      return {
        ok: false as const,
        code: "OTP_ATTEMPTS_EXCEEDED" as const,
        message: "Maximum verification attempts reached for this code. Request a new code.",
        remainingAttempts: 0,
      };
    }

    const candidateDigest = computeEmailOtpDigest({
      normalizedEmail,
      purpose: params.purpose,
      otpCode: trimmedCode,
    });

    if (!constantTimeHexEqual(candidateDigest, row.otp_hmac_digest)) {
      const nextAttempts = row.attempts_count + 1;
      await tx.query(`UPDATE email_otp_challenges SET attempts_count = $1 WHERE id = $2`, [
        nextAttempts,
        row.id,
      ]);
      const remaining = Math.max(0, row.max_attempts - nextAttempts);
      return {
        ok: false as const,
        code: remaining === 0 ? ("OTP_ATTEMPTS_EXCEEDED" as const) : ("OTP_INVALID" as const),
        message:
          remaining === 0
            ? "Maximum verification attempts reached. Please request a new email OTP."
            : `Incorrect 6-digit email OTP. ${remaining} attempt${remaining === 1 ? "" : "s"} remaining.`,
        remainingAttempts: remaining,
      };
    }

    const verifiedAt = new Date().toISOString();
    await tx.query(`UPDATE email_otp_challenges SET consumed_at = $1 WHERE id = $2`, [
      verifiedAt,
      row.id,
    ]);

    const verifiedEmailProof = generateOpaqueToken(32);
    const proofHash = sha256Hex(verifiedEmailProof);
    const proofExpiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();

    await tx.query(
      `INSERT INTO verification_proofs (
         user_id, channel, target_normalized, provider_name, proof_token_hash, verified_at, expires_at
       ) VALUES ($1, 'EMAIL', $2, 'BACKEND_EMAIL_OTP', $3, $4, $5)`,
      [params.userId ?? null, normalizedEmail, proofHash, verifiedAt, proofExpiresAt],
    );

    if (params.userId && params.purpose === "EMAIL_VERIFY") {
      await tx.query(
        `UPDATE users
         SET email = COALESCE(email, $1), email_verified_at = $2, email_verification_provider = 'BACKEND_EMAIL_OTP', updated_at = now()
         WHERE id = $3`,
        [normalizedEmail, verifiedAt, params.userId],
      );
      await tx.query(
        `UPDATE verification_proofs SET consumed_at = $1 WHERE proof_token_hash = $2`,
        [verifiedAt, proofHash],
      );
    }

    await appendAuditLog(tx, {
      actorType: params.userId ? "CUSTOMER" : "SYSTEM",
      actorId: params.userId ?? null,
      action: "EMAIL_OTP_VERIFIED",
      resourceType: "EMAIL_OTP_CHALLENGE",
      resourceId: row.id,
      customerId: params.userId ?? null,
      newState: {
        purpose: params.purpose,
        emailMasked: maskEmail(normalizedEmail),
      },
    });

    return {
      ok: true as const,
      challengeId: row.id,
      email: normalizedEmail,
      emailMasked: maskEmail(normalizedEmail),
      verifiedAt,
      verifiedEmailProof,
    };
  });
}
