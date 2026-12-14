import { NextRequest } from "next/server";
import { z } from "zod";
import crypto from "node:crypto";
import { apiError, apiSuccess } from "@/contracts/api";
import { withSystemContext } from "@/infrastructure/db/client";
import { handleRouteError, requireAdmin } from "@/infrastructure/http/routeHelpers";
import { hashPassword } from "@/infrastructure/security/crypto";
import { appendAuditLog } from "@/infrastructure/security/audit";

const GovernanceActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("INVITE_AND_ACTIVATE"),
    displayName: z.string().min(2).max(100),
    email: z.string().email(),
    roleCode: z.enum(["FINANCIAL_APPROVER", "KYC_REVIEWER", "OPERATIONS_REVIEWER", "SUPPORT_AGENT", "SUPER_ADMIN"]),
    activateImmediately: z.boolean().default(true),
  }),
  z.object({
    action: z.literal("ACTIVATE_ADMIN"),
    adminId: z.string().uuid(),
  }),
  z.object({
    action: z.literal("SUSPEND_ADMIN"),
    adminId: z.string().uuid(),
    reason: z.string().min(4).max(240),
  }),
]);

export async function GET() {
  const auth = await requireAdmin(["SUPER_ADMIN"]);
  if (!auth.ok) return auth.response;

  const data = await withSystemContext(async (tx) => {
    const accounts = await tx.query<Record<string, unknown>>(
      `SELECT aa.id, aa.admin_code, aa.display_name, aa.email::TEXT, aa.status::TEXT,
              aa.seat_number, aa.mfa_enabled, aa.activated_at::TEXT, aa.last_login_at::TEXT,
              COALESCE(array_agg(r.role_code) FILTER (WHERE r.role_code IS NOT NULL), '{}') AS roles
       FROM admin_accounts aa
       LEFT JOIN admin_role_assignments ara ON ara.admin_account_id = aa.id AND ara.revoked_at IS NULL
       LEFT JOIN admin_roles r ON r.id = ara.admin_role_id
       GROUP BY aa.id
       ORDER BY COALESCE(aa.seat_number, 99) ASC, aa.created_at ASC`,
    );
    const roles = await tx.query<Record<string, unknown>>(
      `SELECT id, role_code, display_name, description, permissions FROM admin_roles ORDER BY role_code ASC`,
    );
    const activeCount = accounts.rows.filter((a) => a.status === "ACTIVE").length;

    return {
      maxSeats: 7,
      activeSeats: activeCount,
      availableSeats: Math.max(0, 7 - activeCount),
      accounts: accounts.rows,
      roles: roles.rows,
    };
  });

  return apiSuccess(data);
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAdmin(["SUPER_ADMIN"]);
    if (!auth.ok) return auth.response;
    const input = GovernanceActionSchema.parse(await req.json());

    if (input.action === "INVITE_AND_ACTIVATE") {
      const pwHash = await hashPassword("AdminVault@2026");
      const created = await withSystemContext(async (tx) => {
        const code = `ADM-${crypto.randomInt(100, 999)}`;
        const status = input.activateImmediately ? "ACTIVE" : "INVITED";
        // PostgreSQL trigger `trg_admin_seat_limit` strictly rejects 8th ACTIVE admin!
        const ins = await tx.query<{ id: string; admin_code: string; seat_number: number | null; status: string }>(
          `INSERT INTO admin_accounts (admin_code, display_name, email, password_hash, status, mfa_enabled, activated_at)
           VALUES ($1,$2,$3,$4,$5,TRUE,CASE WHEN $5='ACTIVE' THEN now() ELSE NULL END)
           RETURNING id, admin_code, seat_number, status::TEXT`,
          [code, input.displayName.trim(), input.email.trim(), pwHash, status],
        );
        const role = await tx.query<{ id: string }>(`SELECT id FROM admin_roles WHERE role_code = $1`, [input.roleCode]);
        if (role.rows.length > 0) {
          await tx.query(
            `INSERT INTO admin_role_assignments (admin_account_id, admin_role_id, assigned_by) VALUES ($1,$2,$3)`,
            [ins.rows[0].id, role.rows[0].id, auth.admin.adminId],
          );
        }
        await appendAuditLog(tx, {
          actorType: "ADMIN",
          actorId: auth.admin.adminId,
          action: "ADMIN_SEAT_PROVISIONED",
          resourceType: "ADMIN_ACCOUNT",
          resourceId: ins.rows[0].id,
          newState: { adminCode: ins.rows[0].admin_code, status: ins.rows[0].status, seatNumber: ins.rows[0].seat_number, role: input.roleCode },
        });
        return ins.rows[0];
      });
      return apiSuccess(created, 201);
    }

    if (input.action === "ACTIVATE_ADMIN") {
      const updated = await withSystemContext(async (tx) => {
        const res = await tx.query<Record<string, unknown>>(
          `UPDATE admin_accounts SET status = 'ACTIVE', activated_at = now(), updated_at = now()
           WHERE id = $1
           RETURNING id, admin_code, status::TEXT, seat_number`,
          [input.adminId],
        );
        return res.rows[0] ?? null;
      });
      if (!updated) return apiError("RESOURCE_NOT_FOUND", "Admin account not found.");
      return apiSuccess(updated);
    }

    if (input.action === "SUSPEND_ADMIN") {
      if (input.adminId === auth.admin.adminId) {
        return apiError("INVALID_STATE_TRANSITION", "Super Admin cannot suspend their own active seat.");
      }
      await withSystemContext(async (tx) => {
        await tx.query(
          `UPDATE admin_accounts SET status = 'SUSPENDED', suspended_at = now(), updated_at = now() WHERE id = $1`,
          [input.adminId],
        );
        await tx.query(`UPDATE admin_sessions SET revoked_at = now() WHERE admin_account_id = $1 AND revoked_at IS NULL`, [
          input.adminId,
        ]);
        await appendAuditLog(tx, {
          actorType: "ADMIN",
          actorId: auth.admin.adminId,
          action: "ADMIN_SEAT_SUSPENDED",
          resourceType: "ADMIN_ACCOUNT",
          resourceId: input.adminId,
          reason: input.reason,
        });
      });
      return apiSuccess({ suspended: input.adminId });
    }

    return apiError("INVALID_REQUEST", "Unsupported governance action.");
  } catch (err) {
    return handleRouteError(err);
  }
}
