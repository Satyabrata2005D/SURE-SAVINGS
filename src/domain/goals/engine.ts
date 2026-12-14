import { assertNonNegativePaise, divideRoundHalfEven, MoneyPaise } from "../money/money";

export type CalendarDayStatus =
  | "UPCOMING"
  | "SAVED"
  | "PARTIALLY_SAVED"
  | "ABOVE_TARGET"
  | "MISSED"
  | "PAUSED"
  | "COMPLETED";

export type GoalTermOutcome =
  | "COMPLETED"
  | "SHORTFALL_REVIEW"
  | "EXTENSION_OFFERED"
  | "EXTENDED"
  | "RELEASE_REQUESTED"
  | "CLOSED_PARTIAL";

export interface DynamicTargetResult {
  remainingPaise: MoneyPaise;
  remainingDays: number;
  requiredDailyPaise: MoneyPaise;
  completed: boolean;
  deadlinePassed: boolean;
}

/**
 * Section 4.3.3: Dynamic Daily Target Engine.
 * INV-05/06: Distinguishes eligible progress by explicit goal policy;
 * never invents savings or silently modifies deadlines.
 */
export function calculateDynamicTarget(
  targetPaise: MoneyPaise,
  eligibleSavingsPaise: MoneyPaise,
  remainingDays: number,
): DynamicTargetResult {
  assertNonNegativePaise(targetPaise, "targetPaise");
  assertNonNegativePaise(eligibleSavingsPaise, "eligibleSavingsPaise");

  const remainingPaise =
    targetPaise > eligibleSavingsPaise ? targetPaise - eligibleSavingsPaise : 0n;

  if (remainingPaise === 0n) {
    return {
      remainingPaise: 0n,
      remainingDays: Math.max(0, remainingDays),
      requiredDailyPaise: 0n,
      completed: true,
      deadlinePassed: false,
    };
  }

  if (remainingDays <= 0) {
    return {
      remainingPaise,
      remainingDays: 0,
      requiredDailyPaise: 0n,
      completed: false,
      deadlinePassed: true,
    };
  }

  return {
    remainingPaise,
    remainingDays,
    requiredDailyPaise: divideRoundHalfEven(remainingPaise, BigInt(remainingDays)),
    completed: false,
    deadlinePassed: false,
  };
}

/**
 * Section 4.7: Calendar day status transition helper.
 */
export function resolveCalendarDayStatus(params: {
  goalCompleted: boolean;
  goalPaused: boolean;
  isPastOrEndedLocalDay: boolean;
  isFutureLocalDay: boolean;
  recordedEligiblePaise: MoneyPaise;
  dailyTargetPaise: MoneyPaise;
}): CalendarDayStatus {
  if (params.goalCompleted) return "COMPLETED";
  if (params.goalPaused) return "PAUSED";

  const recorded = assertNonNegativePaise(params.recordedEligiblePaise, "recordedEligiblePaise");
  const target = assertNonNegativePaise(params.dailyTargetPaise, "dailyTargetPaise");

  if (recorded > 0n) {
    if (recorded > target && target > 0n) return "ABOVE_TARGET";
    if (recorded >= target) return "SAVED";
    return "PARTIALLY_SAVED";
  }

  if (params.isFutureLocalDay) return "UPCOMING";
  if (params.isPastOrEndedLocalDay) return "MISSED";
  return "UPCOMING";
}

/**
 * Q-04 (ADR-09): Deterministic end-of-term evaluation on Day Y.
 */
export function evaluateGoalTermOnFinalDate(params: {
  targetPaise: MoneyPaise;
  eligibleProgressPaise: MoneyPaise;
  verifiedDepositedPaise: MoneyPaise;
  daysRemaining: number;
}): {
  outcome: GoalTermOutcome;
  remainingShortfallPaise: MoneyPaise;
  eligibleForReleasePaise: MoneyPaise;
  requiresCustomerChoice: boolean;
} {
  const remaining =
    params.targetPaise > params.eligibleProgressPaise
      ? params.targetPaise - params.eligibleProgressPaise
      : 0n;

  if (remaining === 0n) {
    return {
      outcome: "COMPLETED",
      remainingShortfallPaise: 0n,
      eligibleForReleasePaise: params.verifiedDepositedPaise,
      requiresCustomerChoice: false,
    };
  }

  if (params.daysRemaining <= 0) {
    return {
      outcome: "SHORTFALL_REVIEW",
      remainingShortfallPaise: remaining,
      eligibleForReleasePaise: params.verifiedDepositedPaise,
      requiresCustomerChoice: true,
    };
  }

  return {
    outcome: "EXTENSION_OFFERED",
    remainingShortfallPaise: remaining,
    eligibleForReleasePaise: params.verifiedDepositedPaise,
    requiresCustomerChoice: true,
  };
}
