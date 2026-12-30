import { type MoneyPaise } from "../money/money";
import { getEffectiveTransactions, type LedgerTransaction } from "../transactions/engine";

export interface MonthlyEarningInput {
  workDate: string; // YYYY-MM-DD
  amountEarnedPaise: MoneyPaise;
}

export interface MonthlySuggestionInput {
  suggestionDate: string; // YYYY-MM-DD (one saved recommendation per day)
  suggestedDailyPaise: MoneyPaise;
}

export interface MonthlyReportedSavingInput {
  entryDate: string;
  amountPaise: MoneyPaise;
  confirmedDepositTransactionId?: string | null;
  confirmedAmountPaise?: MoneyPaise; // matched deposit confirming this report
}

export interface MonthlyHealthSnapshot {
  emergencyCoverageDays: number | null;
  netCashFlowBeforeSavingsPaise: MoneyPaise;
}

export interface MonthlyReportData {
  monthKey: string; // YYYY-MM
  isPartialMonth: boolean;
  hasMissingData: boolean;
  missingDataNotes: string[];
  // Six-part summary (kept strictly separate — NEVER adds reported + confirmed!)
  totalEarningsPaise: MoneyPaise; // by workDate
  cashReceivedPaise: MoneyPaise; // by receiptDate (INCOME_RECEIPT)
  grossExpensesPaise: MoneyPaise;
  refundsPaise: MoneyPaise;
  totalExpensesNetPaise: MoneyPaise; // gross + bills - refunds (excl. SAVINGS_TRANSFER)
  netCashFlowBeforeSavingsPaise: MoneyPaise; // cashReceived - totalExpensesNet
  recommendedSavingsPaise: MoneyPaise; // sum of one saved recommendation per day
  reportedSavingsPaise: MoneyPaise; // user reported savings column
  confirmedDepositsPaise: MoneyPaise; // matched confirmed deposits column
  awaitingConfirmationPaise: MoneyPaise; // max(0, reported - confirmed)
  unmatchedConfirmedDepositsPaise: MoneyPaise; // deposits not matched to a report
  categoryBreakdown: Array<{ category: string; netPaise: MoneyPaise }>;
  healthCurrent: MonthlyHealthSnapshot;
  healthPrior: MonthlyHealthSnapshot | null;
  healthChangesText: string[];
}

/**
 * Monthly Financial Report aggregator (source of truth for both UI preview & A4 PDF).
 * - Uses work dates for earnings and receipt dates for cash received.
 * - Subtracts posted refunds from expenses; excludes SAVINGS_TRANSFER.
 * - Sums ONE recommendation per day.
 * - Keeps reportedSavingsPaise and confirmedDepositsPaise strictly separate; NEVER sums them.
 */
export function buildMonthlyReportData(params: {
  monthKey: string; // YYYY-MM
  todayIso: string;
  earnings: MonthlyEarningInput[];
  transactions: LedgerTransaction[];
  dailySuggestions: MonthlySuggestionInput[];
  reportedSavings: MonthlyReportedSavingInput[];
  emergencyCoverageDaysCurrent: number | null;
  priorMonth?: {
    netCashFlowBeforeSavingsPaise: MoneyPaise;
    emergencyCoverageDays: number | null;
  } | null;
}): MonthlyReportData {
  const { monthKey, todayIso } = params;
  const isPartialMonth = monthKey === todayIso.slice(0, 7);
  const inMonth = (iso: string) => iso.slice(0, 7) === monthKey;

  const totalEarningsPaise = params.earnings
    .filter((e) => inMonth(e.workDate))
    .reduce((s, e) => s + e.amountEarnedPaise, 0n);

  const effectiveTx = getEffectiveTransactions(params.transactions).filter((t) => inMonth(t.localDate));

  let cashReceivedPaise = 0n;
  let grossExpensesPaise = 0n;
  let refundsPaise = 0n;
  const catMap = new Map<string, MoneyPaise>();

  for (const tx of effectiveTx) {
    if (tx.transactionType === "INCOME_RECEIPT") {
      cashReceivedPaise += tx.amountPaise;
    } else if (tx.transactionType === "EXPENSE" || tx.transactionType === "BILL_PAYMENT") {
      grossExpensesPaise += tx.amountPaise;
      catMap.set(tx.category, (catMap.get(tx.category) ?? 0n) + tx.amountPaise);
    } else if (tx.transactionType === "REFUND") {
      refundsPaise += tx.amountPaise;
      catMap.set(tx.category, (catMap.get(tx.category) ?? 0n) - tx.amountPaise);
    }
    // SAVINGS_TRANSFER explicitly excluded from expenses and income!
  }

  const totalExpensesNetPaise = grossExpensesPaise - refundsPaise;
  const netCashFlowBeforeSavingsPaise = cashReceivedPaise - totalExpensesNetPaise;

  // One saved recommendation per day (keep latest/last entry per date)
  const recByDate = new Map<string, MoneyPaise>();
  for (const s of params.dailySuggestions) {
    if (inMonth(s.suggestionDate)) {
      recByDate.set(s.suggestionDate, s.suggestedDailyPaise);
    }
  }
  const recommendedSavingsPaise = Array.from(recByDate.values()).reduce((a, b) => a + b, 0n);

  // Separate reported savings & confirmed deposits (never add together!)
  const monthReports = params.reportedSavings.filter((r) => inMonth(r.entryDate));
  const reportedSavingsPaise = monthReports.reduce((s, r) => s + r.amountPaise, 0n);
  const confirmedAgainstReportsPaise = monthReports.reduce(
    (s, r) => s + (r.confirmedAmountPaise ?? 0n),
    0n,
  );
  const awaitingConfirmationPaise =
    reportedSavingsPaise > confirmedAgainstReportsPaise
      ? reportedSavingsPaise - confirmedAgainstReportsPaise
      : 0n;

  // Total posted savings transfer deposits in month
  const matchedTxIds = new Set(
    monthReports.map((r) => r.confirmedDepositTransactionId).filter(Boolean) as string[],
  );
  const unmatchedConfirmedDepositsPaise = effectiveTx
    .filter((t) => t.transactionType === "SAVINGS_TRANSFER" && !matchedTxIds.has(t.id))
    .reduce((s, t) => s + t.amountPaise, 0n);
  const confirmedDepositsPaise = confirmedAgainstReportsPaise;

  const categoryBreakdown = Array.from(catMap.entries())
    .map(([category, netPaise]) => ({ category, netPaise }))
    .sort((a, b) => (b.netPaise > a.netPaise ? 1 : b.netPaise < a.netPaise ? -1 : 0));

  const missingDataNotes: string[] = [];
  if (params.earnings.filter((e) => inMonth(e.workDate)).length === 0 && cashReceivedPaise === 0n) {
    missingDataNotes.push("No earnings or cash receipts recorded for this month.");
  }
  if (params.emergencyCoverageDaysCurrent === null) {
    missingDataNotes.push("Emergency coverage days unavailable until monthly essentials are confirmed.");
  }

  const healthCurrent: MonthlyHealthSnapshot = {
    emergencyCoverageDays: params.emergencyCoverageDaysCurrent,
    netCashFlowBeforeSavingsPaise,
  };
  const healthPrior: MonthlyHealthSnapshot | null = params.priorMonth
    ? {
        emergencyCoverageDays: params.priorMonth.emergencyCoverageDays,
        netCashFlowBeforeSavingsPaise: params.priorMonth.netCashFlowBeforeSavingsPaise,
      }
    : null;

  const healthChangesText: string[] = [];
  if (!healthPrior) {
    healthChangesText.push("No prior month report available for month-over-month comparison.");
  } else {
    if (healthPrior.emergencyCoverageDays !== null && healthCurrent.emergencyCoverageDays !== null) {
      const diff = healthCurrent.emergencyCoverageDays - healthPrior.emergencyCoverageDays;
      if (diff > 0) {
        healthChangesText.push(
          `Emergency coverage rose from ${healthPrior.emergencyCoverageDays} to ${healthCurrent.emergencyCoverageDays} days.`,
        );
      } else if (diff < 0) {
        healthChangesText.push(
          `Emergency coverage moved from ${healthPrior.emergencyCoverageDays} to ${healthCurrent.emergencyCoverageDays} days.`,
        );
      } else {
        healthChangesText.push(
          `Emergency coverage stayed steady at ${healthCurrent.emergencyCoverageDays} days.`,
        );
      }
    }
    const flowDiff =
      healthCurrent.netCashFlowBeforeSavingsPaise - healthPrior.netCashFlowBeforeSavingsPaise;
    healthChangesText.push(
      flowDiff === 0n
        ? "Net cash flow before savings matched last month."
        : flowDiff > 0n
          ? `Net cash flow before savings improved by ₹${(Number(flowDiff) / 100).toLocaleString("en-IN")}.`
          : `Net cash flow before savings dropped by ₹${(Number(-flowDiff) / 100).toLocaleString("en-IN")}.`,
    );
  }

  return {
    monthKey,
    isPartialMonth,
    hasMissingData: missingDataNotes.length > 0,
    missingDataNotes,
    totalEarningsPaise,
    cashReceivedPaise,
    grossExpensesPaise,
    refundsPaise,
    totalExpensesNetPaise,
    netCashFlowBeforeSavingsPaise,
    recommendedSavingsPaise,
    reportedSavingsPaise,
    confirmedDepositsPaise,
    awaitingConfirmationPaise,
    unmatchedConfirmedDepositsPaise,
    categoryBreakdown,
    healthCurrent,
    healthPrior,
    healthChangesText,
  };
}
