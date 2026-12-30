import { divideRoundHalfEven, type MoneyPaise } from "../money/money";
import { addIsoDays, getSpendingTransactions, type LedgerTransaction } from "../transactions/engine";

export interface AnomalyDetectionSettings {
  minValidDays: number; // default 14
  multiplierBps: bigint; // default 20000n (2.0x)
  minExcessPaise: MoneyPaise; // default 30000n (₹300)
}

export const DEFAULT_ANOMALY_SETTINGS: AnomalyDetectionSettings = {
  minValidDays: 14,
  multiplierBps: 20_000n,
  minExcessPaise: 30_000n,
};

export interface AnomalyDayComparisonPoint {
  date: string;
  amountPaise: MoneyPaise;
  isVerifiedZero: boolean;
  isMissing: boolean;
  transactionIds: string[];
}

export interface ExpenseAnomalyAlert {
  reviewDate: string;
  category: string;
  observedPaise: MoneyPaise;
  baselineDailyPaise: MoneyPaise;
  excessPaise: MoneyPaise;
  multiplierBps: bigint | null; // null when baseline === 0 (never divides by zero!)
  multiplierText: string; // e.g. "4× your average" or "New spend (₹0 baseline)"
  validDaysCount: number;
  transactionIds: string[];
  status: "PENDING" | "PLANNED" | "SNOOZED" | "DISMISSED";
  fourWeekSeries: AnomalyDayComparisonPoint[];
}

/**
 * Detects unusual daily category spending against the previous 28 complete days.
 * - Includes verified zero-spend days; excludes missing days.
 * - Requires >= minValidDays (default 14).
 * - Excludes transfers, reversed entries, and duplicates.
 * - Handles zero baseline without division by zero.
 * - Groups multiple purchases on the same day + category into ONE alert.
 */
export function detectUnusualExpenses(params: {
  targetDate: string; // usually today YYYY-MM-DD
  transactions: LedgerTransaction[];
  verifiedZeroDates: Set<string>;
  categoriesWithCompleteRecords?: Map<string, Set<string>>; // optional per-category valid dates
  settings?: Partial<AnomalyDetectionSettings>;
  existingReviews?: Array<{
    reviewDate: string;
    category: string;
    status: "PENDING" | "PLANNED" | "SNOOZED" | "DISMISSED";
    snoozeUntil?: string | null;
  }>;
}): ExpenseAnomalyAlert[] {
  const settings: AnomalyDetectionSettings = {
    minValidDays: params.settings?.minValidDays ?? DEFAULT_ANOMALY_SETTINGS.minValidDays,
    multiplierBps: params.settings?.multiplierBps ?? DEFAULT_ANOMALY_SETTINGS.multiplierBps,
    minExcessPaise: params.settings?.minExcessPaise ?? DEFAULT_ANOMALY_SETTINGS.minExcessPaise,
  };

  const windowStart = addIsoDays(params.targetDate, -28);
  const windowEnd = addIsoDays(params.targetDate, -1); // previous 28 COMPLETE days

  const spending = getSpendingTransactions(params.transactions, {
    fromDate: windowStart,
    toDate: params.targetDate,
  });

  // Organize daily net expense per category
  const byCatDate = new Map<string, Map<string, { netPaise: MoneyPaise; txIds: string[] }>>();
  const allDatesWithAnySpend = new Set<string>();

  for (const tx of spending) {
    allDatesWithAnySpend.add(tx.localDate);
    const cat = tx.category.trim() || "General";
    let dateMap = byCatDate.get(cat);
    if (!dateMap) {
      dateMap = new Map();
      byCatDate.set(cat, dateMap);
    }
    const cur = dateMap.get(tx.localDate) ?? { netPaise: 0n, txIds: [] };
    const signed = tx.transactionType === "REFUND" ? -tx.amountPaise : tx.amountPaise;
    cur.netPaise += signed;
    cur.txIds.push(tx.id);
    dateMap.set(tx.localDate, cur);
  }

  const reviewLookup = new Map<string, { status: ExpenseAnomalyAlert["status"]; snoozeUntil?: string | null }>();
  for (const r of params.existingReviews ?? []) {
    reviewLookup.set(`${r.reviewDate}|${r.category.toLowerCase()}`, {
      status: r.status,
      snoozeUntil: r.snoozeUntil,
    });
  }

  const alerts: ExpenseAnomalyAlert[] = [];

  for (const [category, dateMap] of byCatDate.entries()) {
    const todayRec = dateMap.get(params.targetDate);
    if (!todayRec || todayRec.netPaise <= 0n) continue;

    let validDaysCount = 0;
    let baselineSum = 0n;
    const fourWeekSeries: AnomalyDayComparisonPoint[] = [];

    for (let offset = 28; offset >= 1; offset--) {
      const dt = addIsoDays(params.targetDate, -offset);
      const dayEntry = dateMap.get(dt);
      const explicitZero = params.verifiedZeroDates.has(dt) || (params.categoriesWithCompleteRecords?.get(category)?.has(dt) ?? false);
      const hasSpendForDay = dayEntry !== undefined;

      if (hasSpendForDay) {
        validDaysCount++;
        const clamped = dayEntry.netPaise > 0n ? dayEntry.netPaise : 0n;
        baselineSum += clamped;
        fourWeekSeries.push({
          date: dt,
          amountPaise: clamped,
          isVerifiedZero: clamped === 0n,
          isMissing: false,
          transactionIds: dayEntry.txIds,
        });
      } else if (explicitZero) {
        validDaysCount++;
        fourWeekSeries.push({
          date: dt,
          amountPaise: 0n,
          isVerifiedZero: true,
          isMissing: false,
          transactionIds: [],
        });
      } else {
        fourWeekSeries.push({
          date: dt,
          amountPaise: 0n,
          isVerifiedZero: false,
          isMissing: true,
          transactionIds: [],
        });
      }
    }

    // Append today to the comparison chart series
    fourWeekSeries.push({
      date: params.targetDate,
      amountPaise: todayRec.netPaise,
      isVerifiedZero: false,
      isMissing: false,
      transactionIds: todayRec.txIds,
    });

    if (validDaysCount < settings.minValidDays) {
      continue; // Not enough history — never show a misleading comparison!
    }

    const baselineDailyPaise = divideRoundHalfEven(baselineSum, BigInt(validDaysCount));
    const excessPaise = todayRec.netPaise - baselineDailyPaise;
    if (excessPaise < settings.minExcessPaise) continue;

    let triggered = false;
    let multiplierBps: bigint | null = null;
    let multiplierText = "";

    if (baselineDailyPaise === 0n) {
      // Zero baseline handled cleanly without division by zero
      triggered = todayRec.netPaise >= settings.minExcessPaise;
      multiplierBps = null;
      multiplierText = "First spend above ₹0 usual";
    } else {
      const ratioBps = divideRoundHalfEven(todayRec.netPaise * 10_000n, baselineDailyPaise);
      multiplierBps = ratioBps;
      triggered = ratioBps >= settings.multiplierBps;
      const whole = ratioBps / 10_000n;
      const tenths = ((ratioBps % 10_000n) + 500n) / 1_000n;
      const displayWhole = tenths === 10n ? whole + 1n : whole;
      multiplierText =
        tenths === 0n || tenths === 10n
          ? `${displayWhole.toString()}× your average`
          : `${whole.toString()}.${tenths.toString()}× your average`;
    }

    if (!triggered) continue;

    const existing = reviewLookup.get(`${params.targetDate}|${category.toLowerCase()}`);
    let status: ExpenseAnomalyAlert["status"] = existing?.status ?? "PENDING";
    if (status === "SNOOZED" && existing?.snoozeUntil && existing.snoozeUntil <= params.targetDate) {
      status = "PENDING";
    }

    alerts.push({
      reviewDate: params.targetDate,
      category,
      observedPaise: todayRec.netPaise,
      baselineDailyPaise,
      excessPaise,
      multiplierBps,
      multiplierText,
      validDaysCount,
      transactionIds: todayRec.txIds,
      status,
      fourWeekSeries,
    });
  }

  return alerts.sort((a, b) => (b.excessPaise > a.excessPaise ? 1 : b.excessPaise < a.excessPaise ? -1 : 0));
}
