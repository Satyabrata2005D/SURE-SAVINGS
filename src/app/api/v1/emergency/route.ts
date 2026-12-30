import { NextRequest } from "next/server";
import { z } from "zod";
import crypto from "node:crypto";
import { apiError, apiSuccess, PaiseStringSchema, PositivePaiseStringSchema } from "@/contracts/api";
import { withUserContext } from "@/infrastructure/db/client";
import { handleRouteError, requireCustomer } from "@/infrastructure/http/routeHelpers";
import {
  computeAndSnapshotSixBalances,
  ensureUserLedgerBooks,
  postBalancedJournalInTx,
} from "@/infrastructure/ledger/ledgerService";
import { getCurrentEnvironmentMode, getFinancialProvider } from "@/integrations/financial-provider";
import { appendAuditLog } from "@/infrastructure/security/audit";
import { addBusinessDaysUtc } from "@/domain/commitments/engine";

function getIstToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
}

function addDaysIso(baseIso: string, days: number): string {
  const ms = new Date(`${baseIso}T00:00:00Z`).getTime() + days * 86_400_000;
  return new Date(ms).toISOString().slice(0, 10);
}

function daysBetweenIso(fromIso: string, toIso: string): number {
  const fromMs = new Date(`${fromIso}T00:00:00Z`).getTime();
  const toMs = new Date(`${toIso}T00:00:00Z`).getTime();
  return Math.ceil((toMs - fromMs) / 86_400_000);
}

const EmergencyActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("DEPOSIT_LOCKED"),
    pocketName: z.string().min(2).max(100),
    amountPaise: PositivePaiseStringSchema,
    lockPeriodDays: z.number().int().min(0).max(3650),
    description: z.string().max(240).optional(),
  }),
  z.object({
    action: z.literal("WITHDRAW_AFTER_MATURITY"),
    pocketId: z.string().uuid(),
    amountPaise: PositivePaiseStringSchema,
    reason: z.string().max(240).optional(),
  }),
  z.object({
    action: z.literal("REQUEST_EARLY_WITHDRAWAL"),
    pocketId: z.string().uuid(),
    amountPaise: PositivePaiseStringSchema,
    reason: z.string().min(3).max(240),
  }),
  z.object({
    action: z.literal("EXECUTE_APPROVED_EARLY_WITHDRAWAL"),
    withdrawalId: z.string().uuid(),
  }),
  // Backwards-compatible pocket actions
  z.object({
    action: z.literal("CREATE_POCKET"),
    pocketName: z.string().min(2).max(100),
    targetAmountPaise: PaiseStringSchema.optional(),
    initialFundingPaise: PaiseStringSchema.optional(),
    fundReserveOnCreate: z.boolean().default(true),
    contributionFrequency: z.enum(["DAILY", "WEEKLY", "MONTHLY", "IRREGULAR"]).default("DAILY"),
    lockPeriodDays: z.number().int().min(0).max(3650).default(0),
    description: z.string().max(240).optional(),
  }),
  z.object({
    action: z.literal("ADD_EMERGENCY_FUNDS"),
    pocketId: z.string().uuid(),
    amountPaise: PositivePaiseStringSchema,
    note: z.string().max(240).optional(),
  }),
  z.object({
    action: z.literal("EDIT_POCKET"),
    pocketId: z.string().uuid(),
    pocketName: z.string().min(2).max(100).optional(),
    targetAmountPaise: PaiseStringSchema.nullable().optional(),
    contributionFrequency: z.enum(["DAILY", "WEEKLY", "MONTHLY", "IRREGULAR"]).optional(),
    description: z.string().max(240).nullable().optional(),
  }),
  z.object({
    action: z.literal("ARCHIVE_POCKET"),
    pocketId: z.string().uuid(),
  }),
  z.object({
    action: z.literal("WITHDRAW_EMERGENCY"),
    pocketId: z.string().uuid(),
    amountPaise: PositivePaiseStringSchema,
    reason: z.string().min(3).max(240),
  }),
]);

type TxClient = Parameters<Parameters<typeof withUserContext>[1]>[0];

async function postEmergencyFundingInTx(
  tx: TxClient,
  params: {
    userId: string;
    pocketId: string;
    pocketName: string;
    amountPaise: bigint;
    description?: string;
    idempotencyKey: string;
    isInitialFunding?: boolean;
  },
) {
  const books = await ensureUserLedgerBooks(tx, params.userId);
  const emAsset = await tx.query<{ id: string }>(
    `SELECT id FROM ledger_accounts WHERE ledger_book_id = $1 AND account_code = '1002-EMERGENCY-CUSTODY'`,
    [books.books.EMERGENCY_FUND],
  );
  // Each deposit needs a globally unique source_reference under uq_journal_source while keeping the pocketId prefix for per-pocket rollups.
  const sourceRef = params.isInitialFunding
    ? params.pocketId
    : `${params.pocketId}:${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
  const jrn = await postBalancedJournalInTx(tx, {
    ledgerBookId: books.books.EMERGENCY_FUND,
    bookType: "EMERGENCY_FUND",
    ownerUserId: params.userId,
    journalType: "EMERGENCY_RESERVE_ADD",
    sourceType: "EMERGENCY_POCKET",
    sourceReference: sourceRef,
    idempotencyKey: params.idempotencyKey,
    description: params.description || `Added emergency reserve to ${params.pocketName}`,
    initiatedBy: params.userId,
    postings: [
      {
        accountId: emAsset.rows[0].id,
        accountCode: "1002-EMERGENCY-CUSTODY",
        side: "DEBIT",
        amountPaise: params.amountPaise,
      },
      {
        accountId: books.accounts.emergencyLiabilityId,
        accountCode: "2002-EMERGENCY-RESERVE",
        side: "CREDIT",
        amountPaise: params.amountPaise,
      },
    ],
  });
  const balances = await computeAndSnapshotSixBalances(tx, params.userId, true);
  return { journalReference: jrn.journalReference, balances };
}

async function postEmergencyReleaseInTx(
  tx: TxClient,
  params: {
    userId: string;
    reqRef: string;
    amountPaise: bigint;
    description: string;
  },
) {
  const books = await ensureUserLedgerBooks(tx, params.userId);
  const emAsset = await tx.query<{ id: string }>(
    `SELECT id FROM ledger_accounts WHERE ledger_book_id = $1 AND account_code = '1002-EMERGENCY-CUSTODY'`,
    [books.books.EMERGENCY_FUND],
  );
  const jrn = await postBalancedJournalInTx(tx, {
    ledgerBookId: books.books.EMERGENCY_FUND,
    bookType: "EMERGENCY_FUND",
    ownerUserId: params.userId,
    journalType: "EMERGENCY_WITHDRAWAL",
    sourceType: "EMERGENCY_WITHDRAWAL",
    sourceReference: params.reqRef,
    idempotencyKey: params.reqRef,
    description: params.description,
    initiatedBy: params.userId,
    postings: [
      {
        accountId: books.accounts.emergencyLiabilityId,
        accountCode: "2002-EMERGENCY-RESERVE",
        side: "DEBIT",
        amountPaise: params.amountPaise,
      },
      {
        accountId: emAsset.rows[0].id,
        accountCode: "1002-EMERGENCY-CUSTODY",
        side: "CREDIT",
        amountPaise: params.amountPaise,
      },
    ],
  });
  return jrn;
}

export async function GET() {
  const auth = await requireCustomer();
  if (!auth.ok) return auth.response;

  const istToday = getIstToday();

  const data = await withUserContext(auth.customer.userId, async (tx) => {
    const rawPockets = await tx.query<{
      id: string;
      pocket_name: string;
      target_amount_paise: string | null;
      contribution_frequency: string | null;
      description: string | null;
      lock_period_days: number;
      maturity_date: string | null;
      locked_at: string | null;
      withdrawn_amount_paise: string;
      created_at: string;
      funded_paise: string;
    }>(
      `SELECT ep.id, ep.pocket_name, ep.target_amount_paise::TEXT, ep.contribution_frequency::TEXT,
              ep.description, COALESCE(ep.lock_period_days, 0) AS lock_period_days,
              ep.maturity_date::TEXT, ep.locked_at::TEXT,
              COALESCE(ep.withdrawn_amount_paise, 0)::TEXT AS withdrawn_amount_paise,
              ep.created_at::TEXT,
              COALESCE((
                SELECT SUM(lp.amount_paise)
                FROM ledger_journal_entries lje
                JOIN ledger_postings lp ON lp.journal_entry_id = lje.id
                JOIN ledger_accounts la ON la.id = lp.account_id
                WHERE lje.owner_user_id = ep.user_id
                  AND lje.source_type = 'EMERGENCY_POCKET'
                  AND (lje.source_reference = ep.id::TEXT OR lje.source_reference LIKE ep.id::TEXT || ':%')
                  AND lje.status = 'POSTED'
                  AND la.account_code = '2002-EMERGENCY-RESERVE'
                  AND lp.side = 'CREDIT'
              ), 0)::TEXT AS funded_paise
       FROM emergency_pockets ep
       WHERE ep.user_id = $1 AND ep.archived_at IS NULL
       ORDER BY ep.created_at DESC`,
      [auth.customer.userId],
    );

    const balances = await computeAndSnapshotSixBalances(tx, auth.customer.userId, false);
    const totalAvailablePaise = BigInt(balances.availableEmergencyBalancePaise);

    let lockedBalancePaise = 0n;
    let maturedBalancePaise = 0n;
    let trackedPocketRemainingPaise = 0n;

    const pockets = rawPockets.rows.map((p) => {
      const funded = BigInt(p.funded_paise || "0");
      const withdrawn = BigInt(p.withdrawn_amount_paise || "0");
      const remaining = funded > withdrawn ? funded - withdrawn : 0n;
      const hasLock = Boolean(p.maturity_date) && p.lock_period_days > 0;
      const daysUntilMaturity = p.maturity_date ? Math.max(0, daysBetweenIso(istToday, p.maturity_date)) : 0;
      const isMatured = !hasLock || daysUntilMaturity === 0;

      trackedPocketRemainingPaise += remaining;
      if (remaining > 0n) {
        if (isMatured) {
          maturedBalancePaise += remaining;
        } else {
          lockedBalancePaise += remaining;
        }
      }

      return {
        ...p,
        funded_paise: funded.toString(),
        withdrawn_amount_paise: withdrawn.toString(),
        remaining_paise: remaining.toString(),
        is_matured: isMatured,
        days_until_maturity: daysUntilMaturity,
        lock_status:
          remaining === 0n && funded > 0n
            ? "WITHDRAWN"
            : isMatured
              ? "MATURED"
              : "LOCKED",
      };
    });

    const legacyUnassignedPaise =
      totalAvailablePaise > trackedPocketRemainingPaise
        ? totalAvailablePaise - trackedPocketRemainingPaise
        : 0n;

    const history = await tx.query<Record<string, unknown>>(
      `SELECT lje.id, lje.journal_reference, lje.journal_type, lje.description, lje.transaction_at::TEXT,
              SUM(lp.amount_paise) FILTER (WHERE lp.side = 'CREDIT')::TEXT AS amount_paise
       FROM ledger_journal_entries lje
       JOIN ledger_books lb ON lb.id = lje.ledger_book_id
       JOIN ledger_postings lp ON lp.journal_entry_id = lje.id
       WHERE lje.owner_user_id = $1 AND lb.book_type = 'EMERGENCY_FUND' AND lje.status = 'POSTED'
       GROUP BY lje.id
       ORDER BY lje.transaction_at DESC`,
      [auth.customer.userId],
    );

    const withdrawals = await tx.query<Record<string, unknown>>(
      `SELECT wr.id, wr.request_reference, wr.emergency_pocket_id,
              ep.pocket_name, ep.maturity_date::TEXT,
              wr.requested_amount_paise::TEXT, wr.reason, wr.status::TEXT,
              wr.is_early_emergency_request, wr.rejection_reason,
              wr.provider_release_reference, wr.completed_at::TEXT, wr.submitted_at::TEXT
       FROM withdrawal_requests wr
       LEFT JOIN emergency_pockets ep ON ep.id = wr.emergency_pocket_id
       WHERE wr.user_id = $1 AND wr.emergency_pocket_id IS NOT NULL
       ORDER BY wr.submitted_at DESC`,
      [auth.customer.userId],
    );

    const earlyWithdrawalRequests = withdrawals.rows.filter(
      (w) => Boolean(w.is_early_emergency_request),
    );
    const pendingAdminRequestsCount = earlyWithdrawalRequests.filter((w) =>
      ["SUBMITTED", "UNDER_REVIEW", "DUAL_APPROVAL_PENDING", "SLA_ESCALATED"].includes(String(w.status)),
    ).length;
    const approvedReadyCount = earlyWithdrawalRequests.filter(
      (w) => String(w.status) === "APPROVED",
    ).length;

    return {
      istToday,
      pockets,
      availableEmergencyBalancePaise: balances.availableEmergencyBalancePaise,
      summary: {
        totalBalancePaise: totalAvailablePaise.toString(),
        lockedBalancePaise: lockedBalancePaise.toString(),
        maturedBalancePaise: maturedBalancePaise.toString(),
        legacyUnassignedPaise: legacyUnassignedPaise.toString(),
        pendingAdminRequestsCount,
        approvedReadyCount,
      },
      history: history.rows,
      withdrawals: withdrawals.rows,
      earlyWithdrawalRequests,
    };
  });

  return apiSuccess(data);
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireCustomer();
    if (!auth.ok) return auth.response;
    const input = EmergencyActionSchema.parse(await req.json());
    const istToday = getIstToday();

    // 1. DEPOSIT SYSTEM: Create locked (or instant-access if 0 days) emergency deposit
    if (input.action === "DEPOSIT_LOCKED") {
      const amount = BigInt(input.amountPaise);
      const maturityDate = input.lockPeriodDays > 0 ? addDaysIso(istToday, input.lockPeriodDays) : null;

      const outcome = await withUserContext(auth.customer.userId, async (tx) => {
        const res = await tx.query<Record<string, unknown>>(
          `INSERT INTO emergency_pockets (
             user_id, pocket_name, target_amount_paise, contribution_frequency,
             description, lock_period_days, maturity_date, locked_at, withdrawn_amount_paise
           ) VALUES ($1,$2,$3,'IRREGULAR',$4,$5,$6,$7,0)
           RETURNING id, pocket_name, target_amount_paise::TEXT, lock_period_days, maturity_date::TEXT, description`,
          [
            auth.customer.userId,
            input.pocketName.trim(),
            input.amountPaise,
            input.description?.trim() || null,
            input.lockPeriodDays,
            maturityDate,
            input.lockPeriodDays > 0 ? new Date().toISOString() : null,
          ],
        );
        const pocket = res.rows[0];
        const funded = await postEmergencyFundingInTx(tx, {
          userId: auth.customer.userId,
          pocketId: String(pocket.id),
          pocketName: String(pocket.pocket_name),
          amountPaise: amount,
          description:
            input.lockPeriodDays > 0
              ? `Locked deposit for ${pocket.pocket_name} (${input.lockPeriodDays}d, matures ${maturityDate})`
              : `Instant-access emergency reserve for ${pocket.pocket_name}`,
          idempotencyKey: `EMG-LOCK-${String(pocket.id)}`,
        });

        await appendAuditLog(tx, {
          actorType: "CUSTOMER",
          actorId: auth.customer.userId,
          action: "EMERGENCY_LOCKED_DEPOSIT_CREATED",
          resourceType: "EMERGENCY_POCKET",
          resourceId: String(pocket.id),
          customerId: auth.customer.userId,
          newState: {
            purpose: pocket.pocket_name,
            amountPaise: input.amountPaise,
            lockPeriodDays: input.lockPeriodDays,
            maturityDate,
            journalReference: funded.journalReference,
          },
        });

        return {
          ...pocket,
          fundedAmountPaise: input.amountPaise,
          journalReference: funded.journalReference,
          availableEmergencyBalancePaise: funded.balances.availableEmergencyBalancePaise,
        };
      });
      return apiSuccess(outcome, 201);
    }

    // 2. WITHDRAWAL SYSTEM (Option A): Withdraw After Maturity
    if (input.action === "WITHDRAW_AFTER_MATURITY" || input.action === "WITHDRAW_EMERGENCY") {
      const provider = getFinancialProvider();
      if (!provider.capabilities.canInitiateWithdrawal) {
        return apiError(
          "PROVIDER_UNAVAILABLE",
          "In Model A tracking mode, emergency funds remain in your own bank account—no internal payout required.",
        );
      }

      const reqRef = `EMG-WDR-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
      const amount = BigInt(input.amountPaise);
      const reason = input.reason?.trim() || "Matured emergency deposit withdrawal";

      const result = await withUserContext(auth.customer.userId, async (tx) => {
        const pRes = await tx.query<{
          id: string;
          pocket_name: string;
          lock_period_days: number;
          maturity_date: string | null;
          withdrawn_amount_paise: string;
          funded_paise: string;
        }>(
          `SELECT ep.id, ep.pocket_name,
                  COALESCE(ep.lock_period_days, 0) AS lock_period_days,
                  ep.maturity_date::TEXT,
                  COALESCE(ep.withdrawn_amount_paise, 0)::TEXT AS withdrawn_amount_paise,
                  COALESCE((
                    SELECT SUM(lp.amount_paise)
                    FROM ledger_journal_entries lje
                    JOIN ledger_postings lp ON lp.journal_entry_id = lje.id
                    JOIN ledger_accounts la ON la.id = lp.account_id
                    WHERE lje.owner_user_id = ep.user_id
                      AND lje.source_type = 'EMERGENCY_POCKET'
                      AND lje.source_reference = ep.id::TEXT
                      AND lje.status = 'POSTED'
                      AND la.account_code = '2002-EMERGENCY-RESERVE'
                      AND lp.side = 'CREDIT'
                  ), 0)::TEXT AS funded_paise
           FROM emergency_pockets ep
           WHERE ep.id = $1 AND ep.user_id = $2 AND ep.archived_at IS NULL
           FOR UPDATE`,
          [input.pocketId, auth.customer.userId],
        );
        if (pRes.rows.length === 0) return { notFound: true as const };
        const pocket = pRes.rows[0];

        if (pocket.maturity_date && pocket.lock_period_days > 0 && istToday < pocket.maturity_date) {
          return { lockedUntil: pocket.maturity_date };
        }

        const funded = BigInt(pocket.funded_paise || "0");
        const withdrawn = BigInt(pocket.withdrawn_amount_paise || "0");
        const pocketRemaining = funded > withdrawn ? funded - withdrawn : 0n;
        const balances = await computeAndSnapshotSixBalances(tx, auth.customer.userId, false);
        const totalAvailable = BigInt(balances.availableEmergencyBalancePaise);
        const maxAllowed = pocketRemaining < totalAvailable ? pocketRemaining : totalAvailable;

        if (amount > maxAllowed) {
          return { insufficient: true as const, available: maxAllowed.toString() };
        }

        const pTx = await provider.requestWithdrawal({
          instructionId: reqRef,
          customerReference: auth.customer.customerCode,
          amountPaise: amount,
          currency: "INR",
          purpose: "WITHDRAWAL",
          idempotencyKey: reqRef,
        });

        const jrn = await postEmergencyReleaseInTx(tx, {
          userId: auth.customer.userId,
          reqRef,
          amountPaise: amount,
          description: `Matured Emergency Withdrawal (${getCurrentEnvironmentMode()}) — ${pocket.pocket_name}: ${reason}`,
        });

        await tx.query(
          `UPDATE emergency_pockets
           SET withdrawn_amount_paise = COALESCE(withdrawn_amount_paise, 0) + $2,
               updated_at = now()
           WHERE id = $1`,
          [pocket.id, input.amountPaise],
        );

        const wRes = await tx.query<Record<string, unknown>>(
          `INSERT INTO withdrawal_requests (
             user_id, emergency_pocket_id, request_reference, requested_amount_paise,
             reason, is_medical_emergency, is_early_emergency_request, status,
             review_deadline_at, sla_deadline_at, provider_release_reference, completed_at
           ) VALUES ($1,$2,$3,$4,$5,FALSE,FALSE,'COMPLETED',now(),now(),$6,now())
           RETURNING id, request_reference, requested_amount_paise::TEXT, status::TEXT, provider_release_reference`,
          [auth.customer.userId, input.pocketId, reqRef, input.amountPaise, reason, pTx.providerReference],
        );

        const updatedBal = await computeAndSnapshotSixBalances(tx, auth.customer.userId, true);
        await appendAuditLog(tx, {
          actorType: "CUSTOMER",
          actorId: auth.customer.userId,
          action: "EMERGENCY_WITHDRAWAL_COMPLETED",
          resourceType: "WITHDRAWAL_REQUEST",
          resourceId: String(wRes.rows[0].id),
          customerId: auth.customer.userId,
          newState: {
            pocketName: pocket.pocket_name,
            amountPaise: input.amountPaise,
            journalReference: jrn.journalReference,
            isSimulated: pTx.isSimulated,
          },
        });

        return {
          data: { withdrawal: wRes.rows[0], journalReference: jrn.journalReference, balances: updatedBal },
        };
      });

      if ("notFound" in result) return apiError("RESOURCE_NOT_FOUND", "Emergency deposit not found.");
      if ("lockedUntil" in result) {
        return apiError(
          "INVALID_STATE_TRANSITION",
          `This deposit is locked until ${result.lockedUntil}. Use "Before Maturity" to request Admin Portal approval.`,
        );
      }
      if ("insufficient" in result) {
        return apiError(
          "INSUFFICIENT_VERIFIED_FUNDS",
          `Available balance for this deposit (₹${Number(result.available) / 100}) is below the requested amount.`,
        );
      }
      return apiSuccess(result.data, 201);
    }

    // 3. WITHDRAWAL SYSTEM (Option B): Before Maturity -> Send request to Admin Portal
    if (input.action === "REQUEST_EARLY_WITHDRAWAL") {
      const amount = BigInt(input.amountPaise);
      const reqRef = `EMG-EARLY-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
      const now = new Date();
      const reviewDeadline = addBusinessDaysUtc(now, 1);
      const slaDeadline = addBusinessDaysUtc(now, 3);

      const result = await withUserContext(auth.customer.userId, async (tx) => {
        const pRes = await tx.query<{
          id: string;
          pocket_name: string;
          lock_period_days: number;
          maturity_date: string | null;
          withdrawn_amount_paise: string;
          funded_paise: string;
        }>(
          `SELECT ep.id, ep.pocket_name,
                  COALESCE(ep.lock_period_days, 0) AS lock_period_days,
                  ep.maturity_date::TEXT,
                  COALESCE(ep.withdrawn_amount_paise, 0)::TEXT AS withdrawn_amount_paise,
                  COALESCE((
                    SELECT SUM(lp.amount_paise)
                    FROM ledger_journal_entries lje
                    JOIN ledger_postings lp ON lp.journal_entry_id = lje.id
                    JOIN ledger_accounts la ON la.id = lp.account_id
                    WHERE lje.owner_user_id = ep.user_id
                      AND lje.source_type = 'EMERGENCY_POCKET'
                      AND lje.source_reference = ep.id::TEXT
                      AND lje.status = 'POSTED'
                      AND la.account_code = '2002-EMERGENCY-RESERVE'
                      AND lp.side = 'CREDIT'
                  ), 0)::TEXT AS funded_paise
           FROM emergency_pockets ep
           WHERE ep.id = $1 AND ep.user_id = $2 AND ep.archived_at IS NULL`,
          [input.pocketId, auth.customer.userId],
        );
        if (pRes.rows.length === 0) return { notFound: true as const };
        const pocket = pRes.rows[0];

        const funded = BigInt(pocket.funded_paise || "0");
        const withdrawn = BigInt(pocket.withdrawn_amount_paise || "0");
        const remaining = funded > withdrawn ? funded - withdrawn : 0n;
        if (amount > remaining) {
          return { insufficient: true as const, available: remaining.toString() };
        }

        const pendingRes = await tx.query<{ total: string }>(
          `SELECT COALESCE(SUM(requested_amount_paise), 0)::TEXT AS total
           FROM withdrawal_requests
           WHERE emergency_pocket_id = $1
             AND is_early_emergency_request = TRUE
             AND status IN ('SUBMITTED', 'UNDER_REVIEW', 'DUAL_APPROVAL_PENDING', 'APPROVED', 'SLA_ESCALATED')`,
          [pocket.id],
        );
        const alreadyRequested = BigInt(pendingRes.rows[0]?.total ?? "0");
        if (alreadyRequested + amount > remaining) {
          return {
            pendingOverflow: true as const,
            available: (remaining > alreadyRequested ? remaining - alreadyRequested : 0n).toString(),
          };
        }

        const wRes = await tx.query<Record<string, unknown>>(
          `INSERT INTO withdrawal_requests (
             user_id, emergency_pocket_id, request_reference, requested_amount_paise,
             reason, is_medical_emergency, is_early_emergency_request, status,
             submitted_at, review_deadline_at, sla_deadline_at
           ) VALUES ($1,$2,$3,$4,$5,FALSE,TRUE,'UNDER_REVIEW',$6,$7,$8)
           RETURNING id, request_reference, requested_amount_paise::TEXT, status::TEXT, submitted_at::TEXT`,
          [
            auth.customer.userId,
            pocket.id,
            reqRef,
            input.amountPaise,
            input.reason.trim(),
            now.toISOString(),
            reviewDeadline.toISOString(),
            slaDeadline.toISOString(),
          ],
        );

        await appendAuditLog(tx, {
          actorType: "CUSTOMER",
          actorId: auth.customer.userId,
          action: "EMERGENCY_EARLY_WITHDRAWAL_REQUESTED",
          resourceType: "WITHDRAWAL_REQUEST",
          resourceId: String(wRes.rows[0].id),
          customerId: auth.customer.userId,
          newState: {
            requestReference: reqRef,
            pocketName: pocket.pocket_name,
            maturityDate: pocket.maturity_date,
            amountPaise: input.amountPaise,
            reason: input.reason.trim(),
          },
        });

        await tx.query(
          `INSERT INTO notifications (
             user_id, notification_type, title, message, language_code, channel, delivery_status, related_resource_type, related_resource_id, sent_at
           ) VALUES ($1, 'EMERGENCY_EARLY_REQ', 'Early withdrawal sent to Admin Portal', $2, 'en', 'IN_APP', 'SENT', 'WITHDRAWAL_REQUEST', $3, now())`,
          [
            auth.customer.userId,
            `Your early withdrawal request ${reqRef} for "${pocket.pocket_name}" is under Admin review. You can withdraw once approved.`,
            wRes.rows[0].id,
          ],
        );

        return { data: wRes.rows[0] };
      });

      if ("notFound" in result) return apiError("RESOURCE_NOT_FOUND", "Emergency deposit not found.");
      if ("insufficient" in result) {
        return apiError(
          "INSUFFICIENT_VERIFIED_FUNDS",
          `Deposit remaining balance (₹${Number(result.available) / 100}) is below requested amount.`,
        );
      }
      if ("pendingOverflow" in result) {
        return apiError(
          "INVALID_STATE_TRANSITION",
          `You already have pending/approved early requests on this deposit. Remaining requestable amount: ₹${Number(result.available) / 100}.`,
        );
      }
      return apiSuccess(result.data, 201);
    }

    // 4. EXECUTE APPROVED EARLY WITHDRAWAL (only after Admin approves!)
    if (input.action === "EXECUTE_APPROVED_EARLY_WITHDRAWAL") {
      const provider = getFinancialProvider();
      if (!provider.capabilities.canInitiateWithdrawal) {
        return apiError(
          "PROVIDER_UNAVAILABLE",
          "In Model A tracking mode, emergency funds remain in your own bank account—no internal payout required.",
        );
      }

      const result = await withUserContext(auth.customer.userId, async (tx) => {
        const wRes = await tx.query<{
          id: string;
          request_reference: string;
          emergency_pocket_id: string | null;
          requested_amount_paise: string;
          reason: string;
          status: string;
          is_early_emergency_request: boolean;
        }>(
          `SELECT id, request_reference, emergency_pocket_id, requested_amount_paise::TEXT,
                  reason, status::TEXT, is_early_emergency_request
           FROM withdrawal_requests
           WHERE id = $1 AND user_id = $2
           FOR UPDATE`,
          [input.withdrawalId, auth.customer.userId],
        );
        if (wRes.rows.length === 0) return { notFound: true as const };
        const wr = wRes.rows[0];

        if (!wr.is_early_emergency_request || !wr.emergency_pocket_id) {
          return { invalid: "Not an early emergency withdrawal request." };
        }
        if (wr.status !== "APPROVED") {
          return {
            invalid:
              wr.status === "COMPLETED"
                ? "This withdrawal has already been completed."
                : "Admin approval is required before you can withdraw this locked amount.",
          };
        }

        const amount = BigInt(wr.requested_amount_paise);
        const pRes = await tx.query<{
          id: string;
          pocket_name: string;
          withdrawn_amount_paise: string;
          funded_paise: string;
        }>(
          `SELECT ep.id, ep.pocket_name,
                  COALESCE(ep.withdrawn_amount_paise, 0)::TEXT AS withdrawn_amount_paise,
                  COALESCE((
                    SELECT SUM(lp.amount_paise)
                    FROM ledger_journal_entries lje
                    JOIN ledger_postings lp ON lp.journal_entry_id = lje.id
                    JOIN ledger_accounts la ON la.id = lp.account_id
                    WHERE lje.owner_user_id = ep.user_id
                      AND lje.source_type = 'EMERGENCY_POCKET'
                      AND lje.source_reference = ep.id::TEXT
                      AND lje.status = 'POSTED'
                      AND la.account_code = '2002-EMERGENCY-RESERVE'
                      AND lp.side = 'CREDIT'
                  ), 0)::TEXT AS funded_paise
           FROM emergency_pockets ep
           WHERE ep.id = $1 AND ep.user_id = $2
           FOR UPDATE`,
          [wr.emergency_pocket_id, auth.customer.userId],
        );
        if (pRes.rows.length === 0) return { notFound: true as const };
        const pocket = pRes.rows[0];

        const funded = BigInt(pocket.funded_paise || "0");
        const withdrawn = BigInt(pocket.withdrawn_amount_paise || "0");
        const remaining = funded > withdrawn ? funded - withdrawn : 0n;
        if (amount > remaining) {
          return { invalid: `Insufficient balance remaining in "${pocket.pocket_name}".` };
        }

        const pTx = await provider.requestWithdrawal({
          instructionId: wr.request_reference,
          customerReference: auth.customer.customerCode,
          amountPaise: amount,
          currency: "INR",
          purpose: "WITHDRAWAL",
          idempotencyKey: `EXEC-${wr.request_reference}`,
        });

        const jrn = await postEmergencyReleaseInTx(tx, {
          userId: auth.customer.userId,
          reqRef: wr.request_reference,
          amountPaise: amount,
          description: `Admin-Approved Early Emergency Withdrawal (${getCurrentEnvironmentMode()}) — ${pocket.pocket_name}: ${wr.reason}`,
        });

        await tx.query(
          `UPDATE emergency_pockets
           SET withdrawn_amount_paise = COALESCE(withdrawn_amount_paise, 0) + $2,
               updated_at = now()
           WHERE id = $1`,
          [pocket.id, wr.requested_amount_paise],
        );
        await tx.query(
          `UPDATE withdrawal_requests
           SET status = 'COMPLETED', provider_release_reference = $2, completed_at = now(), updated_at = now()
           WHERE id = $1`,
          [wr.id, pTx.providerReference],
        );

        const updatedBal = await computeAndSnapshotSixBalances(tx, auth.customer.userId, true);
        await appendAuditLog(tx, {
          actorType: "CUSTOMER",
          actorId: auth.customer.userId,
          action: "EMERGENCY_EARLY_WITHDRAWAL_COMPLETED",
          resourceType: "WITHDRAWAL_REQUEST",
          resourceId: wr.id,
          customerId: auth.customer.userId,
          newState: {
            requestReference: wr.request_reference,
            pocketName: pocket.pocket_name,
            amountPaise: wr.requested_amount_paise,
            journalReference: jrn.journalReference,
          },
        });

        return {
          data: {
            withdrawalId: wr.id,
            requestReference: wr.request_reference,
            amountPaise: wr.requested_amount_paise,
            journalReference: jrn.journalReference,
            balances: updatedBal,
          },
        };
      });

      if ("notFound" in result) return apiError("RESOURCE_NOT_FOUND", "Withdrawal request not found.");
      if ("invalid" in result) return apiError("INVALID_STATE_TRANSITION", result.invalid ?? "Cannot complete withdrawal.");
      return apiSuccess(result.data, 200);
    }

    // Legacy pocket CRUD actions retained for backwards compatibility
    if (input.action === "CREATE_POCKET") {
      const maturityDate =
        input.lockPeriodDays > 0 ? addDaysIso(istToday, input.lockPeriodDays) : null;
      const outcome = await withUserContext(auth.customer.userId, async (tx) => {
        const res = await tx.query<Record<string, unknown>>(
          `INSERT INTO emergency_pockets (
             user_id, pocket_name, target_amount_paise, contribution_frequency,
             description, lock_period_days, maturity_date, locked_at
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
           RETURNING id, pocket_name, target_amount_paise::TEXT, contribution_frequency::TEXT, description, lock_period_days, maturity_date::TEXT`,
          [
            auth.customer.userId,
            input.pocketName.trim(),
            input.targetAmountPaise ?? null,
            input.contributionFrequency,
            input.description ?? null,
            input.lockPeriodDays,
            maturityDate,
            input.lockPeriodDays > 0 ? new Date().toISOString() : null,
          ],
        );
        const pocket = res.rows[0];
        const rawFundPaise =
          input.initialFundingPaise ??
          (input.fundReserveOnCreate ? input.targetAmountPaise : undefined) ??
          "0";
        const fundPaise = BigInt(rawFundPaise);
        if (fundPaise > 0n) {
          const funded = await postEmergencyFundingInTx(tx, {
            userId: auth.customer.userId,
            pocketId: String(pocket.id),
            pocketName: String(pocket.pocket_name),
            amountPaise: fundPaise,
            description: `Initial emergency reserve allocated for ${pocket.pocket_name}`,
            idempotencyKey: `EMG-CREATE-${String(pocket.id)}`,
            isInitialFunding: true,
          });
          return {
            ...pocket,
            fundedAmountPaise: fundPaise.toString(),
            journalReference: funded.journalReference,
            availableEmergencyBalancePaise: funded.balances.availableEmergencyBalancePaise,
          };
        }
        return pocket;
      });
      return apiSuccess(outcome, 201);
    }

    if (input.action === "ADD_EMERGENCY_FUNDS") {
      const amount = BigInt(input.amountPaise);
      const outcome = await withUserContext(auth.customer.userId, async (tx) => {
        const pRes = await tx.query<{ id: string; pocket_name: string }>(
          `SELECT id, pocket_name FROM emergency_pockets WHERE id = $1 AND user_id = $2 AND archived_at IS NULL`,
          [input.pocketId, auth.customer.userId],
        );
        if (pRes.rows.length === 0) return null;
        const p = pRes.rows[0];
        const funded = await postEmergencyFundingInTx(tx, {
          userId: auth.customer.userId,
          pocketId: p.id,
          pocketName: p.pocket_name,
          amountPaise: amount,
          description: input.note?.trim() || `Emergency reserve deposit to ${p.pocket_name}`,
          idempotencyKey: `EMG-ADD-${crypto.randomUUID()}`,
        });
        await appendAuditLog(tx, {
          actorType: "CUSTOMER",
          actorId: auth.customer.userId,
          action: "EMERGENCY_FUNDS_ADDED",
          resourceType: "EMERGENCY_POCKET",
          resourceId: p.id,
          customerId: auth.customer.userId,
          newState: {
            pocketName: p.pocket_name,
            amountPaise: amount.toString(),
            journalReference: funded.journalReference,
          },
        });
        return {
          pocketId: p.id,
          pocketName: p.pocket_name,
          addedAmountPaise: amount.toString(),
          journalReference: funded.journalReference,
          availableEmergencyBalancePaise: funded.balances.availableEmergencyBalancePaise,
        };
      });
      if (!outcome) return apiError("RESOURCE_NOT_FOUND", "Emergency pocket not found.");
      return apiSuccess(outcome, 201);
    }

    if (input.action === "EDIT_POCKET") {
      const updated = await withUserContext(auth.customer.userId, async (tx) => {
        const res = await tx.query<Record<string, unknown>>(
          `UPDATE emergency_pockets
           SET pocket_name = COALESCE($3, pocket_name),
               target_amount_paise = CASE WHEN $4::text IS NULL THEN target_amount_paise ELSE $4::bigint END,
               contribution_frequency = COALESCE($5, contribution_frequency),
               description = COALESCE($6, description),
               updated_at = now()
           WHERE id = $1 AND user_id = $2 AND archived_at IS NULL
           RETURNING id, pocket_name, target_amount_paise::TEXT, contribution_frequency::TEXT, description`,
          [
            input.pocketId,
            auth.customer.userId,
            input.pocketName?.trim() ?? null,
            input.targetAmountPaise ?? null,
            input.contributionFrequency ?? null,
            input.description ?? null,
          ],
        );
        return res.rows[0] ?? null;
      });
      if (!updated) return apiError("RESOURCE_NOT_FOUND", "Emergency pocket not found.");
      return apiSuccess(updated);
    }

    await withUserContext(auth.customer.userId, (tx) =>
      tx.query(`UPDATE emergency_pockets SET archived_at = now(), updated_at = now() WHERE id = $1 AND user_id = $2`, [
        input.pocketId,
        auth.customer.userId,
      ]),
    );
    return apiSuccess({ archived: input.pocketId });
  } catch (err) {
    return handleRouteError(err);
  }
}
