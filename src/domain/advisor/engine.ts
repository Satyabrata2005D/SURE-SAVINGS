import { formatInrPaise, type MoneyPaise } from "../money/money";

export interface AdvisorSnapshot {
  suggestionDate: string;
  planningPeriodDays: number;
  daysRemainingInclToday: number;
  availableCashPaise: MoneyPaise;
  protectedEssentialsPaise: MoneyPaise;
  unpaidCommitmentsPaise: MoneyPaise;
  bufferPaise: MoneyPaise;
  freeCashPaise: MoneyPaise;
  suggestedDailyPaise: MoneyPaise;
  obligations: Array<{ id: string; label: string; amountPaise: MoneyPaise; dueDate: string }>;
}

export interface AdvisorDriver {
  key: string;
  label: string;
  previousPaise: MoneyPaise;
  currentPaise: MoneyPaise;
  deltaDailyImpactPaise: MoneyPaise; // negative = lowered daily suggestion
  relatedRecordIds: string[];
  detail: string;
}

export interface AdvisorDiffExplanation {
  hasEarlierSnapshot: boolean;
  previousDailyPaise: MoneyPaise | null;
  currentDailyPaise: MoneyPaise;
  dailyDifferencePaise: MoneyPaise | null; // current - previous
  horizonDays: number;
  headline: string;
  drivers: AdvisorDriver[]; // sorted largest absolute impact first
  unpaidStillDue: Array<{ id: string; label: string; amountPaise: MoneyPaise; dueDate: string }>;
  practicalOption: string;
  tradeOff: string;
  missingDataQuestion: string | null;
  mathSteps: string[];
}

/**
 * Deterministic snapshot-diff engine for the read-only AI Financial Advisor (#1).
 * - Never invents a reason or initiates a transaction.
 * - Ranks drivers by largest effect first.
 * - Allows ₹0 suggestions without judgement.
 * - Handles missing earlier snapshot cleanly ("change is unknown").
 */
export function explainSuggestionChange(params: {
  previous: AdvisorSnapshot | null;
  current: AdvisorSnapshot;
  missingCashOrEssentials?: boolean;
}): AdvisorDiffExplanation {
  const { previous, current } = params;
  const horizon = BigInt(Math.max(1, current.daysRemainingInclToday));

  const mathSteps: string[] = [
    `Today (${current.suggestionDate}, ${current.daysRemainingInclToday}-day horizon): ` +
      `Available cash ${formatInrPaise(current.availableCashPaise)} − Essentials ${formatInrPaise(current.protectedEssentialsPaise)} − ` +
      `Unpaid bills ${formatInrPaise(current.unpaidCommitmentsPaise)} − Buffer ${formatInrPaise(current.bufferPaise)} = ` +
      `${formatInrPaise(current.freeCashPaise)} unallocated.`,
    `${formatInrPaise(current.freeCashPaise)} ÷ ${current.daysRemainingInclToday} days = ${formatInrPaise(current.suggestedDailyPaise)}/day (rounded down to paise).`,
  ];

  const missingDataQuestion = params.missingCashOrEssentials
    ? "What is your current accessible cash balance so I can verify what you can safely save today?"
    : null;

  if (!previous) {
    return {
      hasEarlierSnapshot: false,
      previousDailyPaise: null,
      currentDailyPaise: current.suggestedDailyPaise,
      dailyDifferencePaise: null,
      horizonDays: current.daysRemainingInclToday,
      headline: `Today's suggestion is ${formatInrPaise(current.suggestedDailyPaise)}/day. No earlier snapshot exists yet, so the change is unknown.`,
      drivers: [],
      unpaidStillDue: current.obligations,
      practicalOption:
        current.suggestedDailyPaise === 0n
          ? "Protect today's cash and keep your streak safe at ₹0 until new receipts arrive."
          : `Set aside up to ${formatInrPaise(current.suggestedDailyPaise)}/day once you confirm it fits your comfort level.`,
      tradeOff:
        current.suggestedDailyPaise === 0n
          ? "Pausing savings today delays flexible goals slightly, but protects essentials and avoids shortfalls."
          : "Saving the full amount keeps goals on pace, while saving less leaves extra breathing room for surprises.",
      missingDataQuestion,
      mathSteps,
    };
  }

  mathSteps.unshift(
    `Earlier (${previous.suggestionDate}, ${previous.daysRemainingInclToday}-day horizon): ` +
      `${formatInrPaise(previous.freeCashPaise)} ÷ ${previous.daysRemainingInclToday} days = ${formatInrPaise(previous.suggestedDailyPaise)}/day.`,
  );

  const dailyDiff = current.suggestedDailyPaise - previous.suggestedDailyPaise;
  const drivers: AdvisorDriver[] = [];

  // Identify newly added or changed bills
  const prevObMap = new Map(previous.obligations.map((o) => [o.id, o]));
  const addedOrRaisedBills: string[] = [];
  for (const ob of current.obligations) {
    const prev = prevObMap.get(ob.id);
    if (!prev) {
      addedOrRaisedBills.push(`${ob.label} (${formatInrPaise(ob.amountPaise)})`);
    } else if (ob.amountPaise > prev.amountPaise) {
      addedOrRaisedBills.push(`${ob.label} (+${formatInrPaise(ob.amountPaise - prev.amountPaise)})`);
    }
  }

  const cashDelta = current.availableCashPaise - previous.availableCashPaise;
  if (cashDelta !== 0n) {
    drivers.push({
      key: "available_cash",
      label: cashDelta > 0n ? "Available cash rose" : "Available cash dropped",
      previousPaise: previous.availableCashPaise,
      currentPaise: current.availableCashPaise,
      deltaDailyImpactPaise: cashDelta / horizon,
      relatedRecordIds: [],
      detail: `Cash moved from ${formatInrPaise(previous.availableCashPaise)} to ${formatInrPaise(current.availableCashPaise)}.`,
    });
  }

  const billDelta = current.unpaidCommitmentsPaise - previous.unpaidCommitmentsPaise;
  if (billDelta !== 0n) {
    const addedIds = current.obligations.filter((o) => !prevObMap.has(o.id)).map((o) => o.id);
    drivers.push({
      key: "unpaid_commitments",
      label: billDelta > 0n ? "Unpaid bills increased" : "Unpaid bills reduced",
      previousPaise: previous.unpaidCommitmentsPaise,
      currentPaise: current.unpaidCommitmentsPaise,
      deltaDailyImpactPaise: -billDelta / horizon,
      relatedRecordIds: addedIds,
      detail:
        addedOrRaisedBills.length > 0
          ? `Added/updated: ${addedOrRaisedBills.join(", ")}.`
          : `Unpaid commitments changed from ${formatInrPaise(previous.unpaidCommitmentsPaise)} to ${formatInrPaise(current.unpaidCommitmentsPaise)}.`,
    });
  }

  const essDelta = current.protectedEssentialsPaise - previous.protectedEssentialsPaise;
  if (essDelta !== 0n) {
    drivers.push({
      key: "essentials",
      label: essDelta > 0n ? "Protected essentials increased" : "Protected essentials decreased",
      previousPaise: previous.protectedEssentialsPaise,
      currentPaise: current.protectedEssentialsPaise,
      deltaDailyImpactPaise: -essDelta / horizon,
      relatedRecordIds: [],
      detail: `Protected essentials moved from ${formatInrPaise(previous.protectedEssentialsPaise)} to ${formatInrPaise(current.protectedEssentialsPaise)}.`,
    });
  }

  const bufDelta = current.bufferPaise - previous.bufferPaise;
  if (bufDelta !== 0n) {
    drivers.push({
      key: "buffer",
      label: bufDelta > 0n ? "Safety buffer raised" : "Safety buffer lowered",
      previousPaise: previous.bufferPaise,
      currentPaise: current.bufferPaise,
      deltaDailyImpactPaise: -bufDelta / horizon,
      relatedRecordIds: [],
      detail: `Buffer moved from ${formatInrPaise(previous.bufferPaise)} to ${formatInrPaise(current.bufferPaise)}.`,
    });
  }

  // Sort by largest absolute daily impact first
  drivers.sort((a, b) => {
    const absA = a.deltaDailyImpactPaise < 0n ? -a.deltaDailyImpactPaise : a.deltaDailyImpactPaise;
    const absB = b.deltaDailyImpactPaise < 0n ? -b.deltaDailyImpactPaise : b.deltaDailyImpactPaise;
    return absB > absA ? 1 : absB < absA ? -1 : 0;
  });

  const absDiff = dailyDiff < 0n ? -dailyDiff : dailyDiff;
  let headline: string;
  if (dailyDiff === 0n) {
    headline = `Your daily savings suggestion stayed at ${formatInrPaise(current.suggestedDailyPaise)}/day.`;
  } else if (dailyDiff < 0n) {
    const billNote = addedOrRaisedBills.length > 0 ? ` after ${addedOrRaisedBills.join(", ")}` : "";
    headline = `Your daily suggestion changed from ${formatInrPaise(previous.suggestedDailyPaise)} to ${formatInrPaise(current.suggestedDailyPaise)}/day (−${formatInrPaise(absDiff)}/day)${billNote}.`;
  } else {
    headline = `Your daily suggestion rose from ${formatInrPaise(previous.suggestedDailyPaise)} to ${formatInrPaise(current.suggestedDailyPaise)}/day (+${formatInrPaise(absDiff)}/day).`;
  }

  mathSteps.push(
    `Daily difference: ${formatInrPaise(current.suggestedDailyPaise)} − ${formatInrPaise(previous.suggestedDailyPaise)} = ${dailyDiff >= 0n ? "+" : "−"}${formatInrPaise(absDiff)}/day.`,
  );

  const practicalOption =
    current.suggestedDailyPaise === 0n
      ? "Keep today's target at ₹0 — your flexible streak stays protected while essentials come first."
      : `Lower today's optional saving to ${formatInrPaise(current.suggestedDailyPaise)}/day or reduce your planning buffer temporarily if cash feels tight.`;

  const tradeOff =
    current.suggestedDailyPaise === 0n
      ? "Saving ₹0 today slows non-urgent goals briefly, but avoids dipping into essential money."
      : "Following the lower amount protects upcoming bills, though flexible goals will take slightly longer to finish.";

  return {
    hasEarlierSnapshot: true,
    previousDailyPaise: previous.suggestedDailyPaise,
    currentDailyPaise: current.suggestedDailyPaise,
    dailyDifferencePaise: dailyDiff,
    horizonDays: current.daysRemainingInclToday,
    headline,
    drivers,
    unpaidStillDue: current.obligations,
    practicalOption,
    tradeOff,
    missingDataQuestion,
    mathSteps,
  };
}
