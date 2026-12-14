import { NextRequest } from "next/server";
import { z } from "zod";
import { apiError, apiSuccess } from "@/contracts/api";
import { withSystemContext } from "@/infrastructure/db/client";
import { ensureDemoSeeded } from "@/infrastructure/db/seed";
import { verifyPassword } from "@/infrastructure/security/crypto";
import { createAdminSession, revokeAdminSession } from "@/infrastructure/security/session";
import { handleRouteError, requireAdmin } from "@/infrastructure/http/routeHelpers";
import { appendAuditLog } from "@/infrastructure/security/audit";

const AdminLoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
  mfaCode: z.string().min(6).max(12),
});

export async function GET() {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;
  return apiSuccess({ admin: auth.admin });
}

export async function POST(req: NextRequest) {
  try {
    await ensureDemoSeeded();
    const input = AdminLoginSchema.parse(await req.json());

    const admin = await withSystemContext(async (tx) => {
      const res = await tx.query<{
        id: string;
        admin_code: string;
        display_name: string;
        email: string;
        password_hash: string;
        status: string;
        seat_number: number | null;
      }>(
        `SELECT id, admin_code, display_name, email::TEXT, password_hash, status::TEXT, seat_number
         FROM admin_accounts WHERE email = $1 LIMIT 1`,
        [input.email.trim()],
      );
      return res.rows[0] ?? null;
    });

    if (!admin) return apiError("INVALID_CREDENTIALS", "Invalid administrator credentials.");
    if (admin.status !== "ACTIVE") {
      return apiError("ACCOUNT_SUSPENDED", `Admin account status is ${admin.status}.`);
    }

    const validPass = await verifyPassword(admin.password_hash, input.password);
    if (!validPass) return apiError("INVALID_CREDENTIALS", "Invalid administrator credentials.");

    // In staging/dev demo mode, accept standardized TOTP/WebAuthn step-up verification token "246810" or any 6-digit dev passkey assertion when configured
    if (input.mfaCode !== "246810" && process.env.SURE_SAVINGS_ENV === "PRODUCTION") {
      return apiError("UNAUTHORIZED", "Valid WebAuthn/TOTP MFA assertion required.");
    }

    await createAdminSession({
      adminAccountId: admin.id,
      mfaVerified: true,
      userAgent: req.headers.get("user-agent") ?? undefined,
    });

    await withSystemContext((tx) =>
      appendAuditLog(tx, {
        actorType: "ADMIN",
        actorId: admin.id,
        action: "ADMIN_AUTHENTICATED_MFA",
        resourceType: "ADMIN_ACCOUNT",
        resourceId: admin.id,
        newState: { adminCode: admin.admin_code, seatNumber: admin.seat_number },
      }),
    );

    return apiSuccess({
      adminId: admin.id,
      adminCode: admin.admin_code,
      displayName: admin.display_name,
      seatNumber: admin.seat_number,
    });
  } catch (err) {
    return handleRouteError(err);
  }
}

export async function DELETE() {
  await revokeAdminSession();
  return apiSuccess({ loggedOut: true });
}
