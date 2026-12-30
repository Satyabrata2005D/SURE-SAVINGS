import { assertNonNegativePaise, divideRoundHalfEven, type MoneyPaise } from "../money/money";
import { addIsoDays } from "../transactions/engine";

export type EarningReceiptStatus = "PAID_NOW" | "PARTIAL" | "UNPAID";

export interface EarningRecord {
  id: string;
  workDate: string; // YYYY-MM-DD (used for earnings trends)
  sourceLabel: string;
  amountEarnedPaise: MoneyPaise;
  receiptStatus: EarningReceiptStatus;
  expectedReceiptDate?: string | null;
  linkedInvoiceInstallmentId?: string | null;
  receipts: Array<{
    transactionId: string;
    receiptDate: string; // YYYY-MM-DD (used for spendable cash)
    amountPaise: MoneyPaise;
  }>;
}

export interface DailyRecordMarker {
  localDate: string;
  noWorkConfirmed: boolean;
}

export interface EarningsPeriodSummary {
  fromDate: string;
  toDate: string;
  earnedPaise: MoneyPaise; // by workDate
  receivedPaise: MoneyPaise; // by receiptDate
  stillOwedPaise: MoneyPaise; // unpaid portion of earnings with workDate in window
  recordedWorkdays: number;
  explicitNoWorkDays: number;
  missingDays: number;
  averagePerRecordedWorkdayPaise: MoneyPaise | null; // null if 0 workdays
  bySource: Array<{
    sourceLabel: string;
    earnedPaise: MoneyPaise;
    receivedPaise: MoneyPaise;
    owedPaise: MoneyPaise;
    entriesCount: number;
  }>;
  weekdayBreakdown: Array<{
    weekdayIndex: number; // 0=Sun..6=Sat
    weekdayLabel: string;
    totalEarnedPaise: MoneyPaise;
    sampleDays: number;
    averagePaise: MoneyPaise | null;
  }>;
  strongestWeekday: {
    weekdayLabel: string;
    averagePaise: MoneyPaise;
    sampleDays: number;
  } | null;
  hasSufficientPatternData: boolean;
}

const WEEKDAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

export function getEarningOutstandingPaise(earning: EarningRecord): MoneyPaise {
  const received = earning.receipts.reduce((s, r) => s + r.amountPaise, 0n);
  return earning.amountEarnedPaise > received ? earning.amountEarnedPaise - received : 0n;
}

/**
 * Separates work dates (for earnings trends & totals) from receipt dates (for spendable cash).
 * Distinguishes explicit "No work today" days from missing/blank days.
 */
export function summarizeDailyEarnings(params: {
  earnings: EarningRecord[];
  dailyMarkers: DailyRecordMarker[];
  fromDate: string;
  toDate: string;
}): EarningsPeriodSummary {
  const { earnings, dailyMarkers, fromDate, toDate } = params;
  const markerMap = new Map(dailyMarkers.map((m) => [m.localDate, m.noWorkConfirmed]));

  let earnedPaise = 0n;
  let receivedPaise = 0n;
  let stillOwedPaise = 0n;

  const workDatesWithEarnings = new Set<string>();
  const sourceMap = new Map<
    string,
    { earnedPaise: MoneyPaise; receivedPaise: MoneyPaise; owedPaise: MoneyPaise; entriesCount: number }
  >();
  const weekdayTotals: MoneyPaise[] = [0n, 0n, 0n, 0n, 0n, 0n, 0n];
  const weekdayDays: Array<Set<string>> = Array.from({ length: 7 }, () => new Set<string>());

  for (const e of earnings) {
    assertNonNegativePaise(e.amountEarnedPaise, `earning(${e.id})`);
    const receivedForEarningTotal = e.receipts.reduce((s, r) => s + r.amountPaise, 0n);
    const owed = e.amountEarnedPaise > receivedForEarningTotal ? e.amountEarnedPaise - receivedForEarningTotal : 0n;

    if (e.workDate >= fromDate && e.workDate <= toDate) {
      earnedPaise += e.amountEarnedPaise;
      stillOwedPaise += owed;
      workDatesWithEarnings.add(e.workDate);

      const srcKey = e.sourceLabel.trim() || "General Work";
      const src = sourceMap.get(srcKey) ?? {
        earnedPaise: 0n,
        receivedPaise: 0n,
        owedPaise: 0n,
        entriesCount: 0,
      };
      src.earnedPaise += e.amountEarnedPaise;
      src.owedPaise += owed;
      src.entriesCount += 1;
      sourceMap.set(srcKey, src);

      const dow = new Date(`${e.workDate}T00:00:00Z`).getUTCDay();
      weekdayTotals[dow] += e.amountEarnedPaise;
      weekdayDays[dow].add(e.workDate);
    }

    for (const r of e.receipts) {
      assertNonNegativePaise(r.amountPaise, `receipt(${r.transactionId})`);
      if (r.receiptDate >= fromDate && r.receiptDate <= toDate) {
        receivedPaise += r.amountPaise;
        const srcKey = e.sourceLabel.trim() || "General Work";
        const src = sourceMap.get(srcKey) ?? {
          earnedPaise: 0n,
          receivedPaise: 0n,
          owedPaise: 0n,
          entriesCount: 0,
        };
        src.receivedPaise += r.amountPaise;
        sourceMap.set(srcKey, src);
      }
    }
  }

  let explicitNoWorkDays = 0;
  let missingDays = 0;
  let cursor = fromDate;
  while (cursor <= toDate) {
    if (workDatesWithEarnings.has(cursor)) {
      // recorded workday
    } else if (markerMap.get(cursor)) {
      explicitNoWorkDays++;
    } else {
      missingDays++;
    }
    cursor = addIsoDays(cursor, 1);
  }

  const recordedWorkdays = workDatesWithEarnings.size;
  const averagePerRecordedWorkdayPaise =
    recordedWorkdays > 0 ? divideRoundHalfEven(earnedPaise, BigInt(recordedWorkdays)) : null;

  const weekdayBreakdown = WEEKDAY_LABELS.map((label, idx) => {
    const sampleDays = weekdayDays[idx].size;
    return {
      weekdayIndex: idx,
      weekdayLabel: label,
      totalEarnedPaise: weekdayTotals[idx],
      sampleDays,
      averagePaise: sampleDays > 0 ? divideRoundHalfEven(weekdayTotals[idx], BigInt(sampleDays)) : null,
    };
  });

  // Require at least 4 recorded workdays across the window before naming a strongest weekday
  const candidates = weekdayBreakdown.filter((w) => w.sampleDays >= 1 && w.averagePaise !== null);
  let strongestWeekday: EarningsPeriodSummary["strongestWeekday"] = null;
  if (recordedWorkdays >= 4 && candidates.length > 0) {
    const sorted = [...candidates].sort((a, b) =>
      (b.averagePaise ?? 0n) > (a.averagePaise ?? 0n) ? 1 : (b.averagePaise ?? 0n) < (a.averagePaise ?? 0n) ? -1 : 0,
    );
    strongestWeekday = {
      weekdayLabel: sorted[0].weekdayLabel,
      averagePaise: sorted[0].averagePaise!,
      sampleDays: sorted[0].sampleDays,
    };
  }

  const bySource = Array.from(sourceMap.entries())
    .map(([sourceLabel, stats]) => ({ sourceLabel, ...stats }))
    .sort((a, b) => (b.earnedPaise > a.earnedPaise ? 1 : b.earnedPaise < a.earnedPaise ? -1 : 0));

  return {
    fromDate,
    toDate,
    earnedPaise,
    receivedPaise,
    stillOwedPaise,
    recordedWorkdays,
    explicitNoWorkDays,
    missingDays,
    averagePerRecordedWorkdayPaise,
    bySource,
    weekdayBreakdown,
    strongestWeekday,
    hasSufficientPatternData: recordedWorkdays >= 4,
  };
}
