import { assertNonNegativePaise, type MoneyPaise } from "../money/money";
import { addIsoDays } from "../transactions/engine";

export interface DailySuggestionObligation {
  id: string;
  label: string;
  amountPaise: MoneyPaise;
  dueDate: string;
  linkedBillId?: string | null;
  kind: "ESSENTIAL" | "BILL_COMMITMENT" | "BUFFER";
}

export interface DailySavingsSuggestionInput {
  suggestionDate: string; // YYYY-MM-DD
  planningPeriodDays: number;
  daysRemainingInclToday?: number;
  availableCashPaise: MoneyPaise; // may be negative if overdrawn
  upcomingEssentialsPaise: MoneyPaise;
  obligations: DailySuggestionObligation[];
  bufferPaise: MoneyPaise;
}

export interface DailySavingsSuggestionResult {
  suggestionDate: string;
  planningPeriodDays: number;
  periodEndDate: string;
  daysRemainingInclToday: number;
  availableCashPaise: MoneyPaise;
  protectedEssentialsPaise: MoneyPaise;
  unpaidCommitmentsPaise: MoneyPaise;
  bufferPaise: MoneyPaise;
  freeCashBeforeDivisionPaise: MoneyPaise; // unallocated remainder >= 0
  suggestedDailyPaise: MoneyPaise; // floor to integer paise, >= 0
  deduplicatedObligations: DailySuggestionObligation[];
  assumptions: string[];
}

/**
 * Integration Brief v1 formula:
 * - Protects upcoming essentials, unpaid commitments (deduplicating linked obligations), and user buffer.
 * - Counts linked bills once (by linkedBillId ?? id).
 * - Divides positive remainder by days left including today, ROUNDING DOWN to integer paise.
 * - Allows ₹0 cleanly (never negative, never moves money).
 */
export function calculateDailySavingsSuggestion(
  input: DailySavingsSuggestionInput,
): DailySavingsSuggestionResult {
  assertNonNegativePaise(input.upcomingEssentialsPaise, "upcomingEssentialsPaise");
  assertNonNegativePaise(input.bufferPaise, "bufferPaise");
  if (!Number.isInteger(input.planningPeriodDays) || input.planningPeriodDays <= 0) {
    throw new Error("planningPeriodDays must be a positive integer");
  }
  const daysRemaining =
    input.daysRemainingInclToday !== undefined
      ? Math.max(1, Math.floor(input.daysRemainingInclToday))
      : input.planningPeriodDays;

  const periodEndDate = addIsoDays(input.suggestionDate, input.planningPeriodDays - 1);

  // Deduplicate linked obligations so a bill linked to a goal/essential is counted once
  const seenKeys = new Set<string>();
  const deduped: DailySuggestionObligation[] = [];
  let unpaidCommitmentsPaise = 0n;
  for (const ob of input.obligations) {
    assertNonNegativePaise(ob.amountPaise, `obligation(${ob.id})`);
    const key = ob.linkedBillId ? `bill:${ob.linkedBillId}` : `id:${ob.id}`;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    deduped.push(ob);
    unpaidCommitmentsPaise += ob.amountPaise;
  }

  const protectedTotal = input.upcomingEssentialsPaise + unpaidCommitmentsPaise + input.bufferPaise;
  const freeCashBeforeDivisionPaise =
    input.availableCashPaise > protectedTotal ? input.availableCashPaise - protectedTotal : 0n;

  // Floor division to integer paise (BigInt division truncates toward zero; numerator >= 0)
  const suggestedDailyPaise = freeCashBeforeDivisionPaise / BigInt(daysRemaining);

  const assumptions = [
    `Planning horizon: ${input.planningPeriodDays} day(s) (${input.suggestionDate} to ${periodEndDate}), ${daysRemaining} day(s) remaining including today.`,
    "Linked bills and goal commitments are counted once.",
    "Positive remainder is divided by remaining days (including today) and rounded down to integer paise.",
    "Suggestion is advisory only and never moves money.",
  ];

  return {
    suggestionDate: input.suggestionDate,
    planningPeriodDays: input.planningPeriodDays,
    periodEndDate,
    daysRemainingInclToday: daysRemaining,
    availableCashPaise: input.availableCashPaise,
    protectedEssentialsPaise: input.upcomingEssentialsPaise,
    unpaidCommitmentsPaise,
    bufferPaise: input.bufferPaise,
    freeCashBeforeDivisionPaise,
    suggestedDailyPaise,
    deduplicatedObligations: deduped,
    assumptions,
  };
}
