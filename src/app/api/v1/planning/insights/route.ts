import { NextRequest } from "next/server";
import { z } from "zod";
import { apiSuccess, PaiseStringSchema } from "@/contracts/api";
import { withUserContext } from "@/infrastructure/db/client";
import { loadNormalizedCustomerCashflow } from "@/infrastructure/db/cashflowQueries";
import { handleRouteError, requireCustomer } from "@/infrastructure/http/routeHelpers";
import {
  computeCatchUpPlan,
  evaluateAffordability,
  evaluatePortfolioAffordability,
  projectSinkingFundTarget,
} from "@/domain/affordability/engine";
import { calculateDynamicTarget, evaluateStreakAndGraceDays, resolveCalendarDayStatus } from "@/domain/goals/engine";
import { buildUpiPaymentDeepLink } from "@/domain/goals/upiLink";

const PlanningActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("SINKING_FUND"),
    nominalTargetPaise: PaiseStringSchema,
    days: z.number().int().min(1).max(10950),
    annualInflationPct: z.number().min(0).max(25).default(6),
    annualReturnPct: z.number().min(0).max(25).default(6.5),
  }),
  z.object({
    action: z.literal("UPI_LINK"),
    payeeVpa: z.string().min(3).max(120),
    payeeName: z.string().min(1).max(60),
    amountPaise: PaiseStringSchema,
    transactionNote: z.string().max(80).default("SURE SAVINGS Goal Transfer"),
    referenceId: z.string().max(35).optional(),
  }),
]);

export async function GET() {
  const auth = await requireCustomer();
  if (!auth.ok) return auth.response;

  const data = await withUserContext(auth.customer.userId, async (tx) => {
    const cf = await loadNormalizedCustomerCashflow(tx, auth.customer.userId);
    const aff = evaluateAffordability({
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

    const todayMs = new Date(`${cf.istToday}T00:00:00Z`).getTime();
    const goalsRes = await tx.query<{
      id: string;
      goal_name: string;
      target_amount_paise: string;
      end_date: string;
      status: string;
      priority_rank: number | null;
      progress_counts_self_reported: boolean;
    }>(
      `SELECT id, goal_name, target_amount_paise::TEXT, end_date::TEXT, status::TEXT,
              priority_rank, progress_counts_self_reported
       FROM savings_goals
       WHERE user_id = $1 AND archived_at IS NULL AND status IN ('ACTIVE', 'DRAFT')
       ORDER BY COALESCE(priority_rank, 999) ASC, created_at ASC`,
      [auth.customer.userId],
    );

    const portfolioInputs = [];
    const catchUps = [];
    for (const g of goalsRes.rows) {
      const sums = await tx.query<{ reported: string; verified: string }>(
        `SELECT
           COALESCE(SUM(amount_paise) FILTER (WHERE entry_type = 'SELF_REPORTED' AND entry_status = 'RECORDED'), 0)::TEXT AS reported,
           COALESCE(SUM(amount_paise) FILTER (WHERE entry_type = 'PARTNER_VERIFIED' AND entry_status = 'VERIFIED'), 0)::TEXT AS verified
         FROM savings_calendar_entries WHERE goal_id = $1`,
        [g.id],
      );
      const eligible = g.progress_counts_self_reported
        ? BigInt(sums.rows[0]?.reported ?? "0") + BigInt(sums.rows[0]?.verified ?? "0")
        : BigInt(sums.rows[0]?.verified ?? "0");
      const remainingDays = Math.max(0, Math.ceil((new Date(`${g.end_date}T00:00:00Z`).getTime() - todayMs) / 86_400_000));
      const dyn = calculateDynamicTarget(BigInt(g.target_amount_paise), eligible, remainingDays);
      const cu = computeCatchUpPlan(dyn.remainingPaise, remainingDays, aff.affordableDailyPaise);
      portfolioInputs.push({
        goalId: g.id,
        goalName: g.goal_name,
        priorityRank: g.priority_rank ?? 50,
        remainingPaise: dyn.remainingPaise,
        remainingDays: dyn.remainingDays,
      });
      catchUps.push({
        goalId: g.id,
        goalName: g.goal_name,
        rawRequiredDailyPaise: cu.rawRequiredDailyPaise.toString(),
        cappedCatchUpDailyPaise: cu.cappedCatchUpDailyPaise.toString(),
        isSpikeCapped: cu.isSpikeCapped,
        minExtensionDays: cu.minExtensionDays,
      });
    }

    const portfolio = evaluatePortfolioAffordability(aff.affordableDailyPaise, portfolioInputs);

    // Streak across all savings calendar entries (last 60 days)
    const calRes = await tx.query<{ entry_date: string; total: string }>(
      `SELECT entry_date::TEXT, COALESCE(SUM(amount_paise), 0)::TEXT AS total
       FROM savings_calendar_entries
       WHERE user_id = $1
       GROUP BY entry_date
       ORDER BY entry_date ASC
       LIMIT 60`,
      [auth.customer.userId],
    );
    const streak = evaluateStreakAndGraceDays(
      calRes.rows.map((r) => ({
        date: r.entry_date,
        status: resolveCalendarDayStatus({
          goalCompleted: false,
          goalPaused: false,
          isPastOrEndedLocalDay: r.entry_date < cf.istToday,
          isFutureLocalDay: r.entry_date > cf.istToday,
          recordedEligiblePaise: BigInt(r.total),
          dailyTargetPaise: 0n,
        }),
      })),
      2,
    );

    return {
      cashflow: {
        windowStartDate: cf.windowStartDate,
        windowEndDate: cf.windowEndDate,
        periodDays: cf.periodDays,
        periodIncomePaise: cf.periodIncomePaise.toString(),
        lifetimeIncomePaise: cf.lifetimeIncomePaise.toString(),
        rawExpensesPaise: cf.rawExpensesPaise.toString(),
        normalizedExpensesPaise: cf.normalizedExpensesPaise.toString(),
        monthlyEssentialExpensesPaise: cf.monthlyEssentialExpensesPaise.toString(),
        emergencyBalancePaise: cf.emergencyBalancePaise.toString(),
        availableSurplusPaise: aff.availableSurplusPaise.toString(),
        savingCeilingPaise: aff.savingCeilingPaise.toString(),
        affordableDailyPaise: aff.affordableDailyPaise.toString(),
      },
      safeIncome: {
        periodCount: cf.safeIncome.periodCount,
        meanPaise: cf.safeIncome.meanPaise.toString(),
        stdDevPaise: cf.safeIncome.stdDevPaise.toString(),
        p25Paise: cf.safeIncome.p25Paise.toString(),
        safeBaselinePaise: cf.safeIncome.safeBaselinePaise.toString(),
        windfallAboveSafePaise: cf.safeIncome.windfallAboveSafePaise.toString(),
        recommendedWindfallSavePaise: cf.safeIncome.recommendedWindfallSavePaise.toString(),
        volatilityRatioBps: cf.safeIncome.volatilityRatioBps.toString(),
        volatilityTier: cf.safeIncome.volatilityTier,
      },
      dynamicRate: {
        recommendedRateBps: cf.dynamicRate.recommendedRateBps.toString(),
        appliedRateBps: cf.effectiveSavingRateBps.toString(),
        emergencyRunwayMonthsTenths: cf.dynamicRate.emergencyRunwayMonthsTenths,
        emergencyAllocationShareBps: cf.dynamicRate.emergencyAllocationShareBps.toString(),
        goalAllocationShareBps: cf.dynamicRate.goalAllocationShareBps.toString(),
        runwayStatus: cf.dynamicRate.runwayStatus,
        rationale: cf.dynamicRate.rationale,
      },
      portfolio: {
        totalRequiredDailyPaise: portfolio.totalRequiredDailyPaise.toString(),
        sharedAffordableDailyPaise: portfolio.sharedAffordableDailyPaise.toString(),
        portfolioGapDailyPaise: portfolio.portfolioGapDailyPaise.toString(),
        isPortfolioFeasible: portfolio.isPortfolioFeasible,
        allocations: portfolio.allocations.map((a) => ({
          ...a,
          requiredDailyPaise: a.requiredDailyPaise.toString(),
          waterfallAllocatedDailyPaise: a.waterfallAllocatedDailyPaise.toString(),
          weightedAllocatedDailyPaise: a.weightedAllocatedDailyPaise.toString(),
        })),
      },
      catchUps,
      streak,
    };
  });

  return apiSuccess(data);
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireCustomer();
    if (!auth.ok) return auth.response;
    const input = PlanningActionSchema.parse(await req.json());

    if (input.action === "SINKING_FUND") {
      const proj = projectSinkingFundTarget({
        nominalTargetPaise: BigInt(input.nominalTargetPaise),
        days: input.days,
        annualInflationPct: input.annualInflationPct,
        annualReturnPct: input.annualReturnPct,
      });
      return apiSuccess({
        ...proj,
        nominalTargetPaise: proj.nominalTargetPaise.toString(),
        inflationAdjustedTargetPaise: proj.inflationAdjustedTargetPaise.toString(),
        estimatedDailyContributionPaise: proj.estimatedDailyContributionPaise.toString(),
        estimatedMonthlyContributionPaise: proj.estimatedMonthlyContributionPaise.toString(),
        estimatedYieldEarnedPaise: proj.estimatedYieldEarnedPaise.toString(),
      });
    }

    const upiUri = buildUpiPaymentDeepLink({
      payeeVpa: input.payeeVpa,
      payeeName: input.payeeName,
      amountPaise: BigInt(input.amountPaise),
      transactionNote: input.transactionNote,
      referenceId: input.referenceId,
    });
    return apiSuccess({
      upiUri,
      custodyNote:
        "Model A self-transfer link only. Paying via your own UPI app does not transfer custody to SURE SAVINGS.",
    });
  } catch (err) {
    return handleRouteError(err);
  }
}
