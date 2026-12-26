import { NextRequest } from "next/server";
import { z } from "zod";
import { apiError, apiSuccess } from "@/contracts/api";
import { withSystemContext } from "@/infrastructure/db/client";
import { handleRouteError, requireAdmin } from "@/infrastructure/http/routeHelpers";
import { assertValidWithdrawalTransition, validateDualApprovalDistinctness } from "@/domain/commitments/engine";
import { appendAuditLog } from "@/infrastructure/security/audit";

const ApprovalActionSchema = z.object({
  withdrawalId: z.string().uuid(),
  stage: z.enum(["FIRST_APPROVAL", "SECOND_APPROVAL", "APPROVE_EMERGENCY", "REJECT"]),
  notes: z.string().min(4).max(300),
});

export async function GET() {
  const auth = await requireAdmin(["FINANCIAL_APPROVER", "OPERATIONS_REVIEWER", "SUPPORT_AGENT"]);
  if (!auth.ok) return auth.response;

  const list = await withSystemContext(async (tx) => {
    const res = await tx.query<Record<string, unknown>>(
      `SELECT wr.id, wr.request_reference, u.customer_code, p.full_legal_name,
              wr.requested_amount_paise::TEXT, wr.reason, wr.is_medical_emergency,
              wr.is_early_emergency_request,
              ep.pocket_name AS emergency_pocket_name,
              ep.maturity_date::TEXT AS emergency_maturity_date,
              wr.status::TEXT, wr.submitted_at::TEXT, wr.review_deadline_at::TEXT,
              wr.sla_deadline_at::TEXT, wr.cooling_off_completed_at::TEXT, wr.declined_persuasion_call,
              (SELECT json_agg(json_build_object(
                 'adminId', wa.admin_account_id,
                 'adminCode', COALESCE(aa.admin_code, wa.admin_code_snapshot, 'DELETED-ADMIN'),
                 'stage', wa.approval_stage,
                 'decision', wa.decision,
                 'notes', wa.review_notes,
                 'decidedAt', wa.decided_at
               ))
               FROM withdrawal_approvals wa
               LEFT JOIN admin_accounts aa ON aa.id = wa.admin_account_id
               WHERE wa.withdrawal_request_id = wr.id) AS approvals
       FROM withdrawal_requests wr
       JOIN users u ON u.id = wr.user_id
       LEFT JOIN user_profiles p ON p.user_id = u.id
       LEFT JOIN emergency_pockets ep ON ep.id = wr.emergency_pocket_id
       WHERE wr.protected_commitment_id IS NOT NULL
          OR wr.is_early_emergency_request = TRUE
       ORDER BY wr.submitted_at DESC LIMIT 60`,
    );
    return res.rows;
  });

  return apiSuccess({ withdrawals: list });
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAdmin(["FINANCIAL_APPROVER", "OPERATIONS_REVIEWER"]);
    if (!auth.ok) return auth.response;
    const input = ApprovalActionSchema.parse(await req.json());

    if (input.stage !== "REJECT" && !auth.admin.roles.some((r) => ["SUPER_ADMIN", "FINANCIAL_APPROVER"].includes(r))) {
      return apiError("FORBIDDEN", "Only Financial Approver or Super Admin can issue financial release approvals.");
    }

    const outcome = await withSystemContext(async (tx) => {
      const wRes = await tx.query<{
        id: string;
        user_id: string;
        status: string;
        requested_amount_paise: string;
        is_early_emergency_request: boolean;
      }>(
        `SELECT id, user_id, status::TEXT, requested_amount_paise::TEXT, COALESCE(is_early_emergency_request, FALSE) AS is_early_emergency_request
         FROM withdrawal_requests WHERE id = $1 FOR UPDATE`,
        [input.withdrawalId],
      );
      if (wRes.rows.length === 0) return { notFound: true as const };
      const wr = wRes.rows[0];

      if (input.stage === "REJECT") {
        assertValidWithdrawalTransition(wr.status as never, "REJECTED");
        await tx.query(
          `INSERT INTO withdrawal_approvals (withdrawal_request_id, admin_account_id, approval_stage, decision, review_notes)
           VALUES ($1,$2,1,'REJECTED',$3)
           ON CONFLICT (withdrawal_request_id, admin_account_id) DO NOTHING`,
          [wr.id, auth.admin.adminId, input.notes],
        );
        await tx.query(
          `UPDATE withdrawal_requests SET status = 'REJECTED', rejection_reason = $2, updated_at = now() WHERE id = $1`,
          [wr.id, input.notes],
        );
        await appendAuditLog(tx, {
          actorType: "ADMIN",
          actorId: auth.admin.adminId,
          action: "WITHDRAWAL_REJECTED",
          resourceType: "WITHDRAWAL_REQUEST",
          resourceId: wr.id,
          customerId: wr.user_id,
          previousState: { status: wr.status },
          newState: { status: "REJECTED" },
          reason: input.notes,
        });
        await tx.query(
          `INSERT INTO notifications (
             user_id, notification_type, title, message, language_code, channel, delivery_status, related_resource_type, related_resource_id, sent_at
           ) VALUES ($1, 'WITHDRAWAL_REJECTED', 'Goal unlock request declined', $2, 'en', 'IN_APP', 'SENT', 'WITHDRAWAL_REQUEST', $3, now())`,
          [wr.user_id, `Your unlock request was declined by governance review: ${input.notes}`, wr.id],
        );
        return { data: { id: wr.id, status: "REJECTED" } };
      }

      if (input.stage === "APPROVE_EMERGENCY") {
        if (!wr.is_early_emergency_request) {
          return { invalid: "Direct emergency approval applies only to Emergency Fund early withdrawal requests." };
        }
        if (!["UNDER_REVIEW", "SLA_ESCALATED"].includes(wr.status)) {
          return { invalid: `Cannot approve request in status ${wr.status}.` };
        }
        await tx.query(
          `INSERT INTO withdrawal_approvals (withdrawal_request_id, admin_account_id, approval_stage, decision, review_notes)
           VALUES ($1,$2,1,'APPROVED',$3)
           ON CONFLICT (withdrawal_request_id, admin_account_id) DO NOTHING`,
          [wr.id, auth.admin.adminId, input.notes],
        );
        await tx.query(
          `UPDATE withdrawal_requests SET status = 'APPROVED', updated_at = now() WHERE id = $1`,
          [wr.id],
        );
        await appendAuditLog(tx, {
          actorType: "ADMIN",
          actorId: auth.admin.adminId,
          action: "EMERGENCY_EARLY_WITHDRAWAL_APPROVED",
          resourceType: "WITHDRAWAL_REQUEST",
          resourceId: wr.id,
          customerId: wr.user_id,
          previousState: { status: wr.status },
          newState: { status: "APPROVED", approvedBy: auth.admin.adminCode },
          reason: input.notes,
        });
        await tx.query(
          `INSERT INTO notifications (
             user_id, notification_type, title, message, language_code, channel, delivery_status, related_resource_type, related_resource_id, sent_at
           ) VALUES ($1, 'EMERGENCY_WITHDRAWAL_APPROVED', 'Early emergency withdrawal approved', 'An administrator verified and approved your early withdrawal request. Open Emergency Fund to withdraw your money.', 'en', 'IN_APP', 'SENT', 'WITHDRAWAL_REQUEST', $2, now())`,
          [wr.user_id, wr.id],
        );
        return { data: { id: wr.id, status: "APPROVED" } };
      }

      if (input.stage === "FIRST_APPROVAL") {
        if (wr.status === "COOLING_OFF") {
          return { invalid: "Cooling-off timer is active. Standard unlocks enter review once cooling completes." };
        }
        assertValidWithdrawalTransition(wr.status as never, "DUAL_APPROVAL_PENDING");
        await tx.query(
          `INSERT INTO withdrawal_approvals (withdrawal_request_id, admin_account_id, approval_stage, decision, review_notes)
           VALUES ($1,$2,1,'APPROVED',$3)`,
          [wr.id, auth.admin.adminId, input.notes],
        );
        await tx.query(
          `UPDATE withdrawal_requests SET status = 'DUAL_APPROVAL_PENDING', updated_at = now() WHERE id = $1`,
          [wr.id],
        );
        await appendAuditLog(tx, {
          actorType: "ADMIN",
          actorId: auth.admin.adminId,
          action: "WITHDRAWAL_FIRST_APPROVAL",
          resourceType: "WITHDRAWAL_REQUEST",
          resourceId: wr.id,
          customerId: wr.user_id,
          previousState: { status: wr.status },
          newState: { status: "DUAL_APPROVAL_PENDING", firstApprover: auth.admin.adminCode },
          reason: input.notes,
        });
        await tx.query(
          `INSERT INTO notifications (
             user_id, notification_type, title, message, language_code, channel, delivery_status, related_resource_type, related_resource_id, sent_at
           ) VALUES ($1, 'WITHDRAWAL_STAGE_1', 'Unlock request cleared Stage 1 review', 'Your goal unlock request cleared first governance sign-off and is queued for independent second approval.', 'en', 'IN_APP', 'SENT', 'WITHDRAWAL_REQUEST', $2, now())`,
          [wr.user_id, wr.id],
        );
        return { data: { id: wr.id, status: "DUAL_APPROVAL_PENDING" } };
      }

      // SECOND_APPROVAL: Enforce strict Segregation of Duties (distinct admin)
      assertValidWithdrawalTransition(wr.status as never, "APPROVED");
      const first = await tx.query<{ admin_account_id: string }>(
        `SELECT admin_account_id FROM withdrawal_approvals
         WHERE withdrawal_request_id = $1 AND approval_stage = 1 AND decision = 'APPROVED'`,
        [wr.id],
      );
      if (first.rows.length === 0) {
        return { invalid: "First independent approval is missing." };
      }
      validateDualApprovalDistinctness({
        firstApproverId: first.rows[0].admin_account_id,
        secondApproverId: auth.admin.adminId,
        requestingUserId: wr.user_id,
      });

      await tx.query(
        `INSERT INTO withdrawal_approvals (withdrawal_request_id, admin_account_id, approval_stage, decision, review_notes)
         VALUES ($1,$2,2,'APPROVED',$3)`,
        [wr.id, auth.admin.adminId, input.notes],
      );
      await tx.query(`UPDATE withdrawal_requests SET status = 'APPROVED', updated_at = now() WHERE id = $1`, [
        wr.id,
      ]);
      await appendAuditLog(tx, {
        actorType: "ADMIN",
        actorId: auth.admin.adminId,
        action: "WITHDRAWAL_SECOND_APPROVAL_COMPLETE",
        resourceType: "WITHDRAWAL_REQUEST",
        resourceId: wr.id,
        customerId: wr.user_id,
        previousState: { status: wr.status },
        newState: { status: "APPROVED", secondApprover: auth.admin.adminCode },
        reason: input.notes,
      });

      await tx.query(
        `INSERT INTO notifications (
           user_id, notification_type, title, message, language_code, channel, delivery_status, related_resource_type, related_resource_id, sent_at
         ) VALUES ($1, 'WITHDRAWAL_UNLOCKED', 'Withdrawal request approved', 'Two independent admins approved your withdrawal request. Open Emergency Fund to view your status and payslip.', 'en', 'IN_APP', 'SENT', 'WITHDRAWAL_REQUEST', $2, now())`,
        [wr.user_id, wr.id],
      );

      return { data: { id: wr.id, status: "APPROVED" } };
    });

    if ("notFound" in outcome) return apiError("RESOURCE_NOT_FOUND", "Withdrawal request not found.");
    if ("invalid" in outcome && outcome.invalid) return apiError("INVALID_STATE_TRANSITION", outcome.invalid);
    return apiSuccess(outcome.data);
  } catch (err) {
    return handleRouteError(err);
  }
}
