import {
  applyBasisPointsHalfEven,
  assertNonNegativePaise,
  divideRoundHalfEven,
  MoneyPaise,
} from "../money/money";
import { calculateDynamicTarget } from "../goals/engine";

/**
 * Approved versioned policy rate: 7,000 basis points = 70.00% of surplus U.
 */
export const POLICY_SAVING_RATE_BPS = 7_000n;
export const MIN_DYNAMIC_SAVING_RATE_BPS = 4_000n;
export const MAX_DYNAMIC_SAVING_RATE_BPS = 7_500n;
export const CALCULATION_POLICY_VERSION = 2;

export type CashflowFrequency =
  | "DAILY"
  | "WEEKLY"
  | "MONTHLY"
  | "QUARTERLY"
  | "YEARLY"
  | "IRREGULAR"
  | "CUSTOM";

/**
 * Exact integer Newton square root for non-negative bigints.
 */
function bigintSqrt(value: bigint): bigint {
  if (value < 0n) throw new Error("Square root of negative bigint");
  if (value < 2n) return value;
  let x = value;
  let y = (x + 1n) >> 1n;
  while (y < x) {
    x = y;
    y = (x + value / x) >> 1n;
  }
  return x;
}

/**
 * Normalizes any recurring income or expense amount to the active affordability `periodDays` window.
 * E.g. ₹200 DAILY over 30d -> ₹6,000; ₹12,000 YEARLY over 30d -> ₹986.30 (12000 * 30 / 365).
 */
export function normalizeAmountToPeriodPaise(
  amountPaise: MoneyPaise,
  frequency: CashflowFrequency,
  periodDays: number,
  customDays = 30,
): MoneyPaise {
  assertNonNegativePaise(amountPaise, "amountPaise");
  if (!Number.isInteger(periodDays) || periodDays <= 0) {
    throw new Error("periodDays must be a positive integer");
  }
  const p = BigInt(periodDays);
  switch (frequency) {
    case "DAILY":
      return amountPaise * p;
    case "WEEKLY":
      return divideRoundHalfEven(amountPaise * p, 7n);
    case "MONTHLY":
      return divideRoundHalfEven(amountPaise * p, 30n);
    case "QUARTERLY":
      return divideRoundHalfEven(amountPaise * p, 91n);
    case "YEARLY":
      return divideRoundHalfEven(amountPaise * p, 365n);
    case "CUSTOM":
      return divideRoundHalfEven(amountPaise * p, BigInt(Math.max(1, customDays)));
    case "IRREGULAR":
    default:
      return amountPaise;
  }
}

export interface SafeIncomeAnalysis {
  periodCount: number;
  meanPaise: MoneyPaise;
  stdDevPaise: MoneyPaise;
  p25Paise: MoneyPaise;
  safeBaselinePaise: MoneyPaise;
  windfallAboveSafePaise: MoneyPaise;
  recommendedWindfallSavePaise: MoneyPaise;
  volatilityRatioBps: bigint;
  volatilityTier: "STABLE" | "MODERATE" | "HIGH";
}

/**
 * Volatility-adjusted safe income baseline for gig workers, freelancers & irregular earners:
 * I_safe = max(0, mu - z * sigma), plus 50% windfall save suggestion on bursts above I_safe.
 */
export function calculateSafeIncomePaise(
  periodIncomesPaise: MoneyPaise[],
  options?: {
    zScoreBps?: bigint; // e.g., 5000n = 0.50 sigma (default), 10000n = 1.00 sigma
    windfallSaveRateBps?: bigint; // default 5000n = 50%
    latestPeriodIncomePaise?: MoneyPaise;
  },
): SafeIncomeAnalysis {
  const zBps = options?.zScoreBps ?? 5_000n;
  const windfallBps = options?.windfallSaveRateBps ?? 5_000n;
  if (periodIncomesPaise.length === 0) {
    return {
      periodCount: 0,
      meanPaise: 0n,
      stdDevPaise: 0n,
      p25Paise: 0n,
      safeBaselinePaise: 0n,
      windfallAboveSafePaise: 0n,
      recommendedWindfallSavePaise: 0n,
      volatilityRatioBps: 0n,
      volatilityTier: "STABLE",
    };
  }

  for (const val of periodIncomesPaise) {
    assertNonNegativePaise(val, "periodIncomePaise");
  }

  const n = BigInt(periodIncomesPaise.length);
  const sum = periodIncomesPaise.reduce((acc, v) => acc + v, 0n);
  const mean = divideRoundHalfEven(sum, n);

  const variance =
    periodIncomesPaise.length > 1
      ? periodIncomesPaise.reduce((acc, v) => {
          const diff = v - mean;
          return acc + diff * diff;
        }, 0n) / n
      : 0n;
  const stdDev = bigintSqrt(variance);

  const sorted = [...periodIncomesPaise].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const p25Index = Math.max(0, Math.floor((sorted.length - 1) * 0.25));
  const p25 = sorted[p25Index];

  const buffer = divideRoundHalfEven(stdDev * zBps, 10_000n);
  const safeBaseline = mean > buffer ? mean - buffer : 0n;

  const latest = options?.latestPeriodIncomePaise ?? periodIncomesPaise[periodIncomesPaise.length - 1];
  const windfall = latest > safeBaseline ? latest - safeBaseline : 0n;
  const recommendedWindfallSave = applyBasisPointsHalfEven(windfall, windfallBps);

  const volatilityRatioBps = mean > 0n ? divideRoundHalfEven(stdDev * 10_000n, mean) : 0n;
  const volatilityTier: "STABLE" | "MODERATE" | "HIGH" =
    volatilityRatioBps >= 3_500n ? "HIGH" : volatilityRatioBps >= 1_500n ? "MODERATE" : "STABLE";

  return {
    periodCount: periodIncomesPaise.length,
    meanPaise: mean,
    stdDevPaise: stdDev,
    p25Paise: p25,
    safeBaselinePaise: safeBaseline,
    windfallAboveSafePaise: windfall,
    recommendedWindfallSavePaise: recommendedWindfallSave,
    volatilityRatioBps,
    volatilityTier,
  };
}

export interface DynamicSavingRateResult {
  recommendedRateBps: bigint;
  emergencyRunwayMonthsTenths: number; // e.g., 25 = 2.5 months
  emergencyAllocationShareBps: bigint;
  goalAllocationShareBps: bigint;
  runwayStatus: "CRITICAL" | "BUILDING" | "HEALTHY" | "STRONG";
  rationale: string;
}

/**
 * Emergency-Gated Dynamic Saving Rate (40%–75% of surplus U):
 * Automatically scales savings rate & Emergency/Goal split based on emergency runway and income volatility.
 */
export function computeDynamicSavingRateBps(params: {
  emergencyBalancePaise: MoneyPaise;
  monthlyEssentialExpensesPaise: MoneyPaise;
  volatilityTier?: "STABLE" | "MODERATE" | "HIGH";
  baselineSurplusPaise?: MoneyPaise;
  protectedCashFloorPaise?: MoneyPaise;
}): DynamicSavingRateResult {
  assertNonNegativePaise(params.emergencyBalancePaise, "emergencyBalancePaise");
  assertNonNegativePaise(params.monthlyEssentialExpensesPaise, "monthlyEssentialExpensesPaise");

  let runwayTenths = 0;
  if (params.monthlyEssentialExpensesPaise > 0n) {
    runwayTenths = Number(
      divideRoundHalfEven(params.emergencyBalancePaise * 10n, params.monthlyEssentialExpensesPaise),
    );
  } else if (params.emergencyBalancePaise > 0n) {
    runwayTenths = 60;
  }

  let rateBps = POLICY_SAVING_RATE_BPS;
  if (params.volatilityTier === "HIGH") {
    rateBps -= 1_500n; // drop to 55% for volatile earnings
  } else if (params.volatilityTier === "MODERATE") {
    rateBps -= 500n; // drop to 65%
  }

  if (
    params.baselineSurplusPaise !== undefined &&
    params.protectedCashFloorPaise !== undefined &&
    params.protectedCashFloorPaise > 0n &&
    params.baselineSurplusPaise < params.protectedCashFloorPaise
  ) {
    rateBps -= 1_000n; // ease off when surplus is thinner than the protected floor
  }

  if (runwayTenths >= 60 && params.volatilityTier === "STABLE") {
    rateBps += 500n; // up to 75% once 6+ months runway exists
  }

  if (rateBps < MIN_DYNAMIC_SAVING_RATE_BPS) rateBps = MIN_DYNAMIC_SAVING_RATE_BPS;
  if (rateBps > MAX_DYNAMIC_SAVING_RATE_BPS) rateBps = MAX_DYNAMIC_SAVING_RATE_BPS;

  let emergencyShareBps = 0n;
  let runwayStatus: DynamicSavingRateResult["runwayStatus"] = "STRONG";
  let rationale = "Emergency reserve covers 6+ months — route 100% of saving budget to goals.";

  if (runwayTenths < 10) {
    emergencyShareBps = 6_000n;
    runwayStatus = "CRITICAL";
    rationale = "Emergency runway is below 1 month — route 60% of saving budget to Emergency Reserve first.";
  } else if (runwayTenths < 30) {
    emergencyShareBps = 3_500n;
    runwayStatus = "BUILDING";
    rationale = "Emergency runway is 1–3 months — split 35% Emergency / 65% Goals until 3 months is reached.";
  } else if (runwayTenths < 60) {
    emergencyShareBps = 1_500n;
    runwayStatus = "HEALTHY";
    rationale = "Emergency runway is 3–6 months — keep topping up 15% Emergency / 85% Goals.";
  }

  return {
    recommendedRateBps: rateBps,
    emergencyRunwayMonthsTenths: runwayTenths,
    emergencyAllocationShareBps: emergencyShareBps,
    goalAllocationShareBps: 10_000n - emergencyShareBps,
    runwayStatus,
    rationale,
  };
}

export type FeasibilityStatus =
  | "FEASIBLE"
  | "TIGHT"
  | "AT_RISK"
  | "INFEASIBLE"
  | "COMPLETED"
  | "DEADLINE_PASSED";

export interface AffordabilityInput {
  goalTargetPaise: MoneyPaise;
  eligibleSavingsPaise: MoneyPaise;
  remainingDays: number;
  incomePeriodPaise: MoneyPaise;
  essentialExpensesPaise: MoneyPaise;
  committedObligationsPaise: MoneyPaise;
  protectedCashFloorPaise: MoneyPaise;
  periodDays: number;
  savingRateBasisPoints?: bigint;
  allowDynamicPolicyRate?: boolean;
}

export interface AffordabilityResult {
  remainingPaise: MoneyPaise;
  requiredDailyPaise: MoneyPaise;
  availableBeforeOptionalSavingsPaise: MoneyPaise;
  protectedCashFloorPaise: MoneyPaise;
  availableSurplusPaise: MoneyPaise;
  savingCeilingPaise: MoneyPaise;
  affordableDailyPaise: MoneyPaise;
  recommendedDailyPaise: MoneyPaise;
  dailyGapPaise: MoneyPaise;
  appliedSavingRateBps: bigint;
  feasibility: FeasibilityStatus;
  calculationVersion: number;
}

/**
 * Section 4.3 / ADR-08: Unified Dynamic Target & 70% Surplus Rule.
 */
export function evaluateAffordability(input: AffordabilityInput): AffordabilityResult {
  assertNonNegativePaise(input.goalTargetPaise, "goalTargetPaise");
  assertNonNegativePaise(input.eligibleSavingsPaise, "eligibleSavingsPaise");
  assertNonNegativePaise(input.incomePeriodPaise, "incomePeriodPaise");
  assertNonNegativePaise(input.essentialExpensesPaise, "essentialExpensesPaise");
  assertNonNegativePaise(input.committedObligationsPaise, "committedObligationsPaise");
  assertNonNegativePaise(input.protectedCashFloorPaise, "protectedCashFloorPaise");

  if (!Number.isInteger(input.periodDays) || input.periodDays <= 0) {
    throw new Error("Affordability periodDays must be a positive integer");
  }

  // Server-enforced policy rate: default strictly to 70% unless explicitly opted into bounded dynamic policy (40%-75%).
  const rateBps = input.savingRateBasisPoints ?? POLICY_SAVING_RATE_BPS;
  if (input.allowDynamicPolicyRate) {
    if (rateBps < MIN_DYNAMIC_SAVING_RATE_BPS || rateBps > MAX_DYNAMIC_SAVING_RATE_BPS) {
      throw new Error(
        `Dynamic saving rate must remain within approved policy bounds (${MIN_DYNAMIC_SAVING_RATE_BPS}-${MAX_DYNAMIC_SAVING_RATE_BPS} bps)`,
      );
    }
  } else if (rateBps !== POLICY_SAVING_RATE_BPS) {
    throw new Error("Policy saving rate cannot be overridden outside approved policy version");
  }

  const targetRes = calculateDynamicTarget(
    input.goalTargetPaise,
    input.eligibleSavingsPaise,
    input.remainingDays,
  );

  // Stage C: F = I - E - K; U = max(0, F - C)
  const rawAvailable =
    input.incomePeriodPaise - input.essentialExpensesPaise - input.committedObligationsPaise;
  const availableSurplusPaise =
    rawAvailable > input.protectedCashFloorPaise
      ? rawAvailable - input.protectedCashFloorPaise
      : 0n;

  // Stage D: Q = RoundHalfEven(0.70 * U); T_affordable = RoundHalfEven(Q / N)
  const savingCeilingPaise = applyBasisPointsHalfEven(availableSurplusPaise, rateBps);
  const affordableDailyPaise = divideRoundHalfEven(
    savingCeilingPaise,
    BigInt(input.periodDays),
  );

  // Stage E: T_recommended = min(T_new, T_affordable); Gap = max(0, T_new - T_affordable)
  const recommendedDailyPaise =
    targetRes.requiredDailyPaise < affordableDailyPaise
      ? targetRes.requiredDailyPaise
      : affordableDailyPaise;
  const dailyGapPaise =
    targetRes.requiredDailyPaise > affordableDailyPaise
      ? targetRes.requiredDailyPaise - affordableDailyPaise
      : 0n;

  let feasibility: FeasibilityStatus;
  if (targetRes.completed) {
    feasibility = "COMPLETED";
  } else if (targetRes.deadlinePassed) {
    feasibility = "DEADLINE_PASSED";
  } else if (dailyGapPaise > 0n) {
    feasibility = affordableDailyPaise === 0n ? "INFEASIBLE" : "AT_RISK";
  } else if (
    affordableDailyPaise > 0n &&
    targetRes.requiredDailyPaise * 100n >= affordableDailyPaise * 85n
  ) {
    feasibility = "TIGHT";
  } else {
    feasibility = "FEASIBLE";
  }

  return {
    remainingPaise: targetRes.remainingPaise,
    requiredDailyPaise: targetRes.requiredDailyPaise,
    availableBeforeOptionalSavingsPaise: rawAvailable,
    protectedCashFloorPaise: input.protectedCashFloorPaise,
    availableSurplusPaise,
    savingCeilingPaise,
    affordableDailyPaise,
    recommendedDailyPaise,
    dailyGapPaise,
    appliedSavingRateBps: rateBps,
    feasibility,
    calculationVersion: CALCULATION_POLICY_VERSION,
  };
}

export interface PriorityAllocation {
  categoryId: string;
  categoryName?: string;
  priorityRank: number;
  remainingNeedPaise: MoneyPaise;
}

export interface PriorityFillOutput {
  categoryId: string;
  categoryName?: string;
  priorityRank: number;
  allocatedPaise: MoneyPaise;
  unfilledPaise: MoneyPaise;
}

/**
 * ADV-02 (Section 4.3.8): Deterministic Priority Filling.
 * Fills lowest priorityRank (1, 2, 3...) first, never exceeds availablePaise or need.
 */
export function priorityFill(
  availablePaise: MoneyPaise,
  categories: PriorityAllocation[],
): PriorityFillOutput[] {
  assertNonNegativePaise(availablePaise, "availablePaise");
  let remaining = availablePaise;
  const ordered = [...categories].sort((a, b) => a.priorityRank - b.priorityRank);
  return ordered.map((category) => {
    assertNonNegativePaise(category.remainingNeedPaise, `need(${category.categoryId})`);
    const allocated =
      remaining < category.remainingNeedPaise ? remaining : category.remainingNeedPaise;
    remaining -= allocated;
    return {
      categoryId: category.categoryId,
      categoryName: category.categoryName,
      priorityRank: category.priorityRank,
      allocatedPaise: allocated,
      unfilledPaise: category.remainingNeedPaise - allocated,
    };
  });
}

export interface RealityCheckResult {
  isRealisticAtCurrentPace: boolean;
  requiredDailyPaise: MoneyPaise;
  requiredDailyCeilingPaise: MoneyPaise;
  affordableDailyPaise: MoneyPaise;
  dailyGapPaise: MoneyPaise;
  suggestedTotalDays: number | null;
  additionalDaysNeeded: number | null;
  canAchieveWithCurrentSurplus: boolean;
}

/**
 * ADV-03 (Section 4.3.9): Goal Reality Check.
 * Finds smallest D' >= remainingDays where ceil(R / D') <= T_affordable.
 * Exposes both half-even daily rate and exact ceiling daily rate so boundaries never drift silently.
 */
export function checkGoalReality(
  remainingPaise: MoneyPaise,
  remainingDays: number,
  affordableDailyPaise: MoneyPaise,
): RealityCheckResult {
  assertNonNegativePaise(remainingPaise, "remainingPaise");
  assertNonNegativePaise(affordableDailyPaise, "affordableDailyPaise");

  if (remainingPaise === 0n) {
    return {
      isRealisticAtCurrentPace: true,
      requiredDailyPaise: 0n,
      requiredDailyCeilingPaise: 0n,
      affordableDailyPaise,
      dailyGapPaise: 0n,
      suggestedTotalDays: remainingDays,
      additionalDaysNeeded: 0,
      canAchieveWithCurrentSurplus: true,
    };
  }

  const requiredDailyPaise =
    remainingDays > 0 ? divideRoundHalfEven(remainingPaise, BigInt(remainingDays)) : remainingPaise;
  const requiredDailyCeilingPaise =
    remainingDays > 0
      ? (remainingPaise + BigInt(remainingDays) - 1n) / BigInt(remainingDays)
      : remainingPaise;
  const dailyGapPaise =
    requiredDailyPaise > affordableDailyPaise ? requiredDailyPaise - affordableDailyPaise : 0n;

  if (affordableDailyPaise <= 0n) {
    return {
      isRealisticAtCurrentPace: false,
      requiredDailyPaise,
      requiredDailyCeilingPaise,
      affordableDailyPaise: 0n,
      dailyGapPaise,
      suggestedTotalDays: null,
      additionalDaysNeeded: null,
      canAchieveWithCurrentSurplus: false,
    };
  }

  if (remainingDays > 0 && requiredDailyCeilingPaise <= affordableDailyPaise) {
    return {
      isRealisticAtCurrentPace: true,
      requiredDailyPaise,
      requiredDailyCeilingPaise,
      affordableDailyPaise,
      dailyGapPaise: 0n,
      suggestedTotalDays: remainingDays,
      additionalDaysNeeded: 0,
      canAchieveWithCurrentSurplus: true,
    };
  }

  // Exact ceiling: minimum D' such that ceil(R / D') <= affordableDailyPaise -> D' = ceil(R / affordableDailyPaise)
  const exactDays = (remainingPaise + affordableDailyPaise - 1n) / affordableDailyPaise;
  const capped = exactDays > 36_500n ? 36_500 : Number(exactDays);
  const suggestedTotalDays = Math.max(remainingDays, capped);

  return {
    isRealisticAtCurrentPace: false,
    requiredDailyPaise,
    requiredDailyCeilingPaise,
    affordableDailyPaise,
    dailyGapPaise,
    suggestedTotalDays,
    additionalDaysNeeded: Math.max(0, suggestedTotalDays - Math.max(0, remainingDays)),
    canAchieveWithCurrentSurplus: exactDays <= 36_500n,
  };
}

export interface CatchUpPlan {
  rawRequiredDailyPaise: MoneyPaise;
  cappedCatchUpDailyPaise: MoneyPaise;
  isSpikeCapped: boolean;
  capMultiplierBps: bigint;
  minExtensionDays: number | null;
}

/**
 * Prevents sudden demoralizing daily target spikes after missed days by capping catch-up pace at α × T_affordable.
 */
export function computeCatchUpPlan(
  remainingPaise: MoneyPaise,
  remainingDays: number,
  affordableDailyPaise: MoneyPaise,
  capMultiplierBps = 12_000n, // 1.20x affordable daily pace
): CatchUpPlan {
  assertNonNegativePaise(remainingPaise, "remainingPaise");
  assertNonNegativePaise(affordableDailyPaise, "affordableDailyPaise");
  if (remainingPaise === 0n) {
    return {
      rawRequiredDailyPaise: 0n,
      cappedCatchUpDailyPaise: 0n,
      isSpikeCapped: false,
      capMultiplierBps,
      minExtensionDays: 0,
    };
  }
  const rawRequired =
    remainingDays > 0 ? (remainingPaise + BigInt(remainingDays) - 1n) / BigInt(remainingDays) : remainingPaise;
  const cap = divideRoundHalfEven(affordableDailyPaise * capMultiplierBps, 10_000n);
  const isSpikeCapped = affordableDailyPaise > 0n && rawRequired > cap;
  const minExtensionDays =
    affordableDailyPaise > 0n
      ? Math.max(0, Number((remainingPaise + affordableDailyPaise - 1n) / affordableDailyPaise) - Math.max(0, remainingDays))
      : null;

  return {
    rawRequiredDailyPaise: rawRequired,
    cappedCatchUpDailyPaise: isSpikeCapped ? cap : rawRequired,
    isSpikeCapped,
    capMultiplierBps,
    minExtensionDays,
  };
}

export interface PortfolioGoalInput {
  goalId: string;
  goalName: string;
  priorityRank: number;
  remainingPaise: MoneyPaise;
  remainingDays: number;
}

export interface PortfolioGoalAllocation {
  goalId: string;
  goalName: string;
  priorityRank: number;
  requiredDailyPaise: MoneyPaise;
  waterfallAllocatedDailyPaise: MoneyPaise;
  weightedAllocatedDailyPaise: MoneyPaise;
  waterfallFeasibility: FeasibilityStatus;
  weightedFeasibility: FeasibilityStatus;
}

/**
 * Multi-goal portfolio allocator: budgets a single shared affordable daily ceiling across ALL active goals
 * simultaneously so users never double-promise the same surplus to multiple goals.
 */
export function evaluatePortfolioAffordability(
  sharedAffordableDailyPaise: MoneyPaise,
  goals: PortfolioGoalInput[],
): {
  totalRequiredDailyPaise: MoneyPaise;
  sharedAffordableDailyPaise: MoneyPaise;
  portfolioGapDailyPaise: MoneyPaise;
  isPortfolioFeasible: boolean;
  allocations: PortfolioGoalAllocation[];
} {
  assertNonNegativePaise(sharedAffordableDailyPaise, "sharedAffordableDailyPaise");
  const active = [...goals]
    .filter((g) => g.remainingPaise > 0n && g.remainingDays > 0)
    .sort((a, b) => a.priorityRank - b.priorityRank);

  const reqDailyById = new Map<string, MoneyPaise>();
  let totalReq = 0n;
  for (const g of active) {
    // Match calculateDynamicTarget() half-even rounding so /dashboard, /goals, and /analytics always agree to the paise.
    const req = divideRoundHalfEven(g.remainingPaise, BigInt(g.remainingDays));
    reqDailyById.set(g.goalId, req);
    totalReq += req;
  }

  // 1) Waterfall priority fill
  const wf = priorityFill(
    sharedAffordableDailyPaise,
    active.map((g) => ({
      categoryId: g.goalId,
      categoryName: g.goalName,
      priorityRank: g.priorityRank,
      remainingNeedPaise: reqDailyById.get(g.goalId) ?? 0n,
    })),
  );
  const wfMap = new Map(wf.map((item) => [item.categoryId, item.allocatedPaise]));

  // 2) Urgency x Priority weighted split (guaranteed sum <= sharedAffordableDailyPaise)
  const weights = active.map((g) => {
    const priorityWeight = Math.max(1, 11 - Math.min(10, g.priorityRank));
    const req = Number(reqDailyById.get(g.goalId) ?? 0n);
    return Math.max(1, req * priorityWeight);
  });
  const totalWeight = weights.reduce((a, b) => a + b, 0);
  let remainingWeighted = sharedAffordableDailyPaise;
  const weightedMap = new Map<string, MoneyPaise>();
  active.forEach((g, idx) => {
    if (totalWeight <= 0) {
      weightedMap.set(g.goalId, 0n);
      return;
    }
    const share =
      idx === active.length - 1
        ? remainingWeighted
        : divideRoundHalfEven(sharedAffordableDailyPaise * BigInt(Math.round(weights[idx])), BigInt(Math.round(totalWeight)));
    const bounded = share < remainingWeighted ? share : remainingWeighted;
    remainingWeighted -= bounded;
    weightedMap.set(g.goalId, bounded);
  });

  const statusFor = (req: MoneyPaise, alloc: MoneyPaise): FeasibilityStatus => {
    if (req === 0n) return "COMPLETED";
    if (alloc >= req) return "FEASIBLE";
    if (alloc === 0n) return "INFEASIBLE";
    return "AT_RISK";
  };

  return {
    totalRequiredDailyPaise: totalReq,
    sharedAffordableDailyPaise,
    portfolioGapDailyPaise: totalReq > sharedAffordableDailyPaise ? totalReq - sharedAffordableDailyPaise : 0n,
    isPortfolioFeasible: totalReq <= sharedAffordableDailyPaise,
    allocations: active.map((g) => {
      const req = reqDailyById.get(g.goalId) ?? 0n;
      const wfAlloc = wfMap.get(g.goalId) ?? 0n;
      const wtAlloc = weightedMap.get(g.goalId) ?? 0n;
      return {
        goalId: g.goalId,
        goalName: g.goalName,
        priorityRank: g.priorityRank,
        requiredDailyPaise: req,
        waterfallAllocatedDailyPaise: wfAlloc,
        weightedAllocatedDailyPaise: wtAlloc,
        waterfallFeasibility: statusFor(req, wfAlloc),
        weightedFeasibility: statusFor(req, wtAlloc),
      };
    }),
  };
}

export interface SinkingFundProjection {
  projectionOnly: true;
  nominalTargetPaise: MoneyPaise;
  inflationAdjustedTargetPaise: MoneyPaise;
  days: number;
  annualInflationPct: number;
  annualReturnPct: number;
  estimatedDailyContributionPaise: MoneyPaise;
  estimatedMonthlyContributionPaise: MoneyPaise;
  estimatedYieldEarnedPaise: MoneyPaise;
}

/**
 * Optional planning-only yield & inflation sinking-fund model for long-term goals (> 6–12 months).
 * Never mutates the nominal integer-paise ledger.
 */
export function projectSinkingFundTarget(params: {
  nominalTargetPaise: MoneyPaise;
  days: number;
  annualInflationPct?: number;
  annualReturnPct?: number;
}): SinkingFundProjection {
  assertNonNegativePaise(params.nominalTargetPaise, "nominalTargetPaise");
  const days = Math.max(1, Math.floor(params.days));
  const inf = Math.max(0, Math.min(25, params.annualInflationPct ?? 6));
  const ret = Math.max(0, Math.min(25, params.annualReturnPct ?? 6.5));
  const years = days / 365;
  const nominalNum = Number(params.nominalTargetPaise);
  const realTargetNum = nominalNum * Math.pow(1 + inf / 100, years);

  let dailyContribNum: number;
  if (ret === 0) {
    dailyContribNum = realTargetNum / days;
  } else {
    const rDaily = Math.pow(1 + ret / 100, 1 / 365) - 1;
    dailyContribNum = (realTargetNum * rDaily) / (Math.pow(1 + rDaily, days) - 1);
  }

  const realTargetPaise = BigInt(Math.round(realTargetNum));
  const dailyPaise = BigInt(Math.max(0, Math.round(dailyContribNum)));
  const totalContribPaise = dailyPaise * BigInt(days);
  const yieldEarned = realTargetPaise > totalContribPaise ? realTargetPaise - totalContribPaise : 0n;

  return {
    projectionOnly: true,
    nominalTargetPaise: params.nominalTargetPaise,
    inflationAdjustedTargetPaise: realTargetPaise,
    days,
    annualInflationPct: inf,
    annualReturnPct: ret,
    estimatedDailyContributionPaise: dailyPaise,
    estimatedMonthlyContributionPaise: dailyPaise * 30n,
    estimatedYieldEarnedPaise: yieldEarned,
  };
}

export interface RecoveryOption {
  option: "KEEP_DEADLINE_INCREASE_TARGET" | "EXTEND_DEADLINE";
  proposedDays: number;
  proposedDailyPaise: MoneyPaise;
  affordableDailyPaise: MoneyPaise;
  remainingDailyGapPaise: MoneyPaise;
  feasibleWithinSurplus: boolean;
}

/**
 * ADV-04 (Section 4.3.10): Recovery Mode Options A & B.
 */
export function computeRecoveryOptions(
  remainingPaise: MoneyPaise,
  remainingDays: number,
  affordableDailyPaise: MoneyPaise,
): RecoveryOption[] {
  const reality = checkGoalReality(remainingPaise, remainingDays, affordableDailyPaise);
  const options: RecoveryOption[] = [];

  if (remainingDays > 0) {
    const req = divideRoundHalfEven(remainingPaise, BigInt(remainingDays));
    const gap = req > affordableDailyPaise ? req - affordableDailyPaise : 0n;
    options.push({
      option: "KEEP_DEADLINE_INCREASE_TARGET",
      proposedDays: remainingDays,
      proposedDailyPaise: req,
      affordableDailyPaise,
      remainingDailyGapPaise: gap,
      feasibleWithinSurplus: gap === 0n,
    });
  }

  const extDays = reality.suggestedTotalDays ?? Math.max(remainingDays + 15, 30);
  if (remainingDays <= 0 || extDays !== remainingDays || !reality.isRealisticAtCurrentPace) {
    const extReq = extDays > 0 ? divideRoundHalfEven(remainingPaise, BigInt(extDays)) : remainingPaise;
    const extGap = extReq > affordableDailyPaise ? extReq - affordableDailyPaise : 0n;
    options.push({
      option: "EXTEND_DEADLINE",
      proposedDays: extDays,
      proposedDailyPaise: extReq,
      affordableDailyPaise,
      remainingDailyGapPaise: extGap,
      feasibleWithinSurplus: extGap === 0n,
    });
  }

  return options;
}
