import { assertNonNegativePaise, type MoneyPaise } from "../money/money";
import { addIsoDays } from "../transactions/engine";

export interface GapBillItem {
  id: string;
  title: string;
  dueDate: string; // YYYY-MM-DD
  unpaidAmountPaise: MoneyPaise;
  alreadyIncludedInDailyCost?: boolean;
}

export interface GapDelayedPayment {
  id: string;
  label: string;
  expectedDate: string;
  amountPaise: MoneyPaise;
}

export interface IncomeGapDayRow {
  dayNumber: number; // 1-indexed
  date: string;
  openingBalancePaise: MoneyPaise;
  dailyEssentialCostPaise: MoneyPaise;
  billsDueToday: Array<{ id: string; title: string; amountPaise: MoneyPaise }>;
  billsTotalPaise: MoneyPaise;
  incomeTodayPaise: MoneyPaise; // 0 in strict no-income case
  closingBalancePaise: MoneyPaise;
  isShortfall: boolean;
}

export interface IncomeGapResult {
  startDate: string;
  horizonDays: number;
  startingCashPaise: MoneyPaise;
  includedReservePaise: MoneyPaise;
  dailyEssentialCostPaise: MoneyPaise;
  fullDaysCovered: number;
  lastsFullHorizon: boolean;
  displayLabel: string; // e.g. "7 full days covered" or "At least 30 days"
  firstShortfall: {
    dayNumber: number;
    date: string;
    uncoveredAmountPaise: MoneyPaise; // positive amount short
    triggeringBills: Array<{ id: string; title: string; amountPaise: MoneyPaise }>;
  } | null;
  timeline: IncomeGapDayRow[];
  assumptions: string[];
  missingExpenseData: boolean;
}

/**
 * Predicts how many full days accessible unallocated cash (+ optional emergency reserve)
 * covers essential costs and dated unpaid bills if ALL new income stops today.
 * - Excludes bills marked alreadyIncludedInDailyCost to prevent double counting.
 * - Stops at the first negative closing balance day (still recording that shortfall row).
 */
export function predictIncomeGap(params: {
  startDate: string;
  horizonDays?: number;
  availableCashPaise: MoneyPaise;
  emergencyReservePaise?: MoneyPaise;
  includeEmergencyReserve?: boolean;
  dailyEssentialCostPaise: MoneyPaise | null; // null = missing data
  bills: GapBillItem[];
  expectedReceipts?: GapDelayedPayment[]; // ONLY used for delayed-payment comparison mode
}): IncomeGapResult {
  const horizonDays = Math.max(1, Math.min(365, Math.floor(params.horizonDays ?? 30)));
  const reserve = params.includeEmergencyReserve ? (params.emergencyReservePaise ?? 0n) : 0n;
  const startingCash = params.availableCashPaise + reserve;

  if (params.dailyEssentialCostPaise === null) {
    return {
      startDate: params.startDate,
      horizonDays,
      startingCashPaise: params.availableCashPaise,
      includedReservePaise: reserve,
      dailyEssentialCostPaise: 0n,
      fullDaysCovered: 0,
      lastsFullHorizon: false,
      displayLabel: "Missing expense data",
      firstShortfall: null,
      timeline: [],
      assumptions: ["Enter daily essential costs or monthly essential budget to calculate your income gap runway."],
      missingExpenseData: true,
    };
  }

  assertNonNegativePaise(params.dailyEssentialCostPaise, "dailyEssentialCostPaise");
  const eligibleBills = params.bills.filter((b) => !b.alreadyIncludedInDailyCost && b.unpaidAmountPaise > 0n);

  const billsByDate = new Map<string, Array<{ id: string; title: string; amountPaise: MoneyPaise }>>();
  for (const b of eligibleBills) {
    const keyDate = b.dueDate < params.startDate ? params.startDate : b.dueDate;
    const arr = billsByDate.get(keyDate) ?? [];
    arr.push({ id: b.id, title: b.title, amountPaise: b.unpaidAmountPaise });
    billsByDate.set(keyDate, arr);
  }

  const receiptsByDate = new Map<string, MoneyPaise>();
  for (const r of params.expectedReceipts ?? []) {
    if (r.amountPaise > 0n) {
      receiptsByDate.set(r.expectedDate, (receiptsByDate.get(r.expectedDate) ?? 0n) + r.amountPaise);
    }
  }

  let balance = startingCash;
  let fullDaysCovered = 0;
  let firstShortfall: IncomeGapResult["firstShortfall"] = null;
  const timeline: IncomeGapDayRow[] = [];

  for (let i = 0; i < horizonDays; i++) {
    const date = addIsoDays(params.startDate, i);
    const dayNumber = i + 1;
    const openingBalancePaise = balance;
    const billsDueToday = billsByDate.get(date) ?? [];
    const billsTotalPaise = billsDueToday.reduce((s, b) => s + b.amountPaise, 0n);
    const incomeTodayPaise = receiptsByDate.get(date) ?? 0n;
    const closingBalancePaise = openingBalancePaise + incomeTodayPaise - params.dailyEssentialCostPaise - billsTotalPaise;
    const isShortfall = closingBalancePaise < 0n;

    timeline.push({
      dayNumber,
      date,
      openingBalancePaise,
      dailyEssentialCostPaise: params.dailyEssentialCostPaise,
      billsDueToday,
      billsTotalPaise,
      incomeTodayPaise,
      closingBalancePaise,
      isShortfall,
    });

    balance = closingBalancePaise;
    if (isShortfall) {
      firstShortfall = {
        dayNumber,
        date,
        uncoveredAmountPaise: -closingBalancePaise,
        triggeringBills: billsDueToday,
      };
      break;
    }
    fullDaysCovered = dayNumber;
  }

  const lastsFullHorizon = firstShortfall === null;
  const displayLabel = lastsFullHorizon
    ? `At least ${horizonDays} days`
    : `${fullDaysCovered} full day${fullDaysCovered === 1 ? "" : "s"} covered`;

  const assumptions = [
    params.includeEmergencyReserve
      ? "Includes designated accessible emergency reserve without moving any money."
      : "Uses accessible unallocated cash only (emergency reserve excluded).",
    (params.expectedReceipts?.length ?? 0) > 0
      ? "Comparison scenario includes selected delayed client payment(s) on their expected receipt date."
      : "Strict no-income case: all future earnings and client receipts are omitted.",
    "Bills already included in daily essentials are excluded to prevent double counting.",
  ];

  return {
    startDate: params.startDate,
    horizonDays,
    startingCashPaise: params.availableCashPaise,
    includedReservePaise: reserve,
    dailyEssentialCostPaise: params.dailyEssentialCostPaise,
    fullDaysCovered,
    lastsFullHorizon,
    displayLabel,
    firstShortfall,
    timeline,
    assumptions,
    missingExpenseData: false,
  };
}
