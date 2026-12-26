import { NextRequest } from "next/server";
import { z } from "zod";
import { apiError, apiSuccess } from "@/contracts/api";
import { withSystemContext } from "@/infrastructure/db/client";
import { handleRouteError, requireAdmin } from "@/infrastructure/http/routeHelpers";
import { appendAuditLog, verifyAuditHashChain } from "@/infrastructure/security/audit";
import { computeAndSnapshotSixBalances } from "@/infrastructure/ledger/ledgerService";
import { maskEmail, maskPhone } from "@/infrastructure/security/crypto";
import { runScheduledWorkersInTx } from "@/infrastructure/outbox/workers";

const OverviewActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("KYC_DECISION"),
    caseId: z.string().uuid(),
    decision: z.enum(["VERIFIED", "REJECTED", "CORRECTION_REQUIRED"]),
    reason: z.string().min(3).max(300),
  }),
  z.object({
    action: z.literal("RESOLVE_RECONCILIATION"),
    caseId: z.string().uuid(),
    resolutionNotes: z.string().min(4).max(300),
  }),
  z.object({
    action: z.literal("RESOLVE_SUPPORT_TICKET"),
    ticketId: z.string().uuid(),
    resolutionSummary: z.string().min(4).max(400),
  }),
  z.object({
    action: z.literal("RUN_WORKERS"),
  }),
]);

export async function GET(req: NextRequest) {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  const customerSearch = req.nextUrl.searchParams.get("q")?.trim() ?? "";
  const selectedCode = req.nextUrl.searchParams.get("customerCode")?.trim() ?? "";

  const data = await withSystemContext(async (tx) => {
    const counts = await tx.query<{
      customers: string;
      active_goals: string;
      pending_kyc: string;
      pending_withdrawals: string;
      sla_escalated: string;
      open_recon: string;
      open_tickets: string;
      active_admins: string;
    }>(`
      SELECT
        (SELECT COUNT(*) FROM users WHERE archived_at IS NULL)::TEXT AS customers,
        (SELECT COUNT(*) FROM savings_goals WHERE status IN ('ACTIVE','EXTENDED') AND archived_at IS NULL)::TEXT AS active_goals,
        (SELECT COUNT(*) FROM identity_verifications WHERE status IN ('SUBMITTED','UNDER_REVIEW'))::TEXT AS pending_kyc,
        (SELECT COUNT(*) FROM withdrawal_requests WHERE status IN ('SUBMITTED','COOLING_OFF','UNDER_REVIEW','DUAL_APPROVAL_PENDING','APPROVED'))::TEXT AS pending_withdrawals,
        (SELECT COUNT(*) FROM withdrawal_requests WHERE status = 'SLA_ESCALATED')::TEXT AS sla_escalated,
        (SELECT COUNT(*) FROM reconciliation_cases WHERE status = 'OPEN')::TEXT AS open_recon,
        (SELECT COUNT(*) FROM support_tickets WHERE status IN ('OPEN','ASSIGNED','UNDER_REVIEW'))::TEXT AS open_tickets,
        (SELECT COUNT(*) FROM admin_accounts WHERE status = 'ACTIVE')::TEXT AS active_admins
    `);

    const customers = await tx.query<{
      id: string;
      customer_code: string;
      status: string;
      phone_e164: string | null;
      email: string | null;
      full_legal_name: string;
      profile_photo_object_key: string | null;
      profession_group_label: string | null;
      occupation_label: string | null;
      income_range_label: string | null;
      city: string | null;
      district: string | null;
      state: string | null;
      pin_code: string | null;
      legal_name_verified: boolean;
      is_demo_fixture: boolean;
      created_at: string;
    }>(
      `SELECT u.id, u.customer_code, u.status::TEXT, u.phone_e164, u.email::TEXT,
              COALESCE(p.full_legal_name, 'Customer') AS full_legal_name,
              p.profile_photo_object_key, p.profession_group_label,
              p.occupation_label, p.income_range_label, p.city, p.district, p.state, p.pin_code,
              u.legal_name_verified, u.is_demo_fixture, u.created_at::TEXT
       FROM users u
       LEFT JOIN user_profiles p ON p.user_id = u.id
       WHERE u.archived_at IS NULL
         AND (
           $1 = ''
           OR u.customer_code ILIKE '%' || $1 || '%'
           OR p.full_legal_name ILIKE '%' || $1 || '%'
           OR COALESCE(u.phone_e164, '') ILIKE '%' || $1 || '%'
           OR COALESCE(u.email::TEXT, '') ILIKE '%' || $1 || '%'
         )
       ORDER BY u.customer_number ASC
       LIMIT 40`,
      [customerSearch],
    );

    const exactSearchMatch = customerSearch
      ? customers.rows.find((c) => c.customer_code.toUpperCase() === customerSearch.toUpperCase())
      : undefined;
    const effectiveCode = exactSearchMatch?.customer_code || selectedCode || customers.rows[0]?.customer_code || "";

    let customerOverview: Record<string, unknown> | null = null;
    if (effectiveCode) {
      const target =
        customers.rows.find((c) => c.customer_code.toUpperCase() === effectiveCode.toUpperCase()) ??
        (await tx.query<typeof customers.rows[number]>(
          `SELECT u.id, u.customer_code, u.status::TEXT, u.phone_e164, u.email::TEXT,
                  COALESCE(p.full_legal_name, 'Customer') AS full_legal_name,
                  p.profile_photo_object_key, p.profession_group_label,
                  p.occupation_label, p.income_range_label, p.city, p.district, p.state, p.pin_code,
                  u.legal_name_verified, u.is_demo_fixture, u.created_at::TEXT
           FROM users u LEFT JOIN user_profiles p ON p.user_id = u.id
           WHERE UPPER(u.customer_code) = UPPER($1) AND u.archived_at IS NULL LIMIT 1`,
          [effectiveCode],
        )).rows[0];

      if (target) {
        const balances = await computeAndSnapshotSixBalances(tx, target.id, false);
        const istToday = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
        const todayMs = new Date(`${istToday}T00:00:00Z`).getTime();

        const goalsRaw = await tx.query<{
          id: string;
          goal_name: string;
          target_amount_paise: string;
          start_date: string;
          end_date: string;
          status: string;
          progress_counts_self_reported: boolean;
        }>(
          `SELECT id, goal_name, target_amount_paise::TEXT, start_date::TEXT, end_date::TEXT, status::TEXT, progress_counts_self_reported
           FROM savings_goals WHERE user_id = $1 AND archived_at IS NULL ORDER BY COALESCE(priority_rank, 999) ASC`,
          [target.id],
        );

        const enrichedGoals = [];
        for (const g of goalsRaw.rows) {
          const sums = await tx.query<{ reported: string; verified: string }>(
            `SELECT
               COALESCE(SUM(amount_paise) FILTER (WHERE entry_type = 'SELF_REPORTED' AND entry_status = 'RECORDED'), 0)::TEXT AS reported,
               COALESCE(SUM(amount_paise) FILTER (WHERE entry_type = 'PARTNER_VERIFIED' AND entry_status = 'VERIFIED'), 0)::TEXT AS verified
             FROM savings_calendar_entries WHERE goal_id = $1`,
            [g.id],
          );
          const cats = await tx.query<{
            id: string;
            parent_category_id: string | null;
            category_name: string;
            priority_tier: string | null;
            allocated_paise: string;
          }>(
            `SELECT gc.id, gc.parent_category_id, gc.category_name, gc.priority_tier,
                    COALESCE(SUM(gca.allocated_amount_paise), 0)::TEXT AS allocated_paise
             FROM goal_categories gc
             LEFT JOIN goal_category_allocations gca ON gca.category_id = gc.id AND gca.archived_at IS NULL
             WHERE gc.goal_id = $1 AND gc.archived_at IS NULL
             GROUP BY gc.id, gc.parent_category_id, gc.category_name, gc.priority_tier
             ORDER BY COALESCE(gc.priority_rank, 999) ASC`,
            [g.id],
          );
          const targetPaise = BigInt(g.target_amount_paise);
          const reportedPaise = BigInt(sums.rows[0]?.reported ?? "0");
          const verifiedPaise = BigInt(sums.rows[0]?.verified ?? "0");
          const savedSoFarPaise = g.progress_counts_self_reported ? reportedPaise + verifiedPaise : verifiedPaise; const remainingPaise = targetPaise > savedSoFarPaise ? targetPaise - savedSoFarPaise : 0n;
          const endMs = new Date(`${g.end_date}T00:00:00Z`).getTime();
          const daysLeft = Math.max(0, Math.ceil((endMs - todayMs) / 86_400_000) + 1);
          const dailyTargetPaise = daysLeft > 0 ? (remainingPaise / BigInt(daysLeft)) : remainingPaise;
          const progressPercent = targetPaise > 0n ? Math.min(100, Number((savedSoFarPaise * 100n) / targetPaise)) : 0;
          enrichedGoals.push({
            ...g,
            savedSoFarPaise: savedSoFarPaise.toString(),
            remainingPaise: remainingPaise.toString(),
            daysLeft,
            dailyTargetPaise: dailyTargetPaise.toString(),
            progressPercent,
            categories: cats.rows,
          });
        }

        const kyc = await tx.query<Record<string, unknown>>(
          `SELECT id, document_type, status::TEXT, masked_identifier, provider_case_reference
           FROM identity_verifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 3`,
          [target.id],
        );
        const calendarEntries = await tx.query<Record<string, unknown>>(
          `SELECT sce.id, sce.entry_date::TEXT, sce.amount_paise::TEXT, sce.entry_type::TEXT, sce.entry_status::TEXT, gc.category_name
           FROM savings_calendar_entries sce
           JOIN goal_categories gc ON gc.id = sce.category_id
           WHERE sce.user_id = $1
           ORDER BY sce.entry_date DESC, sce.created_at DESC LIMIT 20`,
          [target.id],
        );
        const emergencyPockets = await tx.query<Record<string, unknown>>(
          `SELECT id, pocket_name, target_amount_paise::TEXT, contribution_frequency::TEXT
           FROM emergency_pockets WHERE user_id = $1 AND archived_at IS NULL`,
          [target.id],
        );
        const commitments = await tx.query<Record<string, unknown>>(
          `SELECT id, commitment_name, commitment_status::TEXT, protected_from::TEXT, maturity_date::TEXT, cooling_off_seconds
           FROM protected_commitments WHERE user_id = $1 AND archived_at IS NULL`,
          [target.id],
        );
        const withdrawalRequests = await tx.query<Record<string, unknown>>(
          `SELECT wr.id, wr.request_reference, wr.requested_amount_paise::TEXT, wr.reason,
                  wr.is_medical_emergency, wr.status::TEXT, wr.submitted_at::TEXT, wr.declined_persuasion_call
           FROM withdrawal_requests wr
           WHERE wr.user_id = $1 AND wr.protected_commitment_id IS NOT NULL
           ORDER BY wr.submitted_at DESC LIMIT 10`,
          [target.id],
        );
        const recSummary = await tx.query<{
          active_count: string;
          outstanding_paise: string;
        }>(
          `SELECT COUNT(DISTINCT ra.id) FILTER (WHERE ra.archived_at IS NULL)::TEXT AS active_count,
                  COALESCE(SUM(ri.outstanding_amount_paise), 0)::TEXT AS outstanding_paise
           FROM receivable_accounts ra
           LEFT JOIN receivable_installments ri ON ri.receivable_account_id = ra.id
           WHERE ra.user_id = $1 AND ra.archived_at IS NULL`,
          [target.id],
        );

        customerOverview = {
          customerCode: target.customer_code,
          fullLegalName: target.full_legal_name,
          profilePhotoObjectKey: target.profile_photo_object_key,
          legalNameVerified: target.legal_name_verified,
          phoneMasked: maskPhone(target.phone_e164),
          emailMasked: maskEmail(target.email),
          professionGroup: target.profession_group_label,
          occupation: target.occupation_label,
          incomeRange: target.income_range_label,
          city: target.city,
          district: target.district,
          state: target.state,
          pinCode: target.pin_code,
          isDemoFixture: target.is_demo_fixture,
          sixBalances: balances,
          goals: enrichedGoals,
          kyc: kyc.rows,
          calendarEntries: calendarEntries.rows,
          emergencyPockets: emergencyPockets.rows,
          commitments: commitments.rows,
          withdrawalRequests: withdrawalRequests.rows,
          receivablesSummary: recSummary.rows[0] ?? { active_count: "0", outstanding_paise: "0" },
        };
      }
    }

    const kycCases = await tx.query<Record<string, unknown>>(
      `SELECT iv.id, u.customer_code, p.full_legal_name, iv.document_type, iv.status::TEXT,
              iv.provider_case_reference, iv.masked_identifier, iv.verification_method,
              iv.submitted_at::TEXT, iv.verified_at::TEXT, iv.rejection_reason,
              iv.correction_instructions,
              COALESCE(iv.has_uploaded_document, FALSE) AS has_uploaded_document,
              iv.uploaded_doc_mime, iv.uploaded_doc_name, iv.uploaded_doc_size,
              iv.document_number_masked,
              COALESCE(iv.has_pan_document, FALSE) AS has_pan_document,
              iv.pan_number_masked, iv.pan_doc_mime, iv.pan_doc_name, iv.pan_doc_size,
              COALESCE(iv.has_identity_document, FALSE) AS has_identity_document,
              iv.identity_doc_type, iv.identity_doc_mime, iv.identity_doc_name, iv.identity_doc_size
       FROM identity_verifications iv
       JOIN users u ON u.id = iv.user_id
       LEFT JOIN user_profiles p ON p.user_id = u.id
       ORDER BY
         CASE WHEN iv.status IN ('UNDER_REVIEW','SUBMITTED') THEN 0 ELSE 1 END ASC,
         iv.created_at DESC
       LIMIT 35`,
    );

    const reconciliationCases = await tx.query<Record<string, unknown>>(
      `SELECT rc.id, rc.provider_name, rc.provider_transaction_reference, u.customer_code,
              rc.expected_amount_paise::TEXT, rc.provider_amount_paise::TEXT,
              rc.reconciliation_result, rc.status, rc.resolution_notes, rc.created_at::TEXT
       FROM reconciliation_cases rc
       LEFT JOIN users u ON u.id = rc.user_id
       ORDER BY rc.created_at DESC LIMIT 25`,
    );

    const supportTickets = await tx.query<Record<string, unknown>>(
      `SELECT st.id, st.ticket_reference, u.customer_code, st.category_label, st.description,
              st.status, st.priority, st.resolution_summary, st.created_at::TEXT
       FROM support_tickets st
       JOIN users u ON u.id = st.user_id
       ORDER BY st.created_at DESC LIMIT 25`,
    );

    const auditChain = await verifyAuditHashChain(tx);
    const auditLogs = await tx.query<Record<string, unknown>>(
      `SELECT id, sequence_number::TEXT, actor_type, action, resource_type, reason,
              new_state, occurred_at::TEXT, encode(record_hash, 'hex') AS record_hash_hex
       FROM audit_logs
       ORDER BY sequence_number DESC LIMIT 40`,
    );

    return {
      kpis: counts.rows[0],
      customers: customers.rows.map((c) => ({
        customerCode: c.customer_code,
        fullLegalName: c.full_legal_name,
        status: c.status,
        legalNameVerified: c.legal_name_verified,
        phoneMasked: maskPhone(c.phone_e164),
        emailMasked: maskEmail(c.email),
        occupation: c.occupation_label,
        city: c.city,
        isDemoFixture: c.is_demo_fixture,
      })),
      customerOverview,
      kycCases: kycCases.rows,
      reconciliationCases: reconciliationCases.rows,
      supportTickets: supportTickets.rows,
      auditIntegrity: auditChain,
      auditLogs: auditLogs.rows,
    };
  });

  return apiSuccess(data);
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAdmin();
    if (!auth.ok) return auth.response;
    const input = OverviewActionSchema.parse(await req.json());

    if (input.action === "KYC_DECISION") {
      if (!auth.admin.roles.some((r) => ["SUPER_ADMIN", "KYC_REVIEWER"].includes(r))) {
        return apiError("FORBIDDEN", "KYC Reviewer role required.");
      }
      const updated = await withSystemContext(async (tx) => {
        const cRes = await tx.query<{ id: string; user_id: string; status: string }>(
          `SELECT id, user_id, status::TEXT FROM identity_verifications WHERE id = $1 FOR UPDATE`,
          [input.caseId],
        );
        if (cRes.rows.length === 0) return null;
        const c = cRes.rows[0];
        const prof = await tx.query<{ full_legal_name: string; preferred_language: string | null }>(
          `SELECT full_legal_name, preferred_language FROM user_profiles WHERE user_id = $1`,
          [c.user_id],
        );
        await tx.query(
          `UPDATE identity_verifications
           SET status = $2::verification_status,
               verified_legal_name = CASE WHEN $2::TEXT = 'VERIFIED' THEN $3 ELSE verified_legal_name END,
               verified_at = CASE WHEN $2::TEXT = 'VERIFIED' THEN now() ELSE NULL END,
               reviewed_at = now(),
               rejection_reason = CASE WHEN $2::TEXT = 'REJECTED' THEN $4 ELSE NULL END,
               correction_instructions = CASE WHEN $2::TEXT = 'CORRECTION_REQUIRED' THEN $4 ELSE NULL END,
               updated_at = now()
           WHERE id = $1`,
          [input.caseId, input.decision, prof.rows[0]?.full_legal_name ?? null, input.reason],
        );
        if (input.decision === "VERIFIED") {
          await tx.query(`UPDATE users SET legal_name_verified = TRUE WHERE id = $1`, [c.user_id]);
        } else {
          await tx.query(`UPDATE users SET legal_name_verified = FALSE WHERE id = $1`, [c.user_id]);
        }
        const notifTitle =
          input.decision === "VERIFIED"
            ? "KYC Verified — Account Authenticated"
            : input.decision === "CORRECTION_REQUIRED"
              ? "KYC Correction Needed"
              : "KYC Verification Rejected";
        const notifMsg =
          input.decision === "VERIFIED"
            ? "Your PAN Card and Identity Card have been reviewed and approved by our Admin KYC desk. Your account now displays a green verified tick mark."
            : `Admin KYC Desk update: ${input.reason}. Please re-upload your PAN Card and Identity Card in Settings & KYC.`;
        await tx.query(
          `INSERT INTO notifications (
             user_id, notification_type, title, message, language_code, channel,
             delivery_status, related_resource_type, related_resource_id, sent_at
           ) VALUES ($1, $2, $3, $4, $5, 'IN_APP', 'SENT', 'IDENTITY_VERIFICATION', $6, now())`,
          [
            c.user_id,
            `KYC_${input.decision}`,
            notifTitle,
            notifMsg,
            prof.rows[0]?.preferred_language ?? "en",
            input.caseId,
          ],
        );
        await appendAuditLog(tx, {
          actorType: "ADMIN",
          actorId: auth.admin.adminId,
          action: `KYC_${input.decision}`,
          resourceType: "IDENTITY_VERIFICATION",
          resourceId: input.caseId,
          customerId: c.user_id,
          previousState: { status: c.status },
          newState: { status: input.decision },
          reason: input.reason,
        });
        return { caseId: input.caseId, status: input.decision };
      });
      if (!updated) return apiError("RESOURCE_NOT_FOUND", "KYC case not found.");
      return apiSuccess(updated);
    }

    if (input.action === "RESOLVE_RECONCILIATION") {
      if (!auth.admin.roles.some((r) => ["SUPER_ADMIN", "OPERATIONS_REVIEWER"].includes(r))) {
        return apiError("FORBIDDEN", "Operations Reviewer role required.");
      }
      await withSystemContext(async (tx) => {
        await tx.query(
          `UPDATE reconciliation_cases
           SET status = 'RESOLVED', resolution_notes = $2, resolved_by = $3, resolved_at = now()
           WHERE id = $1`,
          [input.caseId, input.resolutionNotes, auth.admin.adminId],
        );
        await appendAuditLog(tx, {
          actorType: "ADMIN",
          actorId: auth.admin.adminId,
          action: "RECONCILIATION_CASE_RESOLVED",
          resourceType: "RECONCILIATION_CASE",
          resourceId: input.caseId,
          reason: input.resolutionNotes,
        });
      });
      return apiSuccess({ resolved: input.caseId });
    }

    if (input.action === "RESOLVE_SUPPORT_TICKET") {
      if (!auth.admin.roles.some((r) => ["SUPER_ADMIN", "SUPPORT_AGENT", "OPERATIONS_REVIEWER"].includes(r))) {
        return apiError("FORBIDDEN", "Support Agent role required.");
      }
      await withSystemContext(async (tx) => {
        await tx.query(
          `UPDATE support_tickets
           SET status = 'RESOLVED', resolution_summary = $2, assigned_admin_id = $3, resolved_at = now(), updated_at = now()
           WHERE id = $1`,
          [input.ticketId, input.resolutionSummary, auth.admin.adminId],
        );
        await appendAuditLog(tx, {
          actorType: "ADMIN",
          actorId: auth.admin.adminId,
          action: "SUPPORT_TICKET_RESOLVED",
          resourceType: "SUPPORT_TICKET",
          resourceId: input.ticketId,
          reason: input.resolutionSummary,
        });
      });
      return apiSuccess({ resolved: input.ticketId });
    }

    if (input.action === "RUN_WORKERS") {
      const workerResult = await withSystemContext((tx) => runScheduledWorkersInTx(tx));
      return apiSuccess(workerResult);
    }

    return apiError("INVALID_REQUEST", "Unsupported admin overview action.");
  } catch (err) {
    return handleRouteError(err);
  }
}
