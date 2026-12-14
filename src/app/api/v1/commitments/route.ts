import { NextRequest } from "next/server";
import { z } from "zod";
import crypto from "node:crypto";
import { apiError, apiSuccess, IsoDateSchema, PositivePaiseStringSchema } from "@/contracts/api";
import { withUserContext } from "@/infrastructure/db/client";
import { handleRouteError, requireCustomer } from "@/infrastructure/http/routeHelpers";
import { addBusinessDaysUtc, calculateUnlockImpactPreview } from "@/domain/commitments/engine";
import { evaluateAffordability } from "@/domain/affordability/engine";
import { computeAndSnapshotSixBalances, ensureUserLedgerBooks, postBalancedJournalInTx } from "@/infrastructure/ledger/ledgerService";
import { appendAuditLog } from "@/infrastructure/security/audit";
import { issuePurposeBoundOtp, verifyPurposeBoundOtp } from "@/integrations/notifications";
import { maskPhone } from "@/infrastructure/security/crypto";
import { getFinancialProvider } from "@/integrations/financial-provider";

const CommitmentActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("CREATE_COMMITMENT"),
    goalId: z.string().uuid(),
    commitmentName: z.string().min(2).max(120),
    maturityDate: IsoDateSchema.optional(),
    coolingOffSeconds: z.number().int().min(0).max(604800).default(86400),
    billReleaseEnabled: z.boolean().default(true),
    termsAccepted: z.literal(true),
  }),
  z.object({
    action: z.literal("CREATE_BILL_INSTRUCTION"),
    commitmentId: z.string().uuid(),
    categoryId: z.string().uuid().optional(),
    billDescription: z.string().min(2).max(140),
    payeeReferenceToken: z.string().min(3).max(80),
    dueDate: IsoDateSchema,
    maximumAmountPaise: PositivePaiseStringSchema,
  }),
  z.object({
    action: z.literal("PREVIEW_UNLOCK"),
    commitmentId: z.string().uuid(),
    requestedAmountPaise: PositivePaiseStringSchema,
    isMedicalEmergency: z.boolean().default(false),
  }),
  z.object({
    action: z.literal("SUBMIT_WITHDRAWAL"),
    commitmentId: z.string().uuid(),
    requestedAmountPaise: PositivePaiseStringSchema,
    reason: z.string().min(5).max(300),
    isMedicalEmergency: z.boolean().default(false),
    declinedPersuasionCall: z.boolean().default(false),
  }),
  z.object({
    action: z.literal("SEND_WITHDRAWAL_OTP"),
    withdrawalId: z.string().uuid(),
  }),
  z.object({
    action: z.literal("CONFIRM_WITHDRAWAL_OTP"),
    withdrawalId: z.string().uuid(),
    challengeId: z.string().uuid(),
    otpCode: z.string().length(6),
    beneficiaryToken: z.string().min(4).default("SIM-BEN-OWN-BANK-01"),
  }),
  z.object({
    action: z.literal("CANCEL_WITHDRAWAL"),
    withdrawalId: z.string().uuid(),
    reason: z.string().max(240).optional(),
  }),
]);

export async function GET() {
  const auth = await requireCustomer();
  if (!auth.ok) return auth.response;

  const data = await withUserContext(auth.customer.userId, async (tx) => {
    const commitments = await tx.query<Record<string, unknown>>(
      `SELECT pc.id, pc.goal_id, sg.goal_name, pc.commitment_name, pc.commitment_status::TEXT,
              pc.protected_from::TEXT, pc.maturity_date::TEXT, pc.cooling_off_seconds,
              pc.release_sla_business_days, pc.terms_version, pc.bill_release_enabled
       FROM protected_commitments pc
       JOIN savings_goals sg ON sg.id = pc.goal_id
       WHERE pc.user_id = $1 AND pc.archived_at IS NULL
       ORDER BY pc.created_at DESC`,
      [auth.customer.userId],
    );
    const bills = await tx.query<Record<string, unknown>>(
      `SELECT id, protected_commitment_id, bill_description, payee_reference_token,
              due_date::TEXT, maximum_amount_paise::TEXT, status, provider_release_reference, executed_at::TEXT
       FROM bill_release_instructions
       WHERE user_id = $1 AND archived_at IS NULL
       ORDER BY due_date ASC`,
      [auth.customer.userId],
    );
    const withdrawals = await tx.query<Record<string, unknown>>(
      `SELECT wr.id, wr.protected_commitment_id, wr.request_reference, wr.requested_amount_paise::TEXT,
              wr.reason, wr.is_medical_emergency, wr.status::TEXT, wr.impact_preview,
              wr.cooling_off_started_at::TEXT, wr.cooling_off_completed_at::TEXT,
              wr.submitted_at::TEXT, wr.review_deadline_at::TEXT, wr.sla_deadline_at::TEXT,
              wr.customer_otp_verified_at::TEXT, wr.provider_release_reference, wr.declined_persuasion_call,
              wr.rejection_reason, wr.completed_at::TEXT,
              (SELECT COUNT(*)::INT FROM withdrawal_approvals wa WHERE wa.withdrawal_request_id = wr.id AND wa.decision = 'APPROVED') AS approval_count
       FROM withdrawal_requests wr
       WHERE wr.user_id = $1 AND wr.protected_commitment_id IS NOT NULL
       ORDER BY wr.submitted_at DESC`,
      [auth.customer.userId],
    );
    const balances = await computeAndSnapshotSixBalances(tx, auth.customer.userId, false);

    return {
      lockedCommitmentBalancePaise: balances.lockedCommitmentBalancePaise,
      commitments: commitments.rows,
      billInstructions: bills.rows,
      withdrawals: withdrawals.rows,
    };
  });

  return apiSuccess(data);
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireCustomer();
    if (!auth.ok) return auth.response;
    const input = CommitmentActionSchema.parse(await req.json());

    if (input.action === "CREATE_COMMITMENT") {
      const created = await withUserContext(auth.customer.userId, async (tx) => {
        const g = await tx.query(`SELECT id FROM savings_goals WHERE id = $1 AND user_id = $2`, [
          input.goalId,
          auth.customer.userId,
        ]);
        if (g.rows.length === 0) return null;
        const istToday = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
        const ins = await tx.query<Record<string, unknown>>(
          `INSERT INTO protected_commitments (
             user_id, goal_id, commitment_name, protected_from, maturity_date,
             cooling_off_seconds, terms_version, terms_accepted_at, bill_release_enabled
           ) VALUES ($1,$2,$3,$4,$5,$6,'v1.0-MODEL-A',now(),$7)
           RETURNING id, commitment_name, commitment_status::TEXT, protected_from::TEXT, maturity_date::TEXT, cooling_off_seconds`,
          [
            auth.customer.userId,
            input.goalId,
            input.commitmentName.trim(),
            istToday,
            input.maturityDate ?? null,
            input.coolingOffSeconds,
            input.billReleaseEnabled,
          ],
        );
        return ins.rows[0];
      });
      if (!created) return apiError("GOAL_NOT_FOUND", "Goal not found.");
      return apiSuccess(created, 201);
    }

    if (input.action === "CREATE_BILL_INSTRUCTION") {
      const created = await withUserContext(auth.customer.userId, async (tx) => {
        const cm = await tx.query(`SELECT id FROM protected_commitments WHERE id = $1 AND user_id = $2`, [
          input.commitmentId,
          auth.customer.userId,
        ]);
        if (cm.rows.length === 0) return null;
        const ins = await tx.query<Record<string, unknown>>(
          `INSERT INTO bill_release_instructions (
             user_id, protected_commitment_id, category_id, bill_description,
             payee_reference_token, due_date, maximum_amount_paise, status
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,'SCHEDULED')
           RETURNING id, bill_description, due_date::TEXT, maximum_amount_paise::TEXT, status`,
          [
            auth.customer.userId,
            input.commitmentId,
            input.categoryId ?? null,
            input.billDescription.trim(),
            input.payeeReferenceToken.trim(),
            input.dueDate,
            input.maximumAmountPaise,
          ],
        );
        return ins.rows[0];
      });
      if (!created) return apiError("RESOURCE_NOT_FOUND", "Protected commitment not found.");
      return apiSuccess(created, 201);
    }

    if (input.action === "PREVIEW_UNLOCK" || input.action === "SUBMIT_WITHDRAWAL") {
      const outcome = await withUserContext(auth.customer.userId, async (tx) => {
        const cmRes = await tx.query<{
          id: string;
          goal_id: string;
          cooling_off_seconds: number;
          target_amount_paise: string;
          end_date: string;
        }>(
          `SELECT pc.id, pc.goal_id, pc.cooling_off_seconds, sg.target_amount_paise::TEXT, sg.end_date::TEXT
           FROM protected_commitments pc
           JOIN savings_goals sg ON sg.id = pc.goal_id
           WHERE pc.id = $1 AND pc.user_id = $2 FOR UPDATE`,
          [input.commitmentId, auth.customer.userId],
        );
        if (cmRes.rows.length === 0) return { notFound: true as const };
        const cm = cmRes.rows[0];

        const balances = await computeAndSnapshotSixBalances(tx, auth.customer.userId, false);
        const locked = BigInt(balances.lockedCommitmentBalancePaise);
        const istToday = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
        const remainingDays = Math.max(
          1,
          Math.ceil(
            (new Date(`${cm.end_date}T00:00:00Z`).getTime() - new Date(`${istToday}T00:00:00Z`).getTime()) /
            86_400_000,
          ),
        );

        const incRes = await tx.query<{ total: string }>(`SELECT COALESCE(SUM(amount_paise),0)::TEXT AS total FROM income_entries WHERE user_id = $1`, [
          auth.customer.userId,
        ]);
        const expRes = await tx.query<{ total: string }>(
          `SELECT COALESCE(SUM(amount_paise),0)::TEXT AS total FROM essential_expense_profiles WHERE user_id = $1 AND archived_at IS NULL`,
          [auth.customer.userId],
        );
        const affRes = await tx.query<{ committed_obligations_paise: string; protected_cash_floor_paise: string; period_days: number }>(
          `SELECT committed_obligations_paise::TEXT, protected_cash_floor_paise::TEXT, period_days FROM affordability_profiles WHERE user_id = $1`,
          [auth.customer.userId],
        );
        const userAff = evaluateAffordability({
          goalTargetPaise: BigInt(cm.target_amount_paise),
          eligibleSavingsPaise: locked,
          remainingDays,
          incomePeriodPaise: BigInt(incRes.rows[0]?.total ?? "0"),
          essentialExpensesPaise: BigInt(expRes.rows[0]?.total ?? "0"),
          committedObligationsPaise: BigInt(affRes.rows[0]?.committed_obligations_paise ?? "0"),
          protectedCashFloorPaise: BigInt(affRes.rows[0]?.protected_cash_floor_paise ?? "0"),
          periodDays: affRes.rows[0]?.period_days ?? 30,
        });

        const preview = calculateUnlockImpactPreview({
          goalTargetPaise: BigInt(cm.target_amount_paise),
          currentProtectedVerifiedPaise: locked,
          otherEligibleProgressPaise: 0n,
          requestedUnlockPaise: BigInt(input.requestedAmountPaise),
          remainingDays,
          coolingOffSeconds: cm.cooling_off_seconds,
          isMedicalEmergency: input.isMedicalEmergency,
          affordableDailyPaise: userAff.affordableDailyPaise,
        });

        const serializedPreview = {
          currentProtectedPaise: preview.currentProtectedPaise.toString(),
          requestedPaise: preview.requestedPaise.toString(),
          remainingProtectedPaise: preview.remainingProtectedPaise.toString(),
          priorDailyTargetPaise: preview.priorDailyTargetPaise.toString(),
          revisedTargetRequiredDailyPaise: preview.revisedTargetRequiredDailyPaise.toString(),
          dailyIncreasePaise: preview.dailyIncreasePaise.toString(),
          revisedDaysAtAffordablePace: preview.revisedDaysAtAffordablePace,
          coolingOffRequiredSeconds: preview.coolingOffRequiredSeconds,
          expeditedEmergencyRoute: preview.expeditedEmergencyRoute,
          slaBusinessDays: preview.slaBusinessDays,
          canProceed: preview.canProceed,
          rejectionReason: preview.rejectionReason,
        };

        if (input.action === "PREVIEW_UNLOCK") {
          return { data: { preview: serializedPreview } };
        }

        if (!preview.canProceed) {
          return { insufficient: true as const, reason: preview.rejectionReason ?? "Insufficient funds." };
        }

        const now = new Date();
        const reviewDeadline = addBusinessDaysUtc(now, 1);
        const slaDeadline = addBusinessDaysUtc(now, 3);
        const coolingCompleted = input.isMedicalEmergency
          ? now
          : new Date(now.getTime() + cm.cooling_off_seconds * 1000);
        const initialStatus = input.isMedicalEmergency || cm.cooling_off_seconds === 0 ? "UNDER_REVIEW" : "COOLING_OFF";
        const ref = `WDR-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;

        const wRes = await tx.query<Record<string, unknown>>(
          `INSERT INTO withdrawal_requests (
             user_id, protected_commitment_id, request_reference, requested_amount_paise,
             reason, is_medical_emergency, status, impact_preview, impact_calculation_version,
             cooling_off_started_at, cooling_off_completed_at, submitted_at,
             review_deadline_at, sla_deadline_at, declined_persuasion_call
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,1,$9,$10,$9,$11,$12,$13)
           RETURNING id, request_reference, status::TEXT, requested_amount_paise::TEXT, is_medical_emergency,
                     review_deadline_at::TEXT, sla_deadline_at::TEXT, cooling_off_completed_at::TEXT`,
          [
            auth.customer.userId,
            input.commitmentId,
            ref,
            input.requestedAmountPaise,
            input.reason.trim(),
            input.isMedicalEmergency,
            initialStatus,
            JSON.stringify(serializedPreview),
            now.toISOString(),
            coolingCompleted.toISOString(),
            reviewDeadline.toISOString(),
            slaDeadline.toISOString(),
            input.declinedPersuasionCall,
          ],
        );

        await appendAuditLog(tx, {
          actorType: "CUSTOMER",
          actorId: auth.customer.userId,
          action: "WITHDRAWAL_REQUEST_SUBMITTED",
          resourceType: "WITHDRAWAL_REQUEST",
          resourceId: String(wRes.rows[0].id),
          customerId: auth.customer.userId,
          newState: {
            requestReference: ref,
            amountPaise: input.requestedAmountPaise,
            isMedicalEmergency: input.isMedicalEmergency,
            status: initialStatus,
          },
        });

        return { data: { withdrawal: wRes.rows[0], preview: serializedPreview } };
      });

      if ("notFound" in outcome) return apiError("RESOURCE_NOT_FOUND", "Protected commitment not found.");
      if ("insufficient" in outcome) {
        return apiError(
          "INSUFFICIENT_VERIFIED_FUNDS",
          outcome.reason ?? "Insufficient verified protected funds.",
        );
      }
      return apiSuccess(outcome.data, input.action === "SUBMIT_WITHDRAWAL" ? 201 : 200);
    }

    if (input.action === "SEND_WITHDRAWAL_OTP") {
      const issued = await withUserContext(auth.customer.userId, (tx) =>
        issuePurposeBoundOtp(tx, {
          userId: auth.customer.userId,
          purpose: "WITHDRAWAL_CONFIRM",
          destinationMasked: maskPhone(auth.customer.phoneE164 ?? "+919800000000"),
        }),
      );
      return apiSuccess({
        challengeId: issued.challengeId,
        purpose: "WITHDRAWAL_CONFIRM",
        expiresAt: issued.expiresAt,
        ...(process.env.SURE_SAVINGS_ENV !== "PRODUCTION" ? { sandboxDemoOtp: issued.demoOtpCode } : {}),
      });
    }

    if (input.action === "CONFIRM_WITHDRAWAL_OTP") {
      const provider = getFinancialProvider();
      const outcome = await withUserContext(auth.customer.userId, async (tx) => {
        const wrRes = await tx.query<{
          id: string;
          request_reference: string;
          requested_amount_paise: string;
          status: string;
        }>(
          `SELECT id, request_reference, requested_amount_paise::TEXT, status::TEXT
           FROM withdrawal_requests WHERE id = $1 AND user_id = $2 FOR UPDATE`,
          [input.withdrawalId, auth.customer.userId],
        );
        if (wrRes.rows.length === 0) return { notFound: true as const };
        const wr = wrRes.rows[0];
        if (wr.status !== "APPROVED") {
          return { invalidState: true as const, msg: `Withdrawal must be APPROVED by 2 admins before OTP release (current: ${wr.status}).` };
        }

        const otpRes = await verifyPurposeBoundOtp(tx, {
          challengeId: input.challengeId,
          userId: auth.customer.userId,
          purpose: "WITHDRAWAL_CONFIRM",
          otpCode: input.otpCode,
        });
        if (!otpRes.ok) return { otpError: otpRes.code };

        const ownValid = await provider.verifyBeneficiaryOwnership(input.beneficiaryToken);
        if (!ownValid) return { invalidState: true as const, msg: "Own-bank beneficiary verification failed." };

        const amount = BigInt(wr.requested_amount_paise);
        const pTx = await provider.requestWithdrawal({
          instructionId: wr.request_reference,
          customerReference: auth.customer.customerCode,
          amountPaise: amount,
          currency: "INR",
          purpose: "WITHDRAWAL",
          idempotencyKey: `RELEASE-${wr.id}`,
        });

        const books = await ensureUserLedgerBooks(tx, auth.customer.userId);
        const cmAsset = await tx.query<{ id: string }>(
          `SELECT id FROM ledger_accounts WHERE ledger_book_id = $1 AND account_code = '1003-COMMITMENT-CUSTODY'`,
          [books.books.COMMITMENT],
        );
        await postBalancedJournalInTx(tx, {
          ledgerBookId: books.books.COMMITMENT,
          bookType: "COMMITMENT",
          ownerUserId: auth.customer.userId,
          journalType: "COMMITMENT_UNLOCK_RELEASE",
          sourceType: "WITHDRAWAL_REQUEST",
          sourceReference: wr.request_reference,
          idempotencyKey: `RELEASE-${wr.id}`,
          description: `Dual-approved + OTP commitment release (${pTx.environment})`,
          initiatedBy: auth.customer.userId,
          postings: [
            { accountId: books.accounts.commitmentLiabilityId, accountCode: "2003-COMMITMENT-LOCKED", side: "DEBIT", amountPaise: amount },
            { accountId: cmAsset.rows[0].id, accountCode: "1003-COMMITMENT-CUSTODY", side: "CREDIT", amountPaise: amount },
          ],
        });

        await tx.query(
          `UPDATE withdrawal_requests
           SET status = 'COMPLETED', customer_otp_verified_at = now(), beneficiary_provider_token = $2,
               beneficiary_ownership_verified_at = now(), provider_release_reference = $3, completed_at = now(), updated_at = now()
           WHERE id = $1`,
          [wr.id, input.beneficiaryToken, pTx.providerReference],
        );
        const balances = await computeAndSnapshotSixBalances(tx, auth.customer.userId, true);
        await appendAuditLog(tx, {
          actorType: "CUSTOMER",
          actorId: auth.customer.userId,
          action: "WITHDRAWAL_OTP_CONFIRMED_AND_COMPLETED",
          resourceType: "WITHDRAWAL_REQUEST",
          resourceId: wr.id,
          customerId: auth.customer.userId,
          newState: { providerReference: pTx.providerReference, isSimulated: pTx.isSimulated },
        });
        return { data: { status: "COMPLETED", providerReference: pTx.providerReference, balances } };
      });

      if ("notFound" in outcome) return apiError("RESOURCE_NOT_FOUND", "Withdrawal request not found.");
      if ("otpError" in outcome && outcome.otpError) return apiError(outcome.otpError, "Invalid or expired withdrawal OTP.");
      if ("invalidState" in outcome) {
        return apiError(
          "INVALID_STATE_TRANSITION",
          outcome.msg ?? "Withdrawal cannot be OTP-confirmed in its current state.",
        );
      }
      return apiSuccess(outcome.data);
    }

    if (input.action === "CANCEL_WITHDRAWAL") {
      const outcome = await withUserContext(auth.customer.userId, async (tx) => {
        const res = await tx.query<{ status: string }>(
          `SELECT status::TEXT FROM withdrawal_requests WHERE id = $1 AND user_id = $2 FOR UPDATE`,
          [input.withdrawalId, auth.customer.userId],
        );
        if (res.rows.length === 0) return { notFound: true as const };
        if (["PROCESSING", "COMPLETED", "REJECTED", "CANCELLED"].includes(res.rows[0].status)) {
          return { invalid: true as const };
        }
        await tx.query(
          `UPDATE withdrawal_requests SET status = 'CANCELLED', cancelled_at = now(), updated_at = now() WHERE id = $1`,
          [input.withdrawalId],
        );
        return { data: { id: input.withdrawalId, status: "CANCELLED" } };
      });
      if ("notFound" in outcome) return apiError("RESOURCE_NOT_FOUND", "Withdrawal not found.");
      if ("invalid" in outcome) return apiError("INVALID_STATE_TRANSITION", "Cannot cancel after processing starts.");
      return apiSuccess(outcome.data);
    }

    return apiError("INVALID_REQUEST", "Unsupported commitment action.");
  } catch (err) {
    return handleRouteError(err);
  }
}
