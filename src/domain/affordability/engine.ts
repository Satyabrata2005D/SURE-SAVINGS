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
export const CALCULATION_POLICY_VERSION = 1;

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

  // Server-enforced policy rate: ignore arbitrary client overrides that exceed policy ceiling.
  const rateBps = input.savingRateBasisPoints ?? POLICY_SAVING_RATE_BPS;
  if (rateBps !== POLICY_SAVING_RATE_BPS) {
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
  affordableDailyPaise: MoneyPaise;
  dailyGapPaise: MoneyPaise;
  suggestedTotalDays: number | null;
  additionalDaysNeeded: number | null;
  canAchieveWithCurrentSurplus: boolean;
}

/**
 * ADV-03 (Section 4.3.9): Goal Reality Check.
 * Finds smallest D' >= remainingDays where divideRoundHalfEven(R, D') <= T_affordable (or R / D' <= T_affordable).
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
      affordableDailyPaise,
      dailyGapPaise: 0n,
      suggestedTotalDays: remainingDays,
      additionalDaysNeeded: 0,
      canAchieveWithCurrentSurplus: true,
    };
  }

  const requiredDailyPaise =
    remainingDays > 0 ? divideRoundHalfEven(remainingPaise, BigInt(remainingDays)) : remainingPaise;
  const dailyGapPaise =
    requiredDailyPaise > affordableDailyPaise ? requiredDailyPaise - affordableDailyPaise : 0n;

  if (affordableDailyPaise <= 0n) {
    return {
      isRealisticAtCurrentPace: false,
      requiredDailyPaise,
      affordableDailyPaise: 0n,
      dailyGapPaise,
      suggestedTotalDays: null,
      additionalDaysNeeded: null,
      canAchieveWithCurrentSurplus: false,
    };
  }

  if (remainingDays > 0 && requiredDailyPaise <= affordableDailyPaise) {
    return {
      isRealisticAtCurrentPace: true,
      requiredDailyPaise,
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
    affordableDailyPaise,
    dailyGapPaise,
    suggestedTotalDays,
    additionalDaysNeeded: Math.max(0, suggestedTotalDays - Math.max(0, remainingDays)),
    canAchieveWithCurrentSurplus: exactDays <= 36_500n,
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

  return options;
}
