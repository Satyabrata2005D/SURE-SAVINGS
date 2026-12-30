import { assertNonNegativePaise, type MoneyPaise } from "../money/money";
import { addIsoDays, normalizeMerchantName, type LedgerTransaction } from "../transactions/engine";

export type BillCategory = "RENT" | "ELECTRICITY" | "EMI" | "INTERNET" | "EDUCATION" | "OTHER";
export type BillRecurrence = "ONE_TIME" | "WEEKLY" | "MONTHLY" | "QUARTERLY" | "YEARLY";
export type BillCoverageStatus = "PAID" | "COVERED" | "DEPENDS_ON_INCOME" | "SHORTFALL";

export interface BillCommitment {
  id: string;
  title: string;
  category: BillCategory;
  expectedAmountPaise: MoneyPaise;
  paidAmountPaise: MoneyPaise;
  isVariable: boolean;
  dueDate: string; // YYYY-MM-DD
  recurrence: BillRecurrence;
  monthEndPolicy: "LAST_DAY" | "FIXED_DAY";
  confirmed: boolean;
  isEssential: boolean;
  linkedGoalId?: string | null;
  reminderDaysBefore?: number | null;
}

export interface ExpectedIncomeEvent {
  id: string;
  label: string;
  expectedReceiptDate: string; // YYYY-MM-DD
  amountPaise: MoneyPaise;
}

export interface BillForecastRow {
  billId: string;
  title: string;
  category: BillCategory;
  dueDate: string;
  expectedAmountPaise: MoneyPaise;
  paidAmountPaise: MoneyPaise;
  unpaidAmountPaise: MoneyPaise;
  isPaid: boolean;
  isOverdue: boolean;
  status: BillCoverageStatus;
  cashBeforeBillPaise: MoneyPaise;
  projectedBalanceAfterPaise: MoneyPaise; // cash-only path
  projectedBalanceWithIncomeAfterPaise: MoneyPaise; // includes expected receipts strictly on/before dueDate
  shortfallPaise: MoneyPaise;
  dependsOnIncomePaise: MoneyPaise;
  fundingCalculation: string[];
}

export function advanceBillDate(
  isoDate: string,
  recurrence: BillRecurrence,
  monthEndPolicy: "LAST_DAY" | "FIXED_DAY" = "LAST_DAY",
  originalDayOfMonth?: number,
): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  if (recurrence === "ONE_TIME") return isoDate;
  if (recurrence === "WEEKLY") return addIsoDays(isoDate, 7);

  const monthsToAdd = recurrence === "MONTHLY" ? 1 : recurrence === "QUARTERLY" ? 3 : 12;
  const totalMonths = (m - 1) + monthsToAdd;
  const targetYear = y + Math.floor(totalMonths / 12);
  const targetMonthIdx = totalMonths % 12;
  const lastDayOfTarget = new Date(Date.UTC(targetYear, targetMonthIdx + 1, 0)).getUTCDate();
  const desiredDay = originalDayOfMonth ?? d;
  const wasMonthEnd = d === new Date(Date.UTC(y, m, 0)).getUTCDate();
  const finalDay =
    monthEndPolicy === "LAST_DAY" && wasMonthEnd
      ? lastDayOfTarget
      : Math.min(desiredDay, lastDayOfTarget);

  return new Date(Date.UTC(targetYear, targetMonthIdx, finalDay)).toISOString().slice(0, 10);
}

/**
 * Projects available cash in due-date order.
 * - Counts unpaid portion of each bill ONCE (matched payments reduce unpaidAmountPaise & already lowered availableCashPaise).
 * - Deducts daily essentials chronologically once per day.
 * - Future expected receipts are NEVER used to cover earlier bills.
 */
export function forecastBillsCoverage(params: {
  asOfDate: string; // today YYYY-MM-DD
  horizonEndDate: string;
  availableCashPaise: MoneyPaise;
  dailyEssentialsExcludingBillsPaise: MoneyPaise;
  bills: BillCommitment[];
  expectedIncome: ExpectedIncomeEvent[];
}): {
  rows: BillForecastRow[];
  firstShortfall: BillForecastRow | null;
  totalUnpaidPaise: MoneyPaise;
  endingCashOnlyPaise: MoneyPaise;
  endingWithIncomePaise: MoneyPaise;
} {
  assertNonNegativePaise(params.dailyEssentialsExcludingBillsPaise, "dailyEssentialsExcludingBillsPaise");

  // Keep confirmed bills due up to horizonEndDate (including overdue unpaid ones)
  const relevantBills = params.bills
    .filter((b) => b.confirmed && b.dueDate <= params.horizonEndDate)
    .sort((a, b) => (a.dueDate === b.dueDate ? a.title.localeCompare(b.title) : a.dueDate.localeCompare(b.dueDate)));

  const sortedIncome = [...params.expectedIncome]
    .filter((inc) => inc.expectedReceiptDate <= params.horizonEndDate && inc.amountPaise > 0n)
    .sort((a, b) => a.expectedReceiptDate.localeCompare(b.expectedReceiptDate));

  let cashOnly = params.availableCashPaise;
  let cashWithIncome = params.availableCashPaise;
  let lastProcessedDate = params.asOfDate;
  let incomeCursor = 0;

  const advanceDailyState = (toDate: string) => {
    if (toDate <= lastProcessedDate) {
      // Still include any expected income arriving on or before toDate (never after!)
      while (incomeCursor < sortedIncome.length && sortedIncome[incomeCursor].expectedReceiptDate <= toDate) {
        cashWithIncome += sortedIncome[incomeCursor].amountPaise;
        incomeCursor++;
      }
      return;
    }

    let cursor = addIsoDays(lastProcessedDate, 1);
    while (cursor <= toDate) {
      cashOnly -= params.dailyEssentialsExcludingBillsPaise;
      cashWithIncome -= params.dailyEssentialsExcludingBillsPaise;
      while (incomeCursor < sortedIncome.length && sortedIncome[incomeCursor].expectedReceiptDate <= cursor) {
        cashWithIncome += sortedIncome[incomeCursor].amountPaise;
        incomeCursor++;
      }
      cursor = addIsoDays(cursor, 1);
    }
    lastProcessedDate = toDate;
  };

  // Include income already expected on asOfDate in the with-income track
  while (incomeCursor < sortedIncome.length && sortedIncome[incomeCursor].expectedReceiptDate <= params.asOfDate) {
    cashWithIncome += sortedIncome[incomeCursor].amountPaise;
    incomeCursor++;
  }

  const rows: BillForecastRow[] = [];
  let firstShortfall: BillForecastRow | null = null;
  let totalUnpaidPaise = 0n;

  for (const bill of relevantBills) {
    assertNonNegativePaise(bill.expectedAmountPaise, `bill(${bill.id}).expected`);
    assertNonNegativePaise(bill.paidAmountPaise, `bill(${bill.id}).paid`);
    const unpaid =
      bill.expectedAmountPaise > bill.paidAmountPaise
        ? bill.expectedAmountPaise - bill.paidAmountPaise
        : 0n;
    const isPaid = unpaid === 0n;
    const isOverdue = !isPaid && bill.dueDate < params.asOfDate;

    const effectiveDate = bill.dueDate < params.asOfDate ? params.asOfDate : bill.dueDate;
    advanceDailyState(effectiveDate);

    const cashBefore = cashOnly;
    const afterCashOnly = cashOnly - unpaid;
    const afterWithIncome = cashWithIncome - unpaid;

    cashOnly = afterCashOnly;
    cashWithIncome = afterWithIncome;
    totalUnpaidPaise += unpaid;

    let status: BillCoverageStatus;
    let shortfallPaise = 0n;
    let dependsOnIncomePaise = 0n;

    if (isPaid) {
      status = "PAID";
    } else if (afterCashOnly >= 0n) {
      status = "COVERED";
    } else if (afterWithIncome >= 0n) {
      status = "DEPENDS_ON_INCOME";
      dependsOnIncomePaise = -afterCashOnly;
    } else {
      status = "SHORTFALL";
      shortfallPaise = -afterCashOnly;
    }

    const fundingCalculation = [
      `Balance before ${bill.title}: ${cashBefore.toString()} paise`,
      `Unpaid bill amount: ${unpaid.toString()} paise (Expected ${bill.expectedAmountPaise.toString()} − Paid ${bill.paidAmountPaise.toString()})`,
      `Projected balance (cash only): ${afterCashOnly.toString()} paise`,
      `Projected balance (with expected income received on/before ${bill.dueDate}): ${afterWithIncome.toString()} paise`,
    ];

    const row: BillForecastRow = {
      billId: bill.id,
      title: bill.title,
      category: bill.category,
      dueDate: bill.dueDate,
      expectedAmountPaise: bill.expectedAmountPaise,
      paidAmountPaise: bill.paidAmountPaise,
      unpaidAmountPaise: unpaid,
      isPaid,
      isOverdue,
      status,
      cashBeforeBillPaise: cashBefore,
      projectedBalanceAfterPaise: afterCashOnly,
      projectedBalanceWithIncomeAfterPaise: afterWithIncome,
      shortfallPaise,
      dependsOnIncomePaise,
      fundingCalculation,
    };

    if (!firstShortfall && (status === "SHORTFALL" || status === "DEPENDS_ON_INCOME")) {
      firstShortfall = row;
    }
    rows.push(row);
  }

  return {
    rows,
    firstShortfall,
    totalUnpaidPaise,
    endingCashOnlyPaise: cashOnly,
    endingWithIncomePaise: cashWithIncome,
  };
}

export interface RecurringBillSuggestion {
  merchantNormalized: string;
  displayName: string;
  suggestedCategory: BillCategory;
  expectedAmountPaise: MoneyPaise;
  nextDueDate: string;
  occurrencesCount: number;
  transactionIds: string[];
}

const BILL_KEYWORDS: Array<{ rx: RegExp; category: BillCategory }> = [
  { rx: /rent|landlord|house|pg\b|hostel/, category: "RENT" },
  { rx: /electric|bescom|tata power|mseb|cesc|power|ebill/, category: "ELECTRICITY" },
  { rx: /emi|loan|bajaj|hdfc loan|icici loan|instal/, category: "EMI" },
  { rx: /internet|broadband|jiofiber|airtel fiber|act fiber|wifi/, category: "INTERNET" },
  { rx: /school|college|tuition|fees|education/, category: "EDUCATION" },
];

/**
 * Suggests recurring bill commitments from repeated monthly-spaced payments (user must confirm).
 */
export function detectRecurringBillSuggestions(
  transactions: LedgerTransaction[],
  existingTitles: string[] = [],
): RecurringBillSuggestion[] {
  const existingNorm = new Set(existingTitles.map((t) => normalizeMerchantName(t)));
  const grouped = new Map<string, LedgerTransaction[]>();

  for (const tx of transactions) {
    if (tx.status !== "POSTED" || (tx.transactionType !== "EXPENSE" && tx.transactionType !== "BILL_PAYMENT")) {
      continue;
    }
    const norm = tx.merchantNormalized || normalizeMerchantName(tx.merchantRaw || tx.category);
    if (!norm || norm === "unknown" || existingNorm.has(norm)) continue;
    const isBillLike =
      BILL_KEYWORDS.some((k) => k.rx.test(norm) || k.rx.test(tx.category.toLowerCase()));
    if (!isBillLike) continue;
    const arr = grouped.get(norm) ?? [];
    arr.push(tx);
    grouped.set(norm, arr);
  }

  const suggestions: RecurringBillSuggestion[] = [];
  for (const [norm, list] of grouped.entries()) {
    if (list.length < 2) continue;
    const sorted = [...list].sort((a, b) => a.localDate.localeCompare(b.localDate));
    const latest = sorted[sorted.length - 1];
    const match = BILL_KEYWORDS.find((k) => k.rx.test(norm) || k.rx.test(latest.category.toLowerCase()));
    suggestions.push({
      merchantNormalized: norm,
      displayName: latest.merchantRaw || latest.category,
      suggestedCategory: match?.category ?? "OTHER",
      expectedAmountPaise: latest.amountPaise,
      nextDueDate: advanceBillDate(latest.localDate, "MONTHLY", "LAST_DAY"),
      occurrencesCount: sorted.length,
      transactionIds: sorted.map((t) => t.id),
    });
  }
  return suggestions;
}
