import { NextRequest } from "next/server";
import { z } from "zod";
import { apiError, apiSuccess, IsoDateSchema, PaiseStringSchema } from "@/contracts/api";
import { withUserContext } from "@/infrastructure/db/client";
import { loadNormalizedCustomerCashflow } from "@/infrastructure/db/cashflowQueries";
import { getIdempotencyKey, handleRouteError, requireCustomer } from "@/infrastructure/http/routeHelpers";
import { calculateDynamicTarget } from "@/domain/goals/engine";
import { evaluateAffordability, evaluatePortfolioAffordability } from "@/domain/affordability/engine";
import { appendAuditLog } from "@/infrastructure/security/audit";
import { beginIdempotentOperation, completeIdempotentOperation } from "@/infrastructure/security/idempotency";

const CreateGoalSchema = z.object({
  goalName: z.string().min(2).max(120),
  description: z.string().max(400).optional(),
  targetAmountPaise: PaiseStringSchema,
  startDate: IsoDateSchema,
  endDate: IsoDateSchema,
  priorityRank: z.number().int().min(1).max(100).optional(),
  allowUnallocatedActivation: z.boolean().default(false),
  progressCountsSelfReported: z.boolean().default(true),
  initialCategories: z
    .array(
      z.object({
        categoryName: z.string().min(1).max(80),
        allocatedAmountPaise: PaiseStringSchema.default("0"),
        priorityTier: z.enum(["ESSENTIAL", "IMPORTANT", "DESIRABLE"]).optional(),
        isBillLinked: z.boolean().default(false),
        billDueDate: IsoDateSchema.optional(),
      }),
    )
    .optional(),
});

export async function GET() {
  const auth = await requireCustomer();
  if (!auth.ok) return auth.response;

  const data = await withUserContext(auth.customer.userId, async (tx) => {
    const goalsRes = await tx.query<{
      id: string;
      goal_name: string;
      description: string | null;
      target_amount_paise: string;
      start_date: string;
      end_date: string;
      timezone_name: string;
      status: string;
      priority_rank: number | null;
      allow_unallocated_activation: boolean;
      progress_counts_self_reported: boolean;
      version: number;
      completed_at: string | null;
    }>(
      `SELECT id, goal_name, description, target_amount_paise::TEXT, start_date::TEXT, end_date::TEXT,
              timezone_name, status::TEXT, priority_rank, allow_unallocated_activation,
              progress_counts_self_reported, version, completed_at::TEXT
       FROM savings_goals
       WHERE user_id = $1 AND archived_at IS NULL
       ORDER BY COALESCE(priority_rank, 999) ASC, created_at DESC`,
      [auth.customer.userId],
    );

    const cf = await loadNormalizedCustomerCashflow(tx, auth.customer.userId);
    const todayMs = new Date(`${cf.istToday}T00:00:00Z`).getTime();

    const goals = [];
    const portfolioInputs = [];
    for (const g of goalsRes.rows) {
      const sums = await tx.query<{ reported: string; verified: string }>(
        `SELECT
           COALESCE(SUM(amount_paise) FILTER (WHERE entry_type = 'SELF_REPORTED' AND entry_status = 'RECORDED'), 0)::TEXT AS reported,
           COALESCE(SUM(amount_paise) FILTER (WHERE entry_type = 'PARTNER_VERIFIED' AND entry_status = 'VERIFIED'), 0)::TEXT AS verified
         FROM savings_calendar_entries WHERE goal_id = $1`,
        [g.id],
      );
      const allocRes = await tx.query<{ allocated: string }>(
        `SELECT COALESCE(SUM(allocated_amount_paise), 0)::TEXT AS allocated
         FROM goal_category_allocations
         WHERE goal_id = $1 AND archived_at IS NULL AND effective_to IS NULL`,
        [g.id],
      );

      const reported = BigInt(sums.rows[0]?.reported ?? "0");
      const verified = BigInt(sums.rows[0]?.verified ?? "0");
      const eligible = g.progress_counts_self_reported ? reported + verified : verified;
      const target = BigInt(g.target_amount_paise);
      const endMs = new Date(`${g.end_date}T00:00:00Z`).getTime();
      const remainingDays = Math.max(0, Math.ceil((endMs - todayMs) / 86_400_000));

      const dyn = calculateDynamicTarget(target, eligible, remainingDays);
      let resolvedStatus = g.status;
      let resolvedCompletedAt = g.completed_at;
      if (
        dyn.completed &&
        ["DRAFT", "ACTIVE", "EXTENDED", "PAUSED"].includes(resolvedStatus)
      ) {
        const upd = await tx.query<{ completed_at: string }>(
          `UPDATE savings_goals
           SET status = 'COMPLETED', completed_at = COALESCE(completed_at, now()), updated_at = now()
           WHERE id = $1
           RETURNING completed_at::TEXT`,
          [g.id],
        );
        resolvedStatus = "COMPLETED";
        resolvedCompletedAt = upd.rows[0]?.completed_at ?? new Date().toISOString();
      }

      const aff = evaluateAffordability({
        goalTargetPaise: target,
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

      if (g.status === "ACTIVE" || g.status === "DRAFT") {
        portfolioInputs.push({
          goalId: g.id,
          goalName: g.goal_name,
          priorityRank: g.priority_rank ?? 50,
          remainingPaise: dyn.remainingPaise,
          remainingDays: dyn.remainingDays,
        });
      }

      goals.push({
        id: g.id,
        goalName: g.goal_name,
        description: g.description,
        targetAmountPaise: g.target_amount_paise,
        allocatedPaise: allocRes.rows[0]?.allocated ?? "0",
        startDate: g.start_date,
        endDate: g.end_date,
        timezoneName: g.timezone_name,
        status: resolvedStatus,
        completedAt: resolvedCompletedAt,
        priorityRank: g.priority_rank,
        allowUnallocatedActivation: g.allow_unallocated_activation,
        progressCountsSelfReported: g.progress_counts_self_reported,
        version: g.version,
        metrics: {
          selfReportedPaise: reported.toString(),
          verifiedPaise: verified.toString(),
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
      });
    }

    const sharedAff = evaluateAffordability({
      goalTargetPaise: 0n,
      eligibleSavingsPaise: 0n,
      remainingDays: cf.periodDays,
      incomePeriodPaise: cf.periodIncomePaise,
      essentialExpensesPaise: cf.normalizedExpensesPaise,
      committedObligationsPaise: cf.committedObligationsPaise,
      protectedCashFloorPaise: cf.protectedCashFloorPaise,
      periodDays: cf.periodDays,
      savingRateBasisPoints: cf.effectiveSavingRateBps,
      allowDynamicPolicyRate: true,
    });
    const portfolio = evaluatePortfolioAffordability(sharedAff.affordableDailyPaise, portfolioInputs);

    return {
      goals,
      portfolio: {
        totalRequiredDailyPaise: portfolio.totalRequiredDailyPaise.toString(),
        sharedAffordableDailyPaise: portfolio.sharedAffordableDailyPaise.toString(),
        portfolioGapDailyPaise: portfolio.portfolioGapDailyPaise.toString(),
        isPortfolioFeasible: portfolio.isPortfolioFeasible,
        appliedSavingRateBps: cf.effectiveSavingRateBps.toString(),
        allocations: portfolio.allocations.map((a) => ({
          ...a,
          requiredDailyPaise: a.requiredDailyPaise.toString(),
          waterfallAllocatedDailyPaise: a.waterfallAllocatedDailyPaise.toString(),
          weightedAllocatedDailyPaise: a.weightedAllocatedDailyPaise.toString(),
        })),
      },
    };
  });

  return apiSuccess(data);
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireCustomer();
    if (!auth.ok) return auth.response;
    const body = await req.json();
    const input = CreateGoalSchema.parse(body);
    if (input.endDate < input.startDate) {
      return apiError("INVALID_REQUEST", "End date cannot be earlier than start date.");
    }
    const idempotencyKey = getIdempotencyKey(req);

    const result = await withUserContext(auth.customer.userId, async (tx) => {
      const idem = await beginIdempotentOperation(tx, {
        actorReference: auth.customer.userId,
        operationName: "CREATE_GOAL",
        idempotencyKey,
        requestBody: body,
      });
      if (idem.conflict) return { conflict: true as const };
      if (idem.hit) return { cached: idem.responseBody };

      const gRes = await tx.query<{ id: string; status: string }>(
        `INSERT INTO savings_goals (
           user_id, goal_name, description, target_amount_paise, start_date, end_date,
           priority_rank, allow_unallocated_activation, progress_counts_self_reported, status
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'DRAFT')
         RETURNING id, status::TEXT`,
        [
          auth.customer.userId,
          input.goalName.trim(),
          input.description ?? null,
          input.targetAmountPaise,
          input.startDate,
          input.endDate,
          input.priorityRank ?? null,
          input.allowUnallocatedActivation,
          input.progressCountsSelfReported,
        ],
      );
      const goalId = gRes.rows[0].id;

      if (input.initialCategories && input.initialCategories.length > 0) {
        let totalAlloc = 0n;
        for (let idx = 0; idx < input.initialCategories.length; idx++) {
          const cat = input.initialCategories[idx];
          const cRes = await tx.query<{ id: string }>(
            `INSERT INTO goal_categories (goal_id, category_name, priority_rank, priority_tier, is_bill_linked, bill_due_date)
             VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
            [
              goalId,
              cat.categoryName.trim(),
              idx + 1,
              cat.priorityTier ?? null,
              cat.isBillLinked,
              cat.billDueDate ?? null,
            ],
          );
          if (BigInt(cat.allocatedAmountPaise) > 0n) {
            totalAlloc += BigInt(cat.allocatedAmountPaise);
            if (totalAlloc > BigInt(input.targetAmountPaise)) {
              throw new Error("OVER_ALLOCATED: Initial category allocations exceed goal target");
            }
            await tx.query(
              `INSERT INTO goal_category_allocations (goal_id, category_id, allocated_amount_paise)
               VALUES ($1,$2,$3)`,
              [goalId, cRes.rows[0].id, cat.allocatedAmountPaise],
            );
          }
        }
      }

      await appendAuditLog(tx, {
        actorType: "CUSTOMER",
        actorId: auth.customer.userId,
        action: "GOAL_CREATED",
        resourceType: "SAVINGS_GOAL",
        resourceId: goalId,
        customerId: auth.customer.userId,
        newState: { goalName: input.goalName, targetAmountPaise: input.targetAmountPaise },
      });

      const payload = { id: goalId, status: "DRAFT" };
      await completeIdempotentOperation(tx, {
        actorReference: auth.customer.userId,
        operationName: "CREATE_GOAL",
        idempotencyKey,
        responseStatus: 201,
        responseBody: payload,
      });

      return { payload };
    });

    if ("conflict" in result) {
      return apiError("IDEMPOTENCY_CONFLICT", "Idempotency conflict on goal creation.");
    }
    if ("cached" in result) {
      return apiSuccess(result.cached, 200);
    }
    return apiSuccess(result.payload, 201);
  } catch (err) {
    return handleRouteError(err);
  }
}
