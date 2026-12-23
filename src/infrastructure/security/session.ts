import { cookies } from "next/headers";
import { withSystemContext } from "../db/client";
import { generateOpaqueToken, sha256Hex } from "./crypto";

export const CUSTOMER_SESSION_COOKIE = "ss_customer_session";
export const ADMIN_SESSION_COOKIE = "ss_admin_session";

export interface AuthenticatedCustomer {
  userId: string;
  customerCode: string;
  email: string | null;
  phoneE164: string | null;
  fullLegalName: string;
  preferredLanguage: "en" | "bn" | "hi";
  timezoneName: string;
  sessionId: string;
}

export interface AuthenticatedAdmin {
  adminId: string;
  adminCode: string;
  displayName: string;
  email: string;
  seatNumber: number;
  roles: string[];
  permissions: string[];
  mfaVerified: boolean;
  sessionId: string;
}

function shouldUseSecureCookies(): boolean {
  if (process.env.COOKIE_SECURE === "false") return false;
  if (process.env.COOKIE_SECURE === "true") return true;
  return process.env.NODE_ENV === "production";
}

export async function createCustomerSession(params: {
  userId: string;
  deviceLabel?: string;
  userAgent?: string;
  ipAddress?: string;
}): Promise<{ token: string; sessionId: string; expiresAt: Date }> {
  const token = generateOpaqueToken(32);
  const tokenHash = sha256Hex(token);
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

  const sessionId = await withSystemContext(async (tx) => {
    const res = await tx.query<{ id: string }>(
      `INSERT INTO auth_sessions (user_id, session_token_hash, device_label, user_agent, expires_at, last_activity_at)
       VALUES ($1, $2, $3, $4, $5, now())
       RETURNING id`,
      [params.userId, tokenHash, params.deviceLabel ?? "Web Browser", params.userAgent ?? null, expiresAt.toISOString()],
    );
    await tx.query(`UPDATE users SET last_login_at = now() WHERE id = $1`, [params.userId]);
    return res.rows[0].id;
  });

  const cookieStore = await cookies();
  cookieStore.set(CUSTOMER_SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
    secure: shouldUseSecureCookies(),
  });

  return { token, sessionId, expiresAt };
}

export async function getAuthenticatedCustomer(): Promise<AuthenticatedCustomer | null> {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(CUSTOMER_SESSION_COOKIE)?.value;
  if (!rawToken) return null;

  const tokenHash = sha256Hex(rawToken);
  return withSystemContext(async (tx) => {
    const res = await tx.query<{
      session_id: string;
      user_id: string;
      customer_code: string;
      email: string | null;
      phone_e164: string | null;
      status: string;
      full_legal_name: string;
      preferred_language: "en" | "bn" | "hi";
      timezone_name: string;
    }>(
      `SELECT s.id AS session_id, u.id AS user_id, u.customer_code, u.email::TEXT AS email, u.phone_e164, u.status::TEXT AS status,
              COALESCE(p.full_legal_name, 'Customer') AS full_legal_name,
              COALESCE(p.preferred_language, 'en') AS preferred_language,
              COALESCE(p.timezone_name, 'Asia/Kolkata') AS timezone_name
       FROM auth_sessions s
       JOIN users u ON u.id = s.user_id
       LEFT JOIN user_profiles p ON p.user_id = u.id
       WHERE s.session_token_hash = $1
         AND s.revoked_at IS NULL
         AND s.expires_at > now()
         AND u.archived_at IS NULL`,
      [tokenHash],
    );
    if (res.rows.length === 0) return null;
    const row = res.rows[0];
    if (row.status === "SUSPENDED" || row.status === "CLOSED") return null;

    await tx.query(`UPDATE auth_sessions SET last_activity_at = now() WHERE id = $1`, [row.session_id]);
    return {
      userId: row.user_id,
      customerCode: row.customer_code,
      email: row.email,
      phoneE164: row.phone_e164,
      fullLegalName: row.full_legal_name,
      preferredLanguage: row.preferred_language,
      timezoneName: row.timezone_name,
      sessionId: row.session_id,
    };
  });
}

export async function revokeCustomerSession(sessionId?: string): Promise<void> {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(CUSTOMER_SESSION_COOKIE)?.value;
  if (rawToken || sessionId) {
    await withSystemContext(async (tx) => {
      if (sessionId) {
        await tx.query(`UPDATE auth_sessions SET revoked_at = now() WHERE id = $1`, [sessionId]);
      } else if (rawToken) {
        await tx.query(`UPDATE auth_sessions SET revoked_at = now() WHERE session_token_hash = $1`, [
          sha256Hex(rawToken),
        ]);
      }
    });
  }
  cookieStore.delete(CUSTOMER_SESSION_COOKIE);
}

/**
 * Isolated Admin Session Management (Separate Audience & Strict Cookie).
 */
export async function createAdminSession(params: {
  adminAccountId: string;
  mfaVerified: boolean;
  userAgent?: string;
}): Promise<{ token: string; sessionId: string; expiresAt: Date }> {
  const token = generateOpaqueToken(32);
  const tokenHash = sha256Hex(token);
  const expiresAt = new Date(Date.now() + 8 * 60 * 60 * 1000);

  const sessionId = await withSystemContext(async (tx) => {
    const res = await tx.query<{ id: string }>(
      `INSERT INTO admin_sessions (admin_account_id, session_token_hash, mfa_verified_at, step_up_verified_at, user_agent, expires_at)
       VALUES ($1, $2, $3, $3, $4, $5)
       RETURNING id`,
      [
        params.adminAccountId,
        tokenHash,
        params.mfaVerified ? new Date().toISOString() : null,
        params.userAgent ?? null,
        expiresAt.toISOString(),
      ],
    );
    await tx.query(`UPDATE admin_accounts SET last_login_at = now() WHERE id = $1`, [params.adminAccountId]);
    return res.rows[0].id;
  });

  const cookieStore = await cookies();
  cookieStore.set(ADMIN_SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "strict",
    path: "/",
    expires: expiresAt,
    secure: shouldUseSecureCookies(),
  });

  return { token, sessionId, expiresAt };
}

export async function getAuthenticatedAdmin(): Promise<AuthenticatedAdmin | null> {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(ADMIN_SESSION_COOKIE)?.value;
  if (!rawToken) return null;

  const tokenHash = sha256Hex(rawToken);
  return withSystemContext(async (tx) => {
    const res = await tx.query<{
      session_id: string;
      admin_id: string;
      admin_code: string;
      display_name: string;
      email: string;
      seat_number: number;
      status: string;
      mfa_verified_at: string | null;
    }>(
      `SELECT s.id AS session_id, a.id AS admin_id, a.admin_code, a.display_name, a.email::TEXT AS email,
              a.seat_number, a.status::TEXT AS status, s.mfa_verified_at::TEXT
       FROM admin_sessions s
       JOIN admin_accounts a ON a.id = s.admin_account_id
       WHERE s.session_token_hash = $1
         AND s.revoked_at IS NULL
         AND s.expires_at > now()`,
      [tokenHash],
    );
    if (res.rows.length === 0) return null;
    const row = res.rows[0];
    if (row.status !== "ACTIVE" || !row.mfa_verified_at) return null;

    const rolesRes = await tx.query<{ role_code: string; permissions: string[] }>(
      `SELECT r.role_code, r.permissions
       FROM admin_role_assignments ara
       JOIN admin_roles r ON r.id = ara.admin_role_id
       WHERE ara.admin_account_id = $1 AND ara.revoked_at IS NULL`,
      [row.admin_id],
    );

    const roles = rolesRes.rows.map((r) => r.role_code);
    const permissions = Array.from(new Set(rolesRes.rows.flatMap((r) => r.permissions ?? [])));

    return {
      adminId: row.admin_id,
      adminCode: row.admin_code,
      displayName: row.display_name,
      email: row.email,
      seatNumber: row.seat_number,
      roles,
      permissions,
      mfaVerified: true,
      sessionId: row.session_id,
    };
  });
}

export async function revokeAdminSession(): Promise<void> {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(ADMIN_SESSION_COOKIE)?.value;
  if (rawToken) {
    await withSystemContext(async (tx) => {
      await tx.query(`UPDATE admin_sessions SET revoked_at = now() WHERE session_token_hash = $1`, [
        sha256Hex(rawToken),
      ]);
    });
  }
  cookieStore.delete(ADMIN_SESSION_COOKIE);
}

export function adminHasRole(admin: AuthenticatedAdmin, allowedRoles: string[]): boolean {
  return admin.roles.includes("SUPER_ADMIN") || admin.roles.some((r) => allowedRoles.includes(r));
}
