import { NextRequest } from "next/server";
import { z } from "zod";
import { apiError, apiSuccess, IsoDateSchema, PaiseStringSchema } from "@/contracts/api";
import { withUserContext } from "@/infrastructure/db/client";
import { getIdempotencyKey, handleRouteError, requireCustomer } from "@/infrastructure/http/routeHelpers";
import { calculateDynamicTarget, resolveCalendarDayStatus } from "@/domain/goals/engine";
import { computeAndSnapshotSixBalances, ensureUserLedgerBooks, postBalancedJournalInTx } from "@/infrastructure/ledger/ledgerService";
import { enqueueOutboxEvent } from "@/infrastructure/outbox/workers";
import { beginIdempotentOperation, completeIdempotentOperation } from "@/infrastructure/security/idempotency";

const CalendarEntrySchema = z.object({
  categoryId: z.string().uuid(),
  entryDate: IsoDateSchema,
  amountPaise: PaiseStringSchema,
  notes: z.string().max(240).optional(),
  correctionOfId: z.string().uuid().optional(),
  confirmedDepositTransactionId: z.string().uuid().optional(),
});

const CalendarUpdateSchema = z.object({
  entryId: z.string().uuid().optional(),
  categoryId: z.string().uuid(),
  entryDate: IsoDateSchema,
  amountPaise: PaiseStringSchema,
  notes: z.string().max(240).optional(),
});

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireCustomer();
  if (!auth.ok) return auth.response;
  const { id } = await params;

  const res = await withUserContext(auth.customer.userId, async (tx) => {
    const gRes = await tx.query<{
      id: string;
      goal_name: string;
      target_amount_paise: string;
      start_date: string;
      end_date: string;
      status: string;
      progress_counts_self_reported: boolean;
    }>(
      `SELECT id, goal_name, target_amount_paise::TEXT, start_date::TEXT, end_date::TEXT, status::TEXT, progress_counts_self_reported
       FROM savings_goals WHERE id = $1 AND user_id = $2`,
      [id, auth.customer.userId],
    );
    if (gRes.rows.length === 0) return null;
    const goal = gRes.rows[0];

    const entries = await tx.query<{
      id: string;
      category_id: string;
      category_name: string;
      entry_date: string;
      amount_paise: string;
      entry_type: string;
      entry_status: string;
      partner_transaction_reference: string | null;
      notes: string | null;
    }>(
      `SELECT sce.id, sce.category_id, gc.category_name, sce.entry_date::TEXT, sce.amount_paise::TEXT,
              sce.entry_type::TEXT, sce.entry_status::TEXT, sce.partner_transaction_reference, sce.notes
       FROM savings_calendar_entries sce
       JOIN goal_categories gc ON gc.id = sce.category_id
       WHERE sce.goal_id = $1
         AND sce.entry_status NOT IN ('CANCELLED', 'REVERSED', 'REFUNDED', 'FAILED')
       ORDER BY sce.entry_date ASC, sce.created_at ASC`,
      [id],
    );

    const startMs = new Date(`${goal.start_date}T00:00:00Z`).getTime();
    const endMs = new Date(`${goal.end_date}T00:00:00Z`).getTime();
    const totalDays = Math.max(1, Math.ceil((endMs - startMs) / 86_400_000) + 1);
    const targetPaise = BigInt(goal.target_amount_paise);
    const initialDaily = targetPaise / BigInt(totalDays);
    const istToday = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());

    const byDate = new Map<
      string,
      {
        selfReported: bigint;
        verified: bigint;
        categories: Array<{
          entryId: string;
          categoryId: string;
          categoryName: string;
          amountPaise: string;
          entryType: string;
          notes: string | null;
        }>;
      }
    >();

    let totalSelfReported = 0n;
    let totalVerified = 0n;
    const savedByCat = new Map<string, bigint>();

    for (const e of entries.rows) {
      const cur = byDate.get(e.entry_date) ?? { selfReported: 0n, verified: 0n, categories: [] };
      const amt = BigInt(e.amount_paise);
      if (e.entry_type === "SELF_REPORTED" && e.entry_status === "RECORDED") {
        cur.selfReported += amt;
        totalSelfReported += amt;
        savedByCat.set(e.category_id, (savedByCat.get(e.category_id) ?? 0n) + amt);
      } else if (e.entry_type === "PARTNER_VERIFIED" && e.entry_status === "VERIFIED") {
        cur.verified += amt;
        totalVerified += amt;
        savedByCat.set(e.category_id, (savedByCat.get(e.category_id) ?? 0n) + amt);
      }
      cur.categories.push({
        entryId: e.id,
        categoryId: e.category_id,
        categoryName: e.category_name,
        amountPaise: e.amount_paise,
        entryType: e.entry_type,
        notes: e.notes,
      });
      byDate.set(e.entry_date, cur);
    }

    const totalEligible = goal.progress_counts_self_reported ? totalSelfReported + totalVerified : totalVerified;
    const remainingDays = Math.max(
      0,
      Math.ceil(
        (new Date(`${goal.end_date}T00:00:00Z`).getTime() - new Date(`${istToday}T00:00:00Z`).getTime()) /
          86_400_000,
      ),
    );
    const dyn = calculateDynamicTarget(targetPaise, totalEligible, remainingDays);

    const days = [];
    for (let d = 0; d < Math.min(totalDays, 366); d++) {
      const dt = new Date(startMs + d * 86_400_000).toISOString().slice(0, 10);
      const rec = byDate.get(dt) ?? { selfReported: 0n, verified: 0n, categories: [] };
      const eligible = goal.progress_counts_self_reported ? rec.selfReported + rec.verified : rec.verified;
      const status = resolveCalendarDayStatus({
        goalCompleted: goal.status === "COMPLETED" || dyn.completed,
        goalPaused: goal.status === "PAUSED",
        isPastOrEndedLocalDay: dt < istToday,
        isFutureLocalDay: dt > istToday,
        recordedEligiblePaise: eligible,
        dailyTargetPaise: dyn.requiredDailyPaise > 0n ? dyn.requiredDailyPaise : initialDaily,
      });
      days.push({
        date: dt,
        selfReportedPaise: rec.selfReported.toString(),
        verifiedPaise: rec.verified.toString(),
        totalPaise: (rec.selfReported + rec.verified).toString(),
        dailyTargetReferencePaise:
          dt >= istToday && dyn.requiredDailyPaise > 0n
            ? dyn.requiredDailyPaise.toString()
            : initialDaily.toString(),
        status,
        entries: rec.categories,
      });
    }

    // Per-purpose (leaf category) allocation vs saved & daily target guide
    const catsRes = await tx.query<{
      id: string;
      parent_category_id: string | null;
      category_name: string;
      allocated_paise: string;
    }>(
      `SELECT gc.id, gc.parent_category_id, gc.category_name,
              COALESCE(SUM(gca.allocated_amount_paise) FILTER (WHERE gca.archived_at IS NULL AND gca.effective_to IS NULL), 0)::TEXT AS allocated_paise
       FROM goal_categories gc
       LEFT JOIN goal_category_allocations gca ON gca.category_id = gc.id
       WHERE gc.goal_id = $1 AND gc.archived_at IS NULL
       GROUP BY gc.id, gc.parent_category_id, gc.category_name
       ORDER BY COALESCE(gc.priority_rank, 999) ASC, gc.created_at ASC`,
      [id],
    );
    const parentIds = new Set(catsRes.rows.map((c) => c.parent_category_id).filter(Boolean));
    const leafCats = catsRes.rows.filter((c) => !parentIds.has(c.id));
    const effectiveDivisor = BigInt(Math.max(1, remainingDays));
    const categoryGuidance = leafCats.map((c) => {
      const alloc = BigInt(c.allocated_paise);
      const saved = savedByCat.get(c.id) ?? 0n;
      const rem = alloc > saved ? alloc - saved : 0n;
      const daily = rem > 0n ? (rem + effectiveDivisor - 1n) / effectiveDivisor : 0n;
      return {
        categoryId: c.id,
        categoryName: c.category_name,
        allocatedPaise: alloc.toString(),
        savedPaise: saved.toString(),
        remainingPaise: rem.toString(),
        suggestedDailyPaise: daily.toString(),
      };
    });

    return {
      goal,
      entries: entries.rows,
      days,
      categoryGuidance,
      summary: {
        targetPaise: targetPaise.toString(),
        totalSelfReportedPaise: totalSelfReported.toString(),
        totalVerifiedPaise: totalVerified.toString(),
        totalSavedPaise: totalEligible.toString(),
        remainingPaise: dyn.remainingPaise.toString(),
        remainingDays: dyn.remainingDays,
        requiredDailyPaise: dyn.requiredDailyPaise.toString(),
        completed: dyn.completed,
        progressPercent:
          targetPaise > 0n ? Math.min(100, Number((totalEligible * 100n) / targetPaise)) : 0,
      },
    };
  });

  if (!res) return apiError("GOAL_NOT_FOUND", "Goal not found.");
  return apiSuccess(res);
}

/**
 * INV-05 / ADR-07: Normal customer writes can ONLY create SELF_REPORTED tracking entries
 * (with optional non-custodial TRACKING_MEMO journal), never PARTNER_VERIFIED money.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireCustomer();
    if (!auth.ok) return auth.response;
    const { id } = await params;
    const body = await req.json();
    const input = CalendarEntrySchema.parse(body);
    const idempotencyKey = getIdempotencyKey(req);

    const outcome = await withUserContext(auth.customer.userId, async (tx) => {
      const idem = await beginIdempotentOperation(tx, {
        actorReference: auth.customer.userId,
        operationName: `CALENDAR_ENTRY_${id}`,
        idempotencyKey,
        requestBody: body,
      });
      if (idem.conflict) return { conflict: true as const };
      if (idem.hit) return { cached: idem.responseBody };

      const gRes = await tx.query<{
        id: string;
        target_amount_paise: string;
        end_date: string;
        status: string;
        progress_counts_self_reported: boolean;
      }>(
        `SELECT id, target_amount_paise::TEXT, end_date::TEXT, status::TEXT, progress_counts_self_reported
         FROM savings_goals WHERE id = $1 AND user_id = $2 FOR UPDATE`,
        [id, auth.customer.userId],
      );
      if (gRes.rows.length === 0) return { notFound: true as const };
      if (gRes.rows[0].status === "COMPLETED") {
        return { alreadyCompleted: true as const };
      }

      const catCheck = await tx.query(`SELECT id FROM goal_categories WHERE id = $1 AND goal_id = $2`, [
        input.categoryId,
        id,
      ]);
      if (catCheck.rows.length === 0) throw new Error("OWNERSHIP_ERROR: Category does not belong to this goal");

      const ins = await tx.query<{ id: string }>(
        `INSERT INTO savings_calendar_entries (
           user_id, goal_id, category_id, entry_date, amount_paise, entry_type, entry_status,
           correction_of, notes, confirmed_deposit_transaction_id
         ) VALUES ($1,$2,$3,$4,$5,'SELF_REPORTED','RECORDED',$6,$7,$8)
         RETURNING id`,
        [
          auth.customer.userId,
          id,
          input.categoryId,
          input.entryDate,
          input.amountPaise,
          input.correctionOfId ?? null,
          input.notes ?? null,
          input.confirmedDepositTransactionId ?? null,
        ],
      );
      const entryId = ins.rows[0].id;

      if (BigInt(input.amountPaise) > 0n) {
        const books = await ensureUserLedgerBooks(tx, auth.customer.userId);
        const memo = await postBalancedJournalInTx(tx, {
          ledgerBookId: books.books.TRACKING_MEMO,
          bookType: "TRACKING_MEMO",
          ownerUserId: auth.customer.userId,
          journalType: "SELF_REPORTED_MEMO",
          sourceType: "CALENDAR_ENTRY",
          sourceReference: entryId,
          idempotencyKey: `MEMO-${entryId}`,
          description: `Self-reported calendar entry (${input.entryDate}) — non-custodial tracking`,
          initiatedBy: auth.customer.userId,
          postings: [
            { accountId: books.accounts.memoAssetId, accountCode: "9001-MEMO-TRACKING-DR", side: "DEBIT", amountPaise: BigInt(input.amountPaise) },
            { accountId: books.accounts.memoEquityId, accountCode: "9002-MEMO-TRACKING-CR", side: "CREDIT", amountPaise: BigInt(input.amountPaise) },
          ],
        });
        await tx.query(`UPDATE savings_calendar_entries SET journal_entry_id = $2 WHERE id = $1`, [
          entryId,
          memo.journalId,
        ]);
      }

      const sums = await tx.query<{ reported: string; verified: string }>(
        `SELECT
           COALESCE(SUM(amount_paise) FILTER (WHERE entry_type = 'SELF_REPORTED' AND entry_status = 'RECORDED'), 0)::TEXT AS reported,
           COALESCE(SUM(amount_paise) FILTER (WHERE entry_type = 'PARTNER_VERIFIED' AND entry_status = 'VERIFIED'), 0)::TEXT AS verified
         FROM savings_calendar_entries WHERE goal_id = $1`,
        [id],
      );
      const reported = BigInt(sums.rows[0]?.reported ?? "0");
      const verified = BigInt(sums.rows[0]?.verified ?? "0");
      const goal = gRes.rows[0];
      const eligible = goal.progress_counts_self_reported ? reported + verified : verified;
      const target = BigInt(goal.target_amount_paise);

      const istToday = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
      const remainingDays = Math.max(
        0,
        Math.ceil(
          (new Date(`${goal.end_date}T00:00:00Z`).getTime() - new Date(`${istToday}T00:00:00Z`).getTime()) /
            86_400_000,
        ),
      );
      const dyn = calculateDynamicTarget(target, eligible, remainingDays);

      let updatedStatus = goal.status;
      if (dyn.completed) {
        await tx.query(
          `UPDATE savings_goals
           SET status = 'COMPLETED', completed_at = COALESCE(completed_at, now()), updated_at = now()
           WHERE id = $1 AND status IN ('DRAFT', 'ACTIVE', 'EXTENDED', 'PAUSED')`,
          [id],
        );
        updatedStatus = "COMPLETED";
      }

      await computeAndSnapshotSixBalances(tx, auth.customer.userId, true);
      await enqueueOutboxEvent(tx, {
        aggregateType: "SAVINGS_GOAL",
        aggregateId: id,
        eventType: "SELF_REPORTED_CALENDAR_RECORDED",
        payload: { entryId, amountPaise: input.amountPaise, requiredDailyPaise: dyn.requiredDailyPaise.toString() },
        idempotencyReference: `CAL-${entryId}`,
      });

      const payload = {
        entryId,
        entryType: "SELF_REPORTED",
        totalSavedPaise: eligible.toString(),
        remainingPaise: dyn.remainingPaise.toString(),
        requiredDailyPaise: dyn.requiredDailyPaise.toString(),
        completed: dyn.completed,
        status: updatedStatus,
      };
      await completeIdempotentOperation(tx, {
        actorReference: auth.customer.userId,
        operationName: `CALENDAR_ENTRY_${id}`,
        idempotencyKey,
        responseStatus: 201,
        responseBody: payload,
      });

      return { payload };
    });

    if ("conflict" in outcome) return apiError("IDEMPOTENCY_CONFLICT", "Idempotency key conflict.");
    if ("notFound" in outcome) return apiError("GOAL_NOT_FOUND", "Goal not found.");
    if ("alreadyCompleted" in outcome) {
      return apiError(
        "INVALID_STATE_TRANSITION",
        "This goal is already completed and expired. Download its PDF statement instead.",
      );
    }
    if ("cached" in outcome) return apiSuccess(outcome.cached, 200);
    return apiSuccess(outcome.payload, 201);
  } catch (err) {
    return handleRouteError(err);
  }
}

/**
 * Update/correct a date's SELF_REPORTED savings amount safely while reversing any prior tracking memo journal
 * and automatically recalculating overall goal progress & remaining daily targets.
 */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireCustomer();
    if (!auth.ok) return auth.response;
    const { id } = await params;
    const input = CalendarUpdateSchema.parse(await req.json());

    const outcome = await withUserContext(auth.customer.userId, async (tx) => {
      const gRes = await tx.query<{
        id: string;
        target_amount_paise: string;
        end_date: string;
        status: string;
        progress_counts_self_reported: boolean;
      }>(
        `SELECT id, target_amount_paise::TEXT, end_date::TEXT, status::TEXT, progress_counts_self_reported
         FROM savings_goals WHERE id = $1 AND user_id = $2 FOR UPDATE`,
        [id, auth.customer.userId],
      );
      if (gRes.rows.length === 0) return { notFound: true as const };
      if (gRes.rows[0].status === "COMPLETED") {
        return { alreadyCompleted: true as const };
      }

      const catCheck = await tx.query(`SELECT id FROM goal_categories WHERE id = $1 AND goal_id = $2`, [
        input.categoryId,
        id,
      ]);
      if (catCheck.rows.length === 0) throw new Error("OWNERSHIP_ERROR: Category does not belong to this goal");

      // Locate prior active SELF_REPORTED entry to replace (either exact entryId or date+category)
      const priorRes = input.entryId
        ? await tx.query<{ id: string; journal_entry_id: string | null; amount_paise: string }>(
            `SELECT id, journal_entry_id, amount_paise::TEXT
             FROM savings_calendar_entries
             WHERE id = $1 AND goal_id = $2 AND entry_type = 'SELF_REPORTED' AND entry_status = 'RECORDED'`,
            [input.entryId, id],
          )
        : await tx.query<{ id: string; journal_entry_id: string | null; amount_paise: string }>(
            `SELECT id, journal_entry_id, amount_paise::TEXT
             FROM savings_calendar_entries
             WHERE goal_id = $1 AND entry_date = $2 AND category_id = $3
               AND entry_type = 'SELF_REPORTED' AND entry_status = 'RECORDED'`,
            [id, input.entryDate, input.categoryId],
          );

      const books = await ensureUserLedgerBooks(tx, auth.customer.userId);
      let correctionOfId: string | null = null;

      for (const prior of priorRes.rows) {
        correctionOfId = prior.id;
        await tx.query(
          `UPDATE savings_calendar_entries
           SET entry_status = 'CANCELLED', updated_at = now()
           WHERE id = $1`,
          [prior.id],
        );
        if (prior.journal_entry_id && BigInt(prior.amount_paise) > 0n) {
          await tx.query(`UPDATE ledger_journal_entries SET status = 'REVERSED' WHERE id = $1 AND status = 'POSTED'`, [
            prior.journal_entry_id,
          ]);
          await postBalancedJournalInTx(tx, {
            ledgerBookId: books.books.TRACKING_MEMO,
            bookType: "TRACKING_MEMO",
            ownerUserId: auth.customer.userId,
            journalType: "SELF_REPORTED_MEMO_REVERSAL",
            sourceType: "CALENDAR_ENTRY_CORRECTION",
            sourceReference: prior.id,
            idempotencyKey: `MEMO-REV-${prior.id}-${Date.now()}`,
            description: `Reversed self-reported calendar entry (${input.entryDate}) on user update`,
            reversesJournalId: prior.journal_entry_id,
            initiatedBy: auth.customer.userId,
            postings: [
              {
                accountId: books.accounts.memoEquityId,
                accountCode: "9002-MEMO-TRACKING-CR",
                side: "DEBIT",
                amountPaise: BigInt(prior.amount_paise),
              },
              {
                accountId: books.accounts.memoAssetId,
                accountCode: "9001-MEMO-TRACKING-DR",
                side: "CREDIT",
                amountPaise: BigInt(prior.amount_paise),
              },
            ],
          });
        }
      }

      let newEntryId: string | null = null;
      if (BigInt(input.amountPaise) > 0n) {
        const ins = await tx.query<{ id: string }>(
          `INSERT INTO savings_calendar_entries (
             user_id, goal_id, category_id, entry_date, amount_paise, entry_type, entry_status, correction_of, notes
           ) VALUES ($1,$2,$3,$4,$5,'SELF_REPORTED','RECORDED',$6,$7)
           RETURNING id`,
          [
            auth.customer.userId,
            id,
            input.categoryId,
            input.entryDate,
            input.amountPaise,
            correctionOfId,
            input.notes ?? null,
          ],
        );
        newEntryId = ins.rows[0].id;

        const memo = await postBalancedJournalInTx(tx, {
          ledgerBookId: books.books.TRACKING_MEMO,
          bookType: "TRACKING_MEMO",
          ownerUserId: auth.customer.userId,
          journalType: "SELF_REPORTED_MEMO",
          sourceType: "CALENDAR_ENTRY",
          sourceReference: newEntryId,
          idempotencyKey: `MEMO-${newEntryId}`,
          description: `Updated self-reported calendar entry (${input.entryDate}) — non-custodial tracking`,
          initiatedBy: auth.customer.userId,
          postings: [
            {
              accountId: books.accounts.memoAssetId,
              accountCode: "9001-MEMO-TRACKING-DR",
              side: "DEBIT",
              amountPaise: BigInt(input.amountPaise),
            },
            {
              accountId: books.accounts.memoEquityId,
              accountCode: "9002-MEMO-TRACKING-CR",
              side: "CREDIT",
              amountPaise: BigInt(input.amountPaise),
            },
          ],
        });
        await tx.query(`UPDATE savings_calendar_entries SET journal_entry_id = $2 WHERE id = $1`, [
          newEntryId,
          memo.journalId,
        ]);
      }

      const sums = await tx.query<{ reported: string; verified: string }>(
        `SELECT
           COALESCE(SUM(amount_paise) FILTER (WHERE entry_type = 'SELF_REPORTED' AND entry_status = 'RECORDED'), 0)::TEXT AS reported,
           COALESCE(SUM(amount_paise) FILTER (WHERE entry_type = 'PARTNER_VERIFIED' AND entry_status = 'VERIFIED'), 0)::TEXT AS verified
         FROM savings_calendar_entries WHERE goal_id = $1`,
        [id],
      );
      const reported = BigInt(sums.rows[0]?.reported ?? "0");
      const verified = BigInt(sums.rows[0]?.verified ?? "0");
      const goal = gRes.rows[0];
      const eligible = goal.progress_counts_self_reported ? reported + verified : verified;
      const target = BigInt(goal.target_amount_paise);

      const istToday = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
      const remainingDays = Math.max(
        0,
        Math.ceil(
          (new Date(`${goal.end_date}T00:00:00Z`).getTime() - new Date(`${istToday}T00:00:00Z`).getTime()) /
            86_400_000,
        ),
      );
      const dyn = calculateDynamicTarget(target, eligible, remainingDays);

      if (dyn.completed) {
        await tx.query(
          `UPDATE savings_goals
           SET status = 'COMPLETED', completed_at = COALESCE(completed_at, now()), updated_at = now()
           WHERE id = $1 AND status IN ('DRAFT','ACTIVE','EXTENDED','PAUSED')`,
          [id],
        );
      } else {
        await tx.query(
          `UPDATE savings_goals SET status = 'ACTIVE', completed_at = NULL, updated_at = now() WHERE id = $1 AND status = 'COMPLETED'`,
          [id],
        );
      }

      await computeAndSnapshotSixBalances(tx, auth.customer.userId, true);

      return {
        payload: {
          entryId: newEntryId,
          updatedDate: input.entryDate,
          totalSavedPaise: eligible.toString(),
          remainingPaise: dyn.remainingPaise.toString(),
          requiredDailyPaise: dyn.requiredDailyPaise.toString(),
          completed: dyn.completed,
        },
      };
    });

    if ("notFound" in outcome) return apiError("GOAL_NOT_FOUND", "Goal not found.");
    return apiSuccess(outcome.payload);
  } catch (err) {
    return handleRouteError(err);
  }
}
