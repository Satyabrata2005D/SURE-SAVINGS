import { NextRequest } from "next/server";
import { z } from "zod";
import { apiError, apiSuccess, IsoDateSchema, PaiseStringSchema } from "@/contracts/api";
import { withUserContext } from "@/infrastructure/db/client";
import { loadNormalizedCustomerCashflow } from "@/infrastructure/db/cashflowQueries";
import { handleRouteError, requireCustomer } from "@/infrastructure/http/routeHelpers";
import { buildAllocationTree, validateGoalAllocation } from "@/domain/allocations/validator";
import {
  buildExactDailySchedule,
  calculateDynamicTarget,
  evaluateGoalTermOnFinalDate,
  evaluateStreakAndGraceDays,
  resolveCalendarDayStatus,
} from "@/domain/goals/engine";
import {
  computeCatchUpPlan,
  computeRecoveryOptions,
  evaluateAffordability,
  priorityFill,
  projectSinkingFundTarget,
} from "@/domain/affordability/engine";
import { appendAuditLog } from "@/infrastructure/security/audit";

const LifecycleActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("ACTIVATE") }),
  z.object({ action: z.literal("PAUSE"), reason: z.string().max(240).optional() }),
  z.object({ action: z.literal("RESUME") }),
  z.object({ action: z.literal("EXTEND"), newEndDate: IsoDateSchema }),
  z.object({ action: z.literal("UPDATE_TARGET"), targetAmountPaise: PaiseStringSchema, reason: z.string().max(240).optional() }),
  z.object({ action: z.literal("ARCHIVE"), reason: z.string().max(240).optional() }),
  z.object({ action: z.literal("PRIORITY_FILL"), availablePaise: PaiseStringSchema }),
  z.object({ action: z.literal("RECOVERY_APPLY"), mode: z.enum(["KEEP_DEADLINE_INCREASE_TARGET", "EXTEND_DEADLINE"]), proposedEndDate: IsoDateSchema.optional() }),
]);

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireCustomer();
  if (!auth.ok) return auth.response;
  const { id } = await params;

  const data = await withUserContext(auth.customer.userId, async (tx) => {
    const gRes = await tx.query<Record<string, unknown>>(
      `SELECT id, goal_name, description, target_amount_paise::TEXT, start_date::TEXT, end_date::TEXT,
              timezone_name, status::TEXT, priority_rank, allow_unallocated_activation,
              progress_counts_self_reported, version, pause_started_at::TEXT, completed_at::TEXT
       FROM savings_goals
       WHERE id = $1 AND user_id = $2 AND archived_at IS NULL`,
      [id, auth.customer.userId],
    );
    if (gRes.rows.length === 0) return null;
    const goal = gRes.rows[0];

    const cats = await tx.query<{
      id: string;
      goal_id: string;
      parent_category_id: string | null;
      category_name: string;
      description: string | null;
      priority_rank: number | null;
      priority_tier: string | null;
      is_bill_linked: boolean;
      bill_due_date: string | null;
      archived_at: string | null;
    }>(
      `SELECT id, goal_id, parent_category_id, category_name, description, priority_rank,
              priority_tier, is_bill_linked, bill_due_date::TEXT, archived_at::TEXT
       FROM goal_categories
       WHERE goal_id = $1 AND archived_at IS NULL
       ORDER BY COALESCE(priority_rank, 999) ASC, created_at ASC`,
      [id],
    );

    const allocs = await tx.query<{
      category_id: string;
      allocated_amount_paise: string;
      participant_id: string | null;
      version: number;
    }>(
      `SELECT category_id, allocated_amount_paise::TEXT, participant_id, version
       FROM goal_category_allocations
       WHERE goal_id = $1 AND archived_at IS NULL AND effective_to IS NULL`,
      [id],
    );

    const participants = await tx.query<Record<string, unknown>>(
      `SELECT id, display_name, relationship_label FROM goal_participants WHERE goal_id = $1 AND archived_at IS NULL`,
      [id],
    );

    const cal = await tx.query<Record<string, unknown>>(
      `SELECT sce.id, sce.category_id, gc.category_name, sce.entry_date::TEXT, sce.amount_paise::TEXT,
              sce.entry_type::TEXT, sce.entry_status::TEXT, sce.partner_transaction_reference,
              sce.provider_name, sce.notes, sce.created_at::TEXT
       FROM savings_calendar_entries sce
       JOIN goal_categories gc ON gc.id = sce.category_id
       WHERE sce.goal_id = $1
       ORDER BY sce.entry_date DESC, sce.created_at DESC`,
      [id],
    );

    const allocMap = new Map<string, bigint>();
    for (const a of allocs.rows) {
      allocMap.set(a.category_id, (allocMap.get(a.category_id) ?? 0n) + BigInt(a.allocated_amount_paise));
    }

    const built = buildAllocationTree(
      id,
      cats.rows.map((c) => ({
        id: c.id,
        goalId: c.goal_id,
        parentCategoryId: c.parent_category_id,
        categoryName: c.category_name,
        archivedAt: c.archived_at,
      })),
      allocMap,
    );
    const targetPaise = BigInt(String(goal.target_amount_paise));
    const validation = built.ok
      ? validateGoalAllocation(targetPaise, built.roots, Boolean(goal.allow_unallocated_activation))
      : null;

    const reportedPaise = cal.rows
      .filter((e) => e.entry_type === "SELF_REPORTED" && e.entry_status === "RECORDED")
      .reduce((acc, e) => acc + BigInt(String(e.amount_paise)), 0n);
    const verifiedPaise = cal.rows
      .filter((e) => e.entry_type === "PARTNER_VERIFIED" && e.entry_status === "VERIFIED")
      .reduce((acc, e) => acc + BigInt(String(e.amount_paise)), 0n);
    const eligible = goal.progress_counts_self_reported ? reportedPaise + verifiedPaise : verifiedPaise;

    const istToday = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
    const remainingDays = Math.max(
      0,
      Math.ceil(
        (new Date(`${String(goal.end_date)}T00:00:00Z`).getTime() -
          new Date(`${istToday}T00:00:00Z`).getTime()) /
        86_400_000,
      ),
    );
    const dyn = calculateDynamicTarget(targetPaise, eligible, remainingDays);

    const cf = await loadNormalizedCustomerCashflow(tx, auth.customer.userId);
    const aff = evaluateAffordability({
      goalTargetPaise: targetPaise,
      eligibleSavingsPaise: eligible,
      remainingDays,
      incomePeriodPaise: cf.periodIncomePaise,
      essentialExpensesPaise: cf.normalizedExpensesPaise,
      committedObligationsPaise: cf.committedObligationsPaise,
      protectedCashFloorPaise: cf.protectedCashFloorPaise,
      periodDays: cf.periodDays,
      savingRateBasisPoints: cf.effectiveSavingRateBps,
      allowDynamicPolicyRate: true,
    });
    const catchUp = computeCatchUpPlan(dyn.remainingPaise, remainingDays, aff.affordableDailyPaise);
    const exactSchedulePreview = buildExactDailySchedule(dyn.remainingPaise, Math.min(remainingDays, 30))
      .slice(0, 7)
      .map((p) => p.toString());
    const sinkingFund =
      remainingDays >= 180
        ? projectSinkingFundTarget({ nominalTargetPaise: targetPaise, days: remainingDays })
        : null;

    const dailyTotals = new Map<string, bigint>();
    for (const row of cal.rows) {
      const dt = String(row.entry_date);
      dailyTotals.set(dt, (dailyTotals.get(dt) ?? 0n) + BigInt(String(row.amount_paise)));
    }
    const dayStatuses = Array.from(dailyTotals.entries()).map(([date, total]) => ({
      date,
      status: resolveCalendarDayStatus({
        goalCompleted: dyn.completed,
        goalPaused: String(goal.status) === "PAUSED",
        isPastOrEndedLocalDay: date < cf.istToday,
        isFutureLocalDay: date > cf.istToday,
        recordedEligiblePaise: total,
        dailyTargetPaise: dyn.requiredDailyPaise,
      }),
    }));
    const streak = evaluateStreakAndGraceDays(dayStatuses, 2);

    const termEval = evaluateGoalTermOnFinalDate({
      targetPaise,
      eligibleProgressPaise: eligible,
      verifiedDepositedPaise: verifiedPaise,
      daysRemaining: remainingDays,
    });
    const recoveryOptions = computeRecoveryOptions(dyn.remainingPaise, remainingDays, aff.affordableDailyPaise);

    return {
      goal,
      categories: cats.rows.map((c) => ({
        ...c,
        allocatedAmountPaise: (allocMap.get(c.id) ?? 0n).toString(),
      })),
      participants: participants.rows,
      calendarEntries: cal.rows,
      allocationValidation: validation
        ? {
          status: validation.status,
          targetPaise: validation.targetPaise.toString(),
          allocatedPaise: validation.allocatedPaise.toString(),
          remainingPaise: validation.remainingPaise.toString(),
          canActivate: validation.canActivate,
          message: validation.message,
        }
        : null,
      metrics: {
        selfReportedPaise: reportedPaise.toString(),
        verifiedPaise: verifiedPaise.toString(),
        eligibleProgressPaise: eligible.toString(),
        remainingPaise: dyn.remainingPaise.toString(),
        remainingDays: dyn.remainingDays,
        requiredDailyPaise: dyn.requiredDailyPaise.toString(),
        requiredDailyPaiseOrNull: dyn.requiredDailyPaiseOrNull?.toString() ?? null,
        overdueShortfallPaise: dyn.overdueShortfallPaise.toString(),
        statusSummary: dyn.statusSummary,
        affordableDailyPaise: aff.affordableDailyPaise.toString(),
        recommendedDailyPaise: aff.recommendedDailyPaise.toString(),
        dailyGapPaise: aff.dailyGapPaise.toString(),
        appliedSavingRateBps: aff.appliedSavingRateBps.toString(),
        feasibility: aff.feasibility,
      },
      catchUpPlan: {
        rawRequiredDailyPaise: catchUp.rawRequiredDailyPaise.toString(),
        cappedCatchUpDailyPaise: catchUp.cappedCatchUpDailyPaise.toString(),
        isSpikeCapped: catchUp.isSpikeCapped,
        capMultiplierBps: catchUp.capMultiplierBps.toString(),
        minExtensionDays: catchUp.minExtensionDays,
      },
      exactSchedulePreviewPaise: exactSchedulePreview,
      sinkingFundProjection: sinkingFund
        ? {
            ...sinkingFund,
            nominalTargetPaise: sinkingFund.nominalTargetPaise.toString(),
            inflationAdjustedTargetPaise: sinkingFund.inflationAdjustedTargetPaise.toString(),
            estimatedDailyContributionPaise: sinkingFund.estimatedDailyContributionPaise.toString(),
            estimatedMonthlyContributionPaise: sinkingFund.estimatedMonthlyContributionPaise.toString(),
            estimatedYieldEarnedPaise: sinkingFund.estimatedYieldEarnedPaise.toString(),
          }
        : null,
      streak,
      termEvaluation: {
        outcome: termEval.outcome,
        remainingShortfallPaise: termEval.remainingShortfallPaise.toString(),
        eligibleForReleasePaise: termEval.eligibleForReleasePaise.toString(),
        requiresCustomerChoice: termEval.requiresCustomerChoice,
      },
      recoveryOptions: recoveryOptions.map((r) => ({
        ...r,
        proposedDailyPaise: r.proposedDailyPaise.toString(),
        affordableDailyPaise: r.affordableDailyPaise.toString(),
        remainingDailyGapPaise: r.remainingDailyGapPaise.toString(),
      })),
    };
  });

  if (!data) return apiError("GOAL_NOT_FOUND", "Savings goal not found.");
  return apiSuccess(data);
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireCustomer();
    if (!auth.ok) return auth.response;
    const { id } = await params;
    const input = LifecycleActionSchema.parse(await req.json());

    const outcome = await withUserContext(auth.customer.userId, async (tx) => {
      const gRes = await tx.query<{
        id: string;
        target_amount_paise: string;
        end_date: string;
        status: string;
        allow_unallocated_activation: boolean;
      }>(
        `SELECT id, target_amount_paise::TEXT, end_date::TEXT, status::TEXT, allow_unallocated_activation
         FROM savings_goals WHERE id = $1 AND user_id = $2 AND archived_at IS NULL FOR UPDATE`,
        [id, auth.customer.userId],
      );
      if (gRes.rows.length === 0) return { notFound: true as const };
      const goal = gRes.rows[0];

      if (input.action === "ACTIVATE") {
        const cats = await tx.query<{ id: string; goal_id: string; parent_category_id: string | null; category_name: string; archived_at: string | null }>(
          `SELECT id, goal_id, parent_category_id, category_name, archived_at::TEXT FROM goal_categories WHERE goal_id = $1 AND archived_at IS NULL`,
          [id],
        );
        const allocs = await tx.query<{ category_id: string; allocated_amount_paise: string }>(
          `SELECT category_id, allocated_amount_paise::TEXT FROM goal_category_allocations WHERE goal_id = $1 AND archived_at IS NULL AND effective_to IS NULL`,
          [id],
        );
        const map = new Map<string, bigint>();
        for (const a of allocs.rows) map.set(a.category_id, (map.get(a.category_id) ?? 0n) + BigInt(a.allocated_amount_paise));
        const built = buildAllocationTree(
          id,
          cats.rows.map((c) => ({
            id: c.id,
            goalId: c.goal_id,
            parentCategoryId: c.parent_category_id,
            categoryName: c.category_name,
            archivedAt: c.archived_at,
          })),
          map,
        );
        if (!built.ok) return { errorCode: "HIERARCHY_CYCLE" as const, message: built.message };
        const val = validateGoalAllocation(BigInt(goal.target_amount_paise), built.roots, goal.allow_unallocated_activation);
        if (!val.canActivate) {
          return {
            errorCode: "ALLOCATION_INCOMPLETE" as const,
            message: val.message,
            details: {
              targetPaise: val.targetPaise.toString(),
              allocatedPaise: val.allocatedPaise.toString(),
              remainingPaise: val.remainingPaise.toString(),
            },
          };
        }
        await tx.query(`UPDATE savings_goals SET status = 'ACTIVE', version = version + 1, updated_at = now() WHERE id = $1`, [id]);
        await appendAuditLog(tx, {
          actorType: "CUSTOMER",
          actorId: auth.customer.userId,
          action: "GOAL_ACTIVATED",
          resourceType: "SAVINGS_GOAL",
          resourceId: id,
          customerId: auth.customer.userId,
          previousState: { status: goal.status },
          newState: { status: "ACTIVE" },
        });
        return { data: { id, status: "ACTIVE" } };
      }

      if (input.action === "PAUSE") {
        await tx.query(`UPDATE savings_goals SET status = 'PAUSED', pause_started_at = now(), updated_at = now() WHERE id = $1`, [id]);
        return { data: { id, status: "PAUSED" } };
      }

      if (input.action === "RESUME") {
        await tx.query(`UPDATE savings_goals SET status = 'ACTIVE', pause_started_at = NULL, updated_at = now() WHERE id = $1`, [id]);
        return { data: { id, status: "ACTIVE" } };
      }

      if (input.action === "EXTEND") {
        await tx.query(`UPDATE savings_goals SET end_date = $2, status = 'EXTENDED', version = version + 1, updated_at = now() WHERE id = $1`, [
          id,
          input.newEndDate,
        ]);
        await appendAuditLog(tx, {
          actorType: "CUSTOMER",
          actorId: auth.customer.userId,
          action: "GOAL_EXTENDED",
          resourceType: "SAVINGS_GOAL",
          resourceId: id,
          customerId: auth.customer.userId,
          previousState: { endDate: goal.end_date },
          newState: { endDate: input.newEndDate },
        });
        return { data: { id, status: "EXTENDED", endDate: input.newEndDate } };
      }

      if (input.action === "UPDATE_TARGET") {
        await tx.query(`UPDATE savings_goals SET target_amount_paise = $2, version = version + 1, updated_at = now() WHERE id = $1`, [
          id,
          input.targetAmountPaise,
        ]);
        return { data: { id, targetAmountPaise: input.targetAmountPaise } };
      }

      if (input.action === "ARCHIVE") {
        const activeCm = await tx.query(
          `SELECT id FROM protected_commitments WHERE goal_id = $1 AND commitment_status = 'ACTIVE'`,
          [id],
        );
        if (activeCm.rows.length > 0) {
          return { errorCode: "INVALID_STATE_TRANSITION" as const, message: "Cannot archive a goal with an active protected commitment." };
        }
        await tx.query(`UPDATE savings_goals SET status = 'ARCHIVED', archived_at = now(), updated_at = now() WHERE id = $1`, [id]);
        return { data: { id, status: "ARCHIVED" } };
      }

      if (input.action === "PRIORITY_FILL") {
        const leaves = await tx.query<{ id: string; category_name: string; priority_rank: number | null; allocated_amount_paise: string }>(
          `SELECT gc.id, gc.category_name, gc.priority_rank, COALESCE(gca.allocated_amount_paise, 0)::TEXT AS allocated_amount_paise
           FROM goal_categories gc
           LEFT JOIN goal_category_allocations gca ON gca.category_id = gc.id AND gca.archived_at IS NULL AND gca.effective_to IS NULL
           WHERE gc.goal_id = $1 AND gc.archived_at IS NULL
             AND NOT EXISTS (SELECT 1 FROM goal_categories ch WHERE ch.parent_category_id = gc.id AND ch.archived_at IS NULL)`,
          [id],
        );
        const filled = priorityFill(
          BigInt(input.availablePaise),
          leaves.rows.map((l, idx) => ({
            categoryId: l.id,
            categoryName: l.category_name,
            priorityRank: l.priority_rank ?? idx + 1,
            remainingNeedPaise: BigInt(l.allocated_amount_paise),
          })),
        );
        return {
          data: {
            priorityFill: filled.map((f) => ({
              ...f,
              allocatedPaise: f.allocatedPaise.toString(),
              unfilledPaise: f.unfilledPaise.toString(),
            })),
          },
        };
      }

      if (input.action === "RECOVERY_APPLY") {
        if (input.mode === "EXTEND_DEADLINE" && input.proposedEndDate) {
          await tx.query(`UPDATE savings_goals SET end_date = $2, status = 'EXTENDED', version = version + 1, updated_at = now() WHERE id = $1`, [
            id,
            input.proposedEndDate,
          ]);
        }
        return { data: { id, recoveryModeApplied: input.mode } };
      }

      return { data: { id } };
    });

    if ("notFound" in outcome) return apiError("GOAL_NOT_FOUND", "Goal not found.");
    if ("errorCode" in outcome && outcome.errorCode) {
      return apiError(outcome.errorCode, outcome.message, outcome.details);
    }
    return apiSuccess(outcome.data);
  } catch (err) {
    return handleRouteError(err);
  }
}
