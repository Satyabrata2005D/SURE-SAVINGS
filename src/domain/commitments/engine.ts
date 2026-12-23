import { assertNonNegativePaise, assertPositivePaise, divideRoundHalfEven, MoneyPaise } from "../money/money";
import { calculateDynamicTarget } from "../goals/engine";

export type WithdrawalStatus =
  | "SUBMITTED"
  | "COOLING_OFF"
  | "UNDER_REVIEW"
  | "DUAL_APPROVAL_PENDING"
  | "APPROVED"
  | "PROCESSING"
  | "COMPLETED"
  | "REJECTED"
  | "CANCELLED"
  | "SLA_ESCALATED"
  | "FAILED";

export interface UnlockImpactPreviewInput {
  goalTargetPaise: MoneyPaise;
  currentProtectedVerifiedPaise: MoneyPaise;
  otherEligibleProgressPaise: MoneyPaise;
  requestedUnlockPaise: MoneyPaise;
  remainingDays: number;
  coolingOffSeconds: number;
  isMedicalEmergency: boolean;
  affordableDailyPaise: MoneyPaise;
}

export interface UnlockImpactPreviewResult {
  currentProtectedPaise: MoneyPaise;
  requestedPaise: MoneyPaise;
  remainingProtectedPaise: MoneyPaise;
  revisedTargetRequiredDailyPaise: MoneyPaise;
  priorDailyTargetPaise: MoneyPaise;
  dailyIncreasePaise: MoneyPaise;
  revisedDaysAtAffordablePace: number | null;
  coolingOffRequiredSeconds: number;
  expeditedEmergencyRoute: boolean;
  slaBusinessDays: number;
  canProceed: boolean;
  rejectionReason?: string;
}

/**
 * ADV-05 (Section 7.8): Think-Before-Unlock Simulator.
 * Never alters balances; computes exact target and timeline impact of early unlock.
 */
export function calculateUnlockImpactPreview(
  input: UnlockImpactPreviewInput,
): UnlockImpactPreviewResult {
  assertNonNegativePaise(input.goalTargetPaise, "goalTargetPaise");
  assertNonNegativePaise(input.currentProtectedVerifiedPaise, "currentProtectedVerifiedPaise");
  assertNonNegativePaise(input.otherEligibleProgressPaise, "otherEligibleProgressPaise");
  assertPositivePaise(input.requestedUnlockPaise, "requestedUnlockPaise");

  if (input.requestedUnlockPaise > input.currentProtectedVerifiedPaise) {
    return {
      currentProtectedPaise: input.currentProtectedVerifiedPaise,
      requestedPaise: input.requestedUnlockPaise,
      remainingProtectedPaise: input.currentProtectedVerifiedPaise,
      revisedTargetRequiredDailyPaise: 0n,
      priorDailyTargetPaise: 0n,
      dailyIncreasePaise: 0n,
      revisedDaysAtAffordablePace: null,
      coolingOffRequiredSeconds: input.isMedicalEmergency ? 0 : input.coolingOffSeconds,
      expeditedEmergencyRoute: input.isMedicalEmergency,
      slaBusinessDays: 3,
      canProceed: false,
      rejectionReason: "Requested unlock exceeds available protected verified balance.",
    };
  }

  const remainingProtectedPaise = input.currentProtectedVerifiedPaise - input.requestedUnlockPaise;
  const priorEligible = input.currentProtectedVerifiedPaise + input.otherEligibleProgressPaise;
  const revisedEligible = remainingProtectedPaise + input.otherEligibleProgressPaise;

  const priorTarget = calculateDynamicTarget(input.goalTargetPaise, priorEligible, input.remainingDays);
  const revisedTarget = calculateDynamicTarget(
    input.goalTargetPaise,
    revisedEligible,
    input.remainingDays,
  );

  const dailyIncreasePaise =
    revisedTarget.requiredDailyPaise > priorTarget.requiredDailyPaise
      ? revisedTarget.requiredDailyPaise - priorTarget.requiredDailyPaise
      : 0n;

  let revisedDaysAtAffordablePace: number | null = null;
  if (revisedTarget.remainingPaise === 0n) {
    revisedDaysAtAffordablePace = 0;
  } else if (input.affordableDailyPaise > 0n) {
    const needed =
      (revisedTarget.remainingPaise + input.affordableDailyPaise - 1n) / input.affordableDailyPaise;
    revisedDaysAtAffordablePace = needed > 36_500n ? 36_500 : Number(needed);
  }

  return {
    currentProtectedPaise: input.currentProtectedVerifiedPaise,
    requestedPaise: input.requestedUnlockPaise,
    remainingProtectedPaise,
    revisedTargetRequiredDailyPaise: revisedTarget.requiredDailyPaise,
    priorDailyTargetPaise: priorTarget.requiredDailyPaise,
    dailyIncreasePaise,
    revisedDaysAtAffordablePace,
    coolingOffRequiredSeconds: input.isMedicalEmergency ? 0 : input.coolingOffSeconds,
    expeditedEmergencyRoute: input.isMedicalEmergency,
    slaBusinessDays: 3,
    canProceed: true,
  };
}

/**
 * Q-05 / Section 4.8: Withdrawal state transition guard & dual-approval SoD checks.
 */
const ALLOWED_TRANSITIONS: Record<WithdrawalStatus, WithdrawalStatus[]> = {
  SUBMITTED: ["COOLING_OFF", "UNDER_REVIEW", "CANCELLED"],
  COOLING_OFF: ["UNDER_REVIEW", "CANCELLED", "SLA_ESCALATED"],
  UNDER_REVIEW: ["DUAL_APPROVAL_PENDING", "REJECTED", "CANCELLED", "SLA_ESCALATED"],
  DUAL_APPROVAL_PENDING: ["APPROVED", "REJECTED", "SLA_ESCALATED"],
  APPROVED: ["PROCESSING", "CANCELLED", "SLA_ESCALATED"],
  PROCESSING: ["COMPLETED", "FAILED", "SLA_ESCALATED"],
  FAILED: ["PROCESSING", "SLA_ESCALATED"],
  SLA_ESCALATED: ["UNDER_REVIEW", "DUAL_APPROVAL_PENDING", "APPROVED", "REJECTED", "PROCESSING"],
  COMPLETED: [],
  REJECTED: [],
  CANCELLED: [],
};

export function assertValidWithdrawalTransition(
  current: WithdrawalStatus,
  next: WithdrawalStatus,
): void {
  if (!ALLOWED_TRANSITIONS[current].includes(next)) {
    throw new Error(`INVALID_STATE_TRANSITION: Cannot transition withdrawal from ${current} to ${next}`);
  }
}

export function validateDualApprovalDistinctness(params: {
  firstApproverId: string;
  secondApproverId: string;
  requestingUserId: string;
}): void {
  if (params.firstApproverId === params.secondApproverId) {
    throw new Error("SAME_APPROVER: Second approval must be performed by a distinct administrator");
  }
  if (
    params.firstApproverId === params.requestingUserId ||
    params.secondApproverId === params.requestingUserId
  ) {
    throw new Error("SELF_APPROVAL_FORBIDDEN: Approver cannot approve their own customer request");
  }
}

// Fixed-date national bank holidays in India (MM-DD) for IST SLA calculations
export const INDIAN_NATIONAL_HOLIDAYS_MM_DD = new Set([
  "01-26", // Republic Day
  "05-01", // Labour / May Day (state/bank holiday across many regions)
  "08-15", // Independence Day
  "10-02", // Gandhi Jayanti
  "12-25", // Christmas
]);

/**
 * Add N business days in Asia/Kolkata (IST), skipping weekends and national bank holidays.
 */
export function addBusinessDaysIst(
  from: Date,
  businessDays: number,
  extraIsoHolidays: string[] = [],
): Date {
  const extra = new Set(extraIsoHolidays);
  const istFormatter = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" });
  const weekdayFormatter = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Kolkata", weekday: "short" });
  const result = new Date(from.getTime());
  let added = 0;
  while (added < businessDays) {
    result.setTime(result.getTime() + 86_400_000);
    const iso = istFormatter.format(result); // YYYY-MM-DD in IST
    const mmdd = iso.slice(5);
    const weekday = weekdayFormatter.format(result);
    const isWeekend = weekday === "Sat" || weekday === "Sun";
    if (!isWeekend && !INDIAN_NATIONAL_HOLIDAYS_MM_DD.has(mmdd) && !extra.has(iso)) {
      added++;
    }
  }
  return result;
}

/**
 * Add N business days (now delegates to IST + Indian holiday aware calculator for Q-05 SLA deadlines).
 */
export function addBusinessDaysUtc(from: Date, businessDays: number): Date {
  return addBusinessDaysIst(from, businessDays);
}

export function evaluateWithdrawalCompletionRate(
  approvedCount: bigint,
  totalRequests: bigint,
): bigint {
  if (totalRequests === 0n) return 0n;
  return divideRoundHalfEven(approvedCount * 10_000n, totalRequests);
}
