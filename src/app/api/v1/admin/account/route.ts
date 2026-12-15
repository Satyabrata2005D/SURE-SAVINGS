import { NextRequest } from "next/server";
import { z } from "zod";
import { apiError, apiSuccess } from "@/contracts/api";
import { withSystemContext } from "@/infrastructure/db/client";
import { handleRouteError, requireAdmin } from "@/infrastructure/http/routeHelpers";
import { maskPhone, verifyPassword } from "@/infrastructure/security/crypto";
import { revokeAdminSession } from "@/infrastructure/security/session";
import { appendAuditLog } from "@/infrastructure/security/audit";
import { normalizeIndianPhoneE164 } from "@/infrastructure/auth/phone";

const UpdateAdminProfileSchema = z.object({
  email: z.string().optional(),
  displayName: z.string().trim().min(2).max(120).optional(),
  phone: z.string().trim().min(10).max(18).optional(),
  profilePhotoDataUrl: z
    .string()
    .max(700_000)
    .refine(
      (v) =>
        v.startsWith("data:image/png;base64,") ||
        v.startsWith("data:image/jpeg;base64,") ||
        v.startsWith("data:image/webp;base64,"),
      "Profile photo must be PNG, JPEG, or WEBP.",
    )
    .optional(),
});

const DeleteAdminAccountSchema = z.object({
  confirmPhrase: z.literal("DELETE"),
  password: z.string().min(1, "Enter your admin vault password to confirm permanent deletion."),
});

export async function GET() {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  const account = await withSystemContext(async (tx) => {
    const res = await tx.query<{
      id: string;
      admin_code: string;
      display_name: string;
      email: string;
      phone_e164: string | null;
      seat_number: number | null;
      status: string;
      email_verified_at: string | null;
      activated_at: string | null;
      last_login_at: string | null;
      profile_photo_data_url: string | null;
      gov_id_type: string | null;
      gov_id_number_masked: string | null;
      portal_login_id_label: string | null;
      supporting_doc_type: string | null;
      supporting_doc_number_masked: string | null;
    }>(
      `SELECT id, admin_code, display_name, email::TEXT, phone_e164, seat_number, status::TEXT,
              email_verified_at::TEXT, activated_at::TEXT, last_login_at::TEXT,
              profile_photo_data_url, gov_id_type, gov_id_number_masked,
              portal_login_id_label, supporting_doc_type, supporting_doc_number_masked
       FROM admin_accounts WHERE id = $1 LIMIT 1`,
      [auth.admin.adminId],
    );
    const activeCount = await tx.query<{ cnt: string }>(
      `SELECT COUNT(*)::TEXT AS cnt FROM admin_accounts WHERE status = 'ACTIVE'`,
    );
    const row = res.rows[0];
    if (!row) return null;
    return {
      adminId: row.id,
      adminCode: row.admin_code,
      displayName: row.display_name,
      email: row.email,
      emailImmutable: true,
      phoneE164: row.phone_e164,
      phoneMasked: maskPhone(row.phone_e164),
      seatNumber: row.seat_number,
      status: row.status,
      roles: auth.admin.roles,
      emailVerifiedAt: row.email_verified_at,
      activatedAt: row.activated_at,
      lastLoginAt: row.last_login_at,
      profilePhotoDataUrl: row.profile_photo_data_url,
      govIdType: row.gov_id_type,
      govIdNumberMasked: row.gov_id_number_masked,
      portalLoginIdLabel: row.portal_login_id_label ?? row.admin_code,
      supportingDocType: row.supporting_doc_type,
      supportingDocNumberMasked: row.supporting_doc_number_masked,
      activeSeats: Number(activeCount.rows[0]?.cnt ?? "0"),
      maxSeats: 7,
    };
  });

  if (!account) return apiError("RESOURCE_NOT_FOUND", "Admin account not found.");
  return apiSuccess(account);
}

export async function PATCH(req: NextRequest) {
  try {
    const auth = await requireAdmin();
    if (!auth.ok) return auth.response;

    const input = UpdateAdminProfileSchema.parse(await req.json());
    if (
      input.email !== undefined &&
      input.email.trim().toLowerCase() !== auth.admin.email.trim().toLowerCase()
    ) {
      return apiError(
        "FORBIDDEN",
        "Your registered admin email ID is permanent and cannot be edited or transferred.",
      );
    }

    let normalizedPhone: string | undefined;
    if (input.phone !== undefined) {
      normalizedPhone = normalizeIndianPhoneE164(input.phone);
    }

    const updated = await withSystemContext(async (tx) => {
      if (normalizedPhone) {
        const dup = await tx.query<{ id: string }>(
          `SELECT id FROM admin_accounts WHERE phone_e164 = $1 AND id <> $2`,
          [normalizedPhone, auth.admin.adminId],
        );
        if (dup.rows.length > 0) {
          return {
            ok: false as const,
            code: "PHONE_EXISTS" as const,
            message: "This phone number is already registered with another admin account.",
          };
        }
      }

      await tx.query(
        `UPDATE admin_accounts
         SET display_name = COALESCE($2, display_name),
             phone_e164 = COALESCE($3, phone_e164),
             profile_photo_data_url = COALESCE($4, profile_photo_data_url),
             updated_at = now()
         WHERE id = $1`,
        [
          auth.admin.adminId,
          input.displayName ?? null,
          normalizedPhone ?? null,
          input.profilePhotoDataUrl ?? null,
        ],
      );

      await appendAuditLog(tx, {
        actorType: "ADMIN",
        actorId: auth.admin.adminId,
        action: "ADMIN_PROFILE_UPDATED",
        resourceType: "ADMIN_ACCOUNT",
        resourceId: auth.admin.adminId,
        newState: {
          updatedFields: [
            input.displayName ? "displayName" : null,
            normalizedPhone ? "phone" : null,
            input.profilePhotoDataUrl ? "profilePhoto" : null,
          ].filter(Boolean),
        },
      });

      return { ok: true as const };
    });

    if (!updated.ok) {
      return apiError(updated.code, updated.message);
    }

    return apiSuccess({ updated: true, emailImmutable: true });
  } catch (err) {
    return handleRouteError(err);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const auth = await requireAdmin();
    if (!auth.ok) return auth.response;

    const input = DeleteAdminAccountSchema.parse(await req.json());

    const outcome = await withSystemContext(async (tx) => {
      const res = await tx.query<{
        id: string;
        admin_code: string;
        seat_number: number | null;
        password_hash: string;
      }>(
        `SELECT id, admin_code, seat_number, password_hash
         FROM admin_accounts
         WHERE id = $1
         FOR UPDATE`,
        [auth.admin.adminId],
      );
      if (res.rows.length === 0) {
        return { ok: false as const, code: "RESOURCE_NOT_FOUND" as const, message: "Admin account not found." };
      }
      const adminRow = res.rows[0];
      const validPassword = await verifyPassword(adminRow.password_hash, input.password);
      if (!validPassword) {
        return {
          ok: false as const,
          code: "INVALID_CREDENTIALS" as const,
          message: "Incorrect password. Account deletion aborted.",
        };
      }

      // Preserve dual-approval historical attribution snapshot before deleting admin row
      await tx.query(
        `UPDATE withdrawal_approvals
         SET admin_code_snapshot = COALESCE(admin_code_snapshot, $2)
         WHERE admin_account_id = $1`,
        [adminRow.id, adminRow.admin_code],
      );

      // Write tamper-evident deletion audit record while actor exists
      await appendAuditLog(tx, {
        actorType: "ADMIN",
        actorId: adminRow.id,
        action: "ADMIN_ACCOUNT_PERMANENTLY_DELETED",
        resourceType: "ADMIN_ACCOUNT",
        resourceId: adminRow.id,
        previousState: {
          adminCode: adminRow.admin_code,
          seatNumber: adminRow.seat_number,
        },
        newState: {
          deleted: true,
          seatFreed: adminRow.seat_number,
        },
        reason: "Self-service permanent admin account deletion from Admin Account Settings",
      });

      // Clear optional references & remove child role/session bindings cleanly
      await tx.query(`UPDATE support_tickets SET assigned_admin_id = NULL WHERE assigned_admin_id = $1`, [
        adminRow.id,
      ]);
      await tx.query(`UPDATE reconciliation_cases SET resolved_by = NULL WHERE resolved_by = $1`, [
        adminRow.id,
      ]);
      await tx.query(`UPDATE admin_role_assignments SET assigned_by = NULL WHERE assigned_by = $1`, [
        adminRow.id,
      ]);
      await tx.query(`DELETE FROM admin_role_assignments WHERE admin_account_id = $1`, [adminRow.id]);
      await tx.query(`DELETE FROM admin_sessions WHERE admin_account_id = $1`, [adminRow.id]);

      // Permanently delete admin_accounts row (also sets withdrawal_approvals.admin_account_id = NULL)
      await tx.query(`DELETE FROM admin_accounts WHERE id = $1`, [adminRow.id]);

      return {
        ok: true as const,
        adminCode: adminRow.admin_code,
        freedSeatNumber: adminRow.seat_number,
      };
    });

    if (!outcome.ok) {
      return apiError(outcome.code, outcome.message);
    }

    await revokeAdminSession();

    return apiSuccess({
      deleted: true,
      adminCode: outcome.adminCode,
      freedSeatNumber: outcome.freedSeatNumber,
      message: "Your admin account has been permanently deleted and your seat is now available.",
    });
  } catch (err) {
    return handleRouteError(err);
  }
}
