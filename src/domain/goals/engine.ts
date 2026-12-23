import {
  assertNonNegativePaise,
  distributeRemainderPaise,
  divideRoundHalfEven,
  MoneyPaise,
} from "../money/money";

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
  requiredDailyPaiseOrNull: MoneyPaise | null;
  overdueShortfallPaise: MoneyPaise;
  completed: boolean;
  deadlinePassed: boolean;
  statusSummary: string;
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
      requiredDailyPaiseOrNull: 0n,
      overdueShortfallPaise: 0n,
      completed: true,
      deadlinePassed: false,
      statusSummary: "Goal completed",
    };
  }

  if (remainingDays <= 0) {
    return {
      remainingPaise,
      remainingDays: 0,
      requiredDailyPaise: 0n,
      requiredDailyPaiseOrNull: null,
      overdueShortfallPaise: remainingPaise,
      completed: false,
      deadlinePassed: true,
      statusSummary: "Deadline passed — shortfall pending review",
    };
  }

  const requiredDailyPaise = divideRoundHalfEven(remainingPaise, BigInt(remainingDays));
  return {
    remainingPaise,
    remainingDays,
    requiredDailyPaise,
    requiredDailyPaiseOrNull: requiredDailyPaise,
    overdueShortfallPaise: 0n,
    completed: false,
    deadlinePassed: false,
    statusSummary: "Active daily pace calculated",
  };
}

/**
 * Exact remainder-safe daily saving schedule whose sum strictly equals remainingPaise.
 */
export function buildExactDailySchedule(remainingPaise: MoneyPaise, remainingDays: number): MoneyPaise[] {
  assertNonNegativePaise(remainingPaise, "remainingPaise");
  if (remainingPaise === 0n || remainingDays <= 0) return [];
  return distributeRemainderPaise(remainingPaise, remainingDays);
}

export interface StreakSummary {
  currentStreakDays: number;
  longestStreakDays: number;
  graceDaysUsed: number;
  graceDaysRemaining: number;
  savedDaysCount: number;
  missedDaysCount: number;
  pausedDaysCount: number;
}

/**
 * Calculates daily savings streaks with configurable grace/rest days (e.g., for gig/delivery workers).
 */
export function evaluateStreakAndGraceDays(
  orderedDayStatuses: Array<{ date: string; status: CalendarDayStatus }>,
  graceDaysBudget = 2,
): StreakSummary {
  const sorted = [...orderedDayStatuses].sort((a, b) => a.date.localeCompare(b.date));
  let longest = 0;
  let running = 0;
  let graceUsed = 0;
  let savedDaysCount = 0;
  let missedDaysCount = 0;
  let pausedDaysCount = 0;

  for (const day of sorted) {
    if (day.status === "UPCOMING") continue;
    if (day.status === "SAVED" || day.status === "ABOVE_TARGET" || day.status === "COMPLETED") {
      savedDaysCount++;
      running++;
      if (running > longest) longest = running;
    } else if (day.status === "PAUSED") {
      pausedDaysCount++;
      // Paused days do not break streak
    } else if (day.status === "PARTIALLY_SAVED") {
      savedDaysCount++;
      running++;
      if (running > longest) longest = running;
    } else if (day.status === "MISSED") {
      missedDaysCount++;
      if (graceUsed < graceDaysBudget && running > 0) {
        graceUsed++;
      } else {
        running = 0;
      }
    }
  }

  return {
    currentStreakDays: running,
    longestStreakDays: longest,
    graceDaysUsed: graceUsed,
    graceDaysRemaining: Math.max(0, graceDaysBudget - graceUsed),
    savedDaysCount,
    missedDaysCount,
    pausedDaysCount,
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
