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
       ORDER BY sce.entry_date ASC, sce.created_at ASC`,
      [id],
    );

    const startMs = new Date(`${goal.start_date}T00:00:00Z`).getTime();
    const endMs = new Date(`${goal.end_date}T00:00:00Z`).getTime();
    const totalDays = Math.max(1, Math.ceil((endMs - startMs) / 86_400_000) + 1);
    const targetPaise = BigInt(goal.target_amount_paise);
    const initialDaily = targetPaise / BigInt(totalDays);
    const istToday = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());

    const byDate = new Map<string, { selfReported: bigint; verified: bigint }>();
    for (const e of entries.rows) {
      const cur = byDate.get(e.entry_date) ?? { selfReported: 0n, verified: 0n };
      if (e.entry_type === "SELF_REPORTED" && e.entry_status === "RECORDED") {
        cur.selfReported += BigInt(e.amount_paise);
      } else if (e.entry_type === "PARTNER_VERIFIED" && e.entry_status === "VERIFIED") {
        cur.verified += BigInt(e.amount_paise);
      }
      byDate.set(e.entry_date, cur);
    }

    const days = [];
    for (let d = 0; d < Math.min(totalDays, 90); d++) {
      const dt = new Date(startMs + d * 86_400_000).toISOString().slice(0, 10);
      const rec = byDate.get(dt) ?? { selfReported: 0n, verified: 0n };
      const eligible = goal.progress_counts_self_reported ? rec.selfReported + rec.verified : rec.verified;
      const status = resolveCalendarDayStatus({
        goalCompleted: goal.status === "COMPLETED",
        goalPaused: goal.status === "PAUSED",
        isPastOrEndedLocalDay: dt < istToday,
        isFutureLocalDay: dt > istToday,
        recordedEligiblePaise: eligible,
        dailyTargetPaise: initialDaily,
      });
      days.push({
        date: dt,
        selfReportedPaise: rec.selfReported.toString(),
        verifiedPaise: rec.verified.toString(),
        dailyTargetReferencePaise: initialDaily.toString(),
        status,
      });
    }

    return { goal, entries: entries.rows, days };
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
        progress_counts_self_reported: boolean;
      }>(
        `SELECT id, target_amount_paise::TEXT, end_date::TEXT, progress_counts_self_reported
         FROM savings_goals WHERE id = $1 AND user_id = $2 FOR UPDATE`,
        [id, auth.customer.userId],
      );
      if (gRes.rows.length === 0) return { notFound: true as const };

      const catCheck = await tx.query(`SELECT id FROM goal_categories WHERE id = $1 AND goal_id = $2`, [
        input.categoryId,
        id,
      ]);
      if (catCheck.rows.length === 0) throw new Error("OWNERSHIP_ERROR: Category does not belong to this goal");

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
          input.correctionOfId ?? null,
          input.notes ?? null,
        ],
      );
      const entryId = ins.rows[0].id;

      // Record non-custodial memorandum journal (never creates cash asset or verified deposit!)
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

      // Recalculate dynamic daily target & snapshot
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
        await tx.query(`UPDATE savings_goals SET status = 'COMPLETED', completed_at = now() WHERE id = $1 AND status = 'ACTIVE'`, [
          id,
        ]);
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
        remainingPaise: dyn.remainingPaise.toString(),
        requiredDailyPaise: dyn.requiredDailyPaise.toString(),
        completed: dyn.completed,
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
    if ("cached" in outcome) return apiSuccess(outcome.cached, 200);
    return apiSuccess(outcome.payload, 201);
  } catch (err) {
    return handleRouteError(err);
  }
}
