import { NextRequest } from "next/server";
import { z } from "zod";
import { apiSuccess, IsoDateSchema, PaiseStringSchema } from "@/contracts/api";
import { withUserContext } from "@/infrastructure/db/client";
import { handleRouteError, requireCustomer } from "@/infrastructure/http/routeHelpers";
import { prioritizeGoalsForToday } from "@/domain/goals/prioritizer";
import { getIstTodayIso } from "@/domain/transactions/engine";
import {
  computeAndPersistDailySuggestion,
  loadBillsAsCommitments,
  serializeJsonSafe,
} from "@/infrastructure/finance/unifiedCashflowService";

const OverrideSchema = z.object({
  goalId: z.string().uuid(),
  priorityRank: z.number().int().min(1).max(100).optional(),
  dueDate: IsoDateSchema.optional(),
  lockedDailyPaise: PaiseStringSchema.nullable().optional(),
  isPaused: z.boolean().optional(),
  linkedBillId: z.string().uuid().nullable().optional(),
  surplusShareBps: z.number().int().min(0).max(10000).nullable().optional(),
  previewOnly: z.boolean().default(false),
});

async function loadPrioritization(
  tx: Parameters<Parameters<typeof withUserContext>[1]>[0],
  userId: string,
  previewOverride?: z.infer<typeof OverrideSchema>,
) {
  const istToday = getIstTodayIso();
  const sug = await computeAndPersistDailySuggestion(tx, userId, { persist: false });
  const bills = await loadBillsAsCommitments(tx, userId);
  const billPaidMap = new Map(bills.map((b) => [b.id, b.paidAmountPaise]));

  const goalsRes = await tx.query<{
    id: string;
    goal_name: string;
    target_amount_paise: string;
    end_date: string;
    priority_rank: number | null;
    status: string;
    saved_paise: string;
    locked_daily_paise: string | null;
    is_paused: boolean | null;
    linked_bill_id: string | null;
    surplus_share_bps: number | null;
  }>(
    `SELECT sg.id, sg.goal_name, sg.target_amount_paise::TEXT, sg.end_date::TEXT,
            sg.priority_rank, sg.status::TEXT,
            COALESCE((
              SELECT SUM(amount_paise) FROM savings_calendar_entries sce
              WHERE sce.goal_id = sg.id
                AND ((sce.entry_type='SELF_REPORTED' AND sce.entry_status='RECORDED')
                  OR (sce.entry_type='PARTNER_VERIFIED' AND sce.entry_status='VERIFIED'))
            ), 0)::TEXT AS saved_paise,
            gpo.locked_daily_paise::TEXT, gpo.is_paused, gpo.linked_bill_id, gpo.surplus_share_bps
     FROM savings_goals sg
     LEFT JOIN goal_prioritization_overrides gpo ON gpo.goal_id = sg.id
     WHERE sg.user_id = $1 AND sg.archived_at IS NULL AND sg.status IN ('ACTIVE','DRAFT','EXTENDED','PAUSED')
     ORDER BY COALESCE(sg.priority_rank, 999) ASC, sg.end_date ASC`,
    [userId],
  );

  const items = goalsRes.rows.map((g) => {
    const isTarget = previewOverride?.goalId === g.id;
    const linkedBillId =
      isTarget && previewOverride?.linkedBillId !== undefined
        ? previewOverride.linkedBillId
        : g.linked_bill_id;
    return {
      id: g.id,
      name: g.goal_name,
      priorityRank:
        isTarget && previewOverride?.priorityRank !== undefined
          ? previewOverride.priorityRank
          : (g.priority_rank ?? 50),
      dueDate:
        isTarget && previewOverride?.dueDate !== undefined ? previewOverride.dueDate : g.end_date,
      targetPaise: BigInt(g.target_amount_paise),
      currentSavedPaise: BigInt(g.saved_paise),
      lockedDailyPaise:
        isTarget && previewOverride?.lockedDailyPaise !== undefined
          ? previewOverride.lockedDailyPaise === null
            ? null
            : BigInt(previewOverride.lockedDailyPaise)
          : g.locked_daily_paise
            ? BigInt(g.locked_daily_paise)
            : null,
      isPaused:
        isTarget && previewOverride?.isPaused !== undefined
          ? previewOverride.isPaused
          : Boolean(g.is_paused) || g.status === "PAUSED",
      linkedBillId,
      linkedBillAlreadyReservedPaise: linkedBillId ? (billPaidMap.get(linkedBillId) ?? 0n) : 0n,
      surplusShareBps:
        isTarget && previewOverride?.surplusShareBps !== undefined
          ? previewOverride.surplusShareBps
          : g.surplus_share_bps,
    };
  });

  const plan = prioritizeGoalsForToday({
    todayIso: istToday,
    availableTodayPaise: sug.suggestedDailyPaise,
    goals: items,
  });

  return { plan, availableBills: bills };
}

export async function GET() {
  const auth = await requireCustomer();
  if (!auth.ok) return auth.response;

  const data = await withUserContext(auth.customer.userId, async (tx) => {
    const out = await loadPrioritization(tx, auth.customer.userId);
    return serializeJsonSafe(out);
  });

  return apiSuccess(data);
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireCustomer();
    if (!auth.ok) return auth.response;
    const input = OverrideSchema.parse(await req.json());

    const data = await withUserContext(auth.customer.userId, async (tx) => {
      if (input.previewOnly) {
        const preview = await loadPrioritization(tx, auth.customer.userId, input);
        return serializeJsonSafe({ previewOnly: true, ...preview });
      }

      if (input.priorityRank !== undefined || input.dueDate !== undefined) {
        await tx.query(
          `UPDATE savings_goals
           SET priority_rank = COALESCE($3, priority_rank),
               end_date = COALESCE($4, end_date),
               updated_at = now()
           WHERE id = $1 AND user_id = $2`,
          [input.goalId, auth.customer.userId, input.priorityRank ?? null, input.dueDate ?? null],
        );
      }

      await tx.query(
        `INSERT INTO goal_prioritization_overrides (
           goal_id, user_id, locked_daily_paise, is_paused, linked_bill_id, surplus_share_bps, updated_at
         ) VALUES ($1,$2,$3,COALESCE($4,false),$5,$6,now())
         ON CONFLICT (goal_id) DO UPDATE SET
           locked_daily_paise = CASE WHEN $7::boolean THEN $3 ELSE goal_prioritization_overrides.locked_daily_paise END,
           is_paused = COALESCE($4, goal_prioritization_overrides.is_paused),
           linked_bill_id = CASE WHEN $8::boolean THEN $5 ELSE goal_prioritization_overrides.linked_bill_id END,
           surplus_share_bps = CASE WHEN $9::boolean THEN $6 ELSE goal_prioritization_overrides.surplus_share_bps END,
           updated_at = now()`,
        [
          input.goalId,
          auth.customer.userId,
          input.lockedDailyPaise ?? null,
          input.isPaused ?? null,
          input.linkedBillId ?? null,
          input.surplusShareBps ?? null,
          input.lockedDailyPaise !== undefined,
          input.linkedBillId !== undefined,
          input.surplusShareBps !== undefined,
        ],
      );

      const out = await loadPrioritization(tx, auth.customer.userId);
      return serializeJsonSafe({ previewOnly: false, ...out });
    });

    return apiSuccess(data);
  } catch (err) {
    return handleRouteError(err);
  }
}
