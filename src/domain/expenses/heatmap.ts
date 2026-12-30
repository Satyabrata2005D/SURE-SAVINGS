import { type MoneyPaise } from "../money/money";
import { addIsoDays, getSpendingTransactions, type LedgerTransaction } from "../transactions/engine";

export type HeatmapGranularity = "DAY" | "WEEK" | "MONTH";
export type HeatmapCellState = "DATA" | "CONFIRMED_ZERO" | "MISSING" | "FUTURE" | "NET_CREDIT";

export interface HeatmapCell {
  key: string; // YYYY-MM-DD (day), YYYY-Wxx / weekStart (week), YYYY-MM (month)
  label: string;
  startDate: string;
  endDate: string;
  state: HeatmapCellState;
  isPartialPeriod: boolean;
  purchasesPaise: MoneyPaise;
  refundsPaise: MoneyPaise;
  netSpendPaise: MoneyPaise; // purchases - refunds (may be negative for net credits)
  intensityBand: 0 | 1 | 2 | 3 | 4;
  categorySplit: Array<{ category: string; netPaise: MoneyPaise }>;
  largestTransactions: Array<{
    id: string;
    localDate: string;
    merchant: string;
    category: string;
    transactionType: LedgerTransaction["transactionType"];
    amountPaise: MoneyPaise;
  }>;
  previousPeriodNetPaise: MoneyPaise | null;
  deltaFromPreviousPaise: MoneyPaise | null;
  transactionIds: string[];
}

export interface HeatmapResult {
  granularity: HeatmapGranularity;
  fromDate: string;
  toDate: string;
  totalPurchasesPaise: MoneyPaise;
  totalRefundsPaise: MoneyPaise;
  totalNetSpendPaise: MoneyPaise;
  legendBands: Array<{ band: 0 | 1 | 2 | 3 | 4; minPaise: MoneyPaise; maxPaise: MoneyPaise }>;
  cells: HeatmapCell[];
  availableCategories: string[];
  availableAccounts: string[];
}

function getMondayStartIso(isoDate: string): string {
  const dt = new Date(`${isoDate}T00:00:00Z`);
  const dow = dt.getUTCDay(); // 0=Sun..6=Sat
  const offset = (dow + 6) % 7;
  return addIsoDays(isoDate, -offset);
}

/**
 * Builds Day / Week / Month Spending Heatmap cells with dynamic legend bands.
 * - Excludes SAVINGS_TRANSFER, duplicates, and reversed transactions.
 * - Separates purchases, posted refunds, and net spend; flags net credits explicitly.
 * - Preserves distinct CONFIRMED_ZERO, MISSING, and FUTURE states.
 */
export function buildSpendingHeatmap(params: {
  todayIso: string;
  granularity: HeatmapGranularity;
  fromDate: string;
  toDate: string;
  transactions: LedgerTransaction[];
  verifiedZeroDates: Set<string>;
  categoryFilter?: string;
  accountFilter?: string;
}): HeatmapResult {
  const unfilteredSpending = getSpendingTransactions(params.transactions);
  const availableCategories = Array.from(new Set(unfilteredSpending.map((t) => t.category))).sort();
  const availableAccounts = Array.from(new Set(unfilteredSpending.map((t) => t.accountLabel))).sort();

  const filtered = getSpendingTransactions(params.transactions, {
    category: params.categoryFilter || undefined,
    accountLabel: params.accountFilter || undefined,
  });

  // Group into period buckets covering [fromDate, toDate]
  const buckets: Array<{ key: string; label: string; startDate: string; endDate: string; isPartialPeriod: boolean }> = [];

  if (params.granularity === "DAY") {
    let cursor = params.fromDate;
    while (cursor <= params.toDate) {
      buckets.push({
        key: cursor,
        label: cursor,
        startDate: cursor,
        endDate: cursor,
        isPartialPeriod: false,
      });
      cursor = addIsoDays(cursor, 1);
    }
  } else if (params.granularity === "WEEK") {
    let wkStart = getMondayStartIso(params.fromDate);
    while (wkStart <= params.toDate) {
      const wkEnd = addIsoDays(wkStart, 6);
      const isPartial = wkStart < params.fromDate || wkEnd > params.toDate || (wkStart <= params.todayIso && wkEnd > params.todayIso);
      buckets.push({
        key: wkStart,
        label: `${wkStart.slice(5)} → ${wkEnd.slice(5)}`,
        startDate: wkStart,
        endDate: wkEnd,
        isPartialPeriod: isPartial,
      });
      wkStart = addIsoDays(wkStart, 7);
    }
  } else {
    let cursor = `${params.fromDate.slice(0, 7)}-01`;
    const endMonth = params.toDate.slice(0, 7);
    while (cursor.slice(0, 7) <= endMonth) {
      const ym = cursor.slice(0, 7);
      const [y, m] = ym.split("-").map(Number);
      const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
      const mEnd = `${ym}-${String(lastDay).padStart(2, "0")}`;
      buckets.push({
        key: ym,
        label: ym,
        startDate: cursor,
        endDate: mEnd,
        isPartialPeriod: ym === params.todayIso.slice(0, 7),
      });
      const nextDate = new Date(Date.UTC(y, m, 1));
      cursor = nextDate.toISOString().slice(0, 10);
    }
  }

  const txByBucket = (startDate: string, endDate: string) =>
    filtered.filter((t) => t.localDate >= startDate && t.localDate <= endDate);

  const computeStats = (list: LedgerTransaction[]) => {
    let purchases = 0n;
    let refunds = 0n;
    const catMap = new Map<string, MoneyPaise>();
    for (const tx of list) {
      const signed = tx.transactionType === "REFUND" ? -tx.amountPaise : tx.amountPaise;
      if (tx.transactionType === "REFUND") {
        refunds += tx.amountPaise;
      } else {
        purchases += tx.amountPaise;
      }
      catMap.set(tx.category, (catMap.get(tx.category) ?? 0n) + signed);
    }
    const net = purchases - refunds;
    const categorySplit = Array.from(catMap.entries())
      .map(([category, netPaise]) => ({ category, netPaise }))
      .sort((a, b) => (b.netPaise > a.netPaise ? 1 : b.netPaise < a.netPaise ? -1 : 0));
    const largestTransactions = [...list]
      .sort((a, b) => (b.amountPaise > a.amountPaise ? 1 : b.amountPaise < a.amountPaise ? -1 : 0))
      .slice(0, 5)
      .map((t) => ({
        id: t.id,
        localDate: t.localDate,
        merchant: t.merchantRaw || t.category,
        category: t.category,
        transactionType: t.transactionType,
        amountPaise: t.amountPaise,
      }));
    return { purchases, refunds, net, categorySplit, largestTransactions };
  };

  let totalPurchasesPaise = 0n;
  let totalRefundsPaise = 0n;
  let totalNetSpendPaise = 0n;

  const preCells = buckets.map((b) => {
    const list = txByBucket(b.startDate, b.endDate);
    const stats = computeStats(list);
    totalPurchasesPaise += stats.purchases;
    totalRefundsPaise += stats.refunds;
    totalNetSpendPaise += stats.net;

    let state: HeatmapCellState;
    if (b.startDate > params.todayIso) {
      state = "FUTURE";
    } else if (list.length > 0) {
      state = stats.net < 0n ? "NET_CREDIT" : "DATA";
    } else {
      // Check if every non-future day in the bucket is confirmed zero
      let d = b.startDate;
      let allZero = true;
      let hadPastOrToday = false;
      while (d <= b.endDate && d <= params.todayIso) {
        hadPastOrToday = true;
        if (!params.verifiedZeroDates.has(d)) {
          allZero = false;
          break;
        }
        d = addIsoDays(d, 1);
      }
      state = hadPastOrToday && allZero ? "CONFIRMED_ZERO" : "MISSING";
    }

    // Compute previous equivalent period total
    let prevStart: string;
    let prevEnd: string;
    if (params.granularity === "DAY") {
      prevStart = addIsoDays(b.startDate, -1);
      prevEnd = prevStart;
    } else if (params.granularity === "WEEK") {
      prevStart = addIsoDays(b.startDate, -7);
      prevEnd = addIsoDays(b.endDate, -7);
    } else {
      const [y, m] = b.key.split("-").map(Number);
      const prevFirst = new Date(Date.UTC(y, m - 2, 1));
      const prevLast = new Date(Date.UTC(y, m - 1, 0));
      prevStart = prevFirst.toISOString().slice(0, 10);
      prevEnd = prevLast.toISOString().slice(0, 10);
    }
    const prevList = txByBucket(prevStart, prevEnd);
    const prevHasData = prevList.length > 0 || (params.granularity === "DAY" && params.verifiedZeroDates.has(prevStart));
    const prevStats = prevHasData ? computeStats(prevList) : null;

    return {
      bucket: b,
      list,
      stats,
      state,
      previousPeriodNetPaise: prevStats ? prevStats.net : null,
      deltaFromPreviousPaise: prevStats ? stats.net - prevStats.net : null,
    };
  });

  // Dynamic single scale across visible positive net spending periods
  const positiveMax = preCells.reduce(
    (mx, c) => (c.stats.net > mx ? c.stats.net : mx),
    0n,
  );
  const q1 = positiveMax / 4n;
  const q2 = (positiveMax * 2n) / 4n;
  const q3 = (positiveMax * 3n) / 4n;

  const legendBands: HeatmapResult["legendBands"] = [
    { band: 0, minPaise: 0n, maxPaise: 0n },
    { band: 1, minPaise: positiveMax > 0n ? 1n : 0n, maxPaise: q1 },
    { band: 2, minPaise: q1 + 1n, maxPaise: q2 },
    { band: 3, minPaise: q2 + 1n, maxPaise: q3 },
    { band: 4, minPaise: q3 + 1n, maxPaise: positiveMax },
  ];

  const cells: HeatmapCell[] = preCells.map((c) => {
    let intensityBand: 0 | 1 | 2 | 3 | 4 = 0;
    if (c.stats.net > 0n && positiveMax > 0n) {
      if (c.stats.net <= q1) intensityBand = 1;
      else if (c.stats.net <= q2) intensityBand = 2;
      else if (c.stats.net <= q3) intensityBand = 3;
      else intensityBand = 4;
    }
    return {
      key: c.bucket.key,
      label: c.bucket.label,
      startDate: c.bucket.startDate,
      endDate: c.bucket.endDate,
      state: c.state,
      isPartialPeriod: c.bucket.isPartialPeriod,
      purchasesPaise: c.stats.purchases,
      refundsPaise: c.stats.refunds,
      netSpendPaise: c.stats.net,
      intensityBand,
      categorySplit: c.stats.categorySplit,
      largestTransactions: c.stats.largestTransactions,
      previousPeriodNetPaise: c.previousPeriodNetPaise,
      deltaFromPreviousPaise: c.deltaFromPreviousPaise,
      transactionIds: c.list.map((t) => t.id),
    };
  });

  return {
    granularity: params.granularity,
    fromDate: params.fromDate,
    toDate: params.toDate,
    totalPurchasesPaise,
    totalRefundsPaise,
    totalNetSpendPaise,
    legendBands,
    cells,
    availableCategories,
    availableAccounts,
  };
}
