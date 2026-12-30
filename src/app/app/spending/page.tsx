"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AlertTriangle, CheckCircle2, Calendar, List } from "lucide-react";
import { formatInrPaise } from "@/domain/money/money";
import { AssumptionsFooter, EmptyState, ErrorBanner, LoadingSkeleton } from "@/components/common/StateViews";

interface AnomalyAlert {
  reviewDate: string;
  category: string;
  observedPaise: string;
  baselineDailyPaise: string;
  excessPaise: string;
  multiplierText: string;
  validDaysCount: number;
  status: "PENDING" | "PLANNED" | "SNOOZED" | "DISMISSED";
  fourWeekSeries: Array<{
    date: string;
    amountPaise: string;
    isVerifiedZero: boolean;
    isMissing: boolean;
    transactionIds: string[];
  }>;
}

interface HeatmapCell {
  key: string;
  label: string;
  startDate: string;
  endDate: string;
  state: "DATA" | "CONFIRMED_ZERO" | "MISSING" | "FUTURE" | "NET_CREDIT";
  isPartialPeriod: boolean;
  purchasesPaise: string;
  refundsPaise: string;
  netSpendPaise: string;
  intensityBand: 0 | 1 | 2 | 3 | 4;
  categorySplit: Array<{ category: string; netPaise: string }>;
  largestTransactions: Array<{
    id: string;
    localDate: string;
    merchant: string;
    category: string;
    transactionType: string;
    amountPaise: string;
  }>;
  previousPeriodNetPaise: string | null;
  deltaFromPreviousPaise: string | null;
}

interface HeatmapPayload {
  todayIso: string;
  heatmap: {
    granularity: "DAY" | "WEEK" | "MONTH";
    fromDate: string;
    toDate: string;
    totalPurchasesPaise: string;
    totalRefundsPaise: string;
    totalNetSpendPaise: string;
    legendBands: Array<{ band: number; minPaise: string; maxPaise: string }>;
    cells: HeatmapCell[];
    availableCategories: string[];
    availableAccounts: string[];
  };
}

interface TxMini {
  id: string;
  localDate: string;
  merchantRaw: string | null;
  category: string;
  amountPaise: string;
  transactionType: string;
}

const ORANGE_BANDS: Record<number, string> = {
  0: "bg-[#faf8f5] border-black/10 text-[#585c58]",
  1: "bg-[#ffedd5] border-[#fdba74] text-[#7c2d12]",
  2: "bg-[#fed7aa] border-[#fb923c] text-[#7c2d12]",
  3: "bg-[#fb923c] border-[#ea580c] text-white",
  4: "bg-[#c2410c] border-[#9a3412] text-white",
};

export default function SpendingAndHeatmapPage() {
  const [alerts, setAlerts] = useState<AnomalyAlert[]>([]);
  const [txMap, setTxMap] = useState<Record<string, TxMini>>({});
  const [selectedAnomalyDay, setSelectedAnomalyDay] = useState<{ date: string; txIds: string[] } | null>(null);

  const [granularity, setGranularity] = useState<"DAY" | "WEEK" | "MONTH">("DAY");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [accountFilter, setAccountFilter] = useState("");
  const [viewMode, setViewMode] = useState<"GRID" | "LIST">("GRID");
  const [heatData, setHeatData] = useState<HeatmapPayload | null>(null);
  const [selectedCell, setSelectedCell] = useState<HeatmapCell | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ granularity });
      if (categoryFilter) params.set("category", categoryFilter);
      if (accountFilter) params.set("account", accountFilter);

      const [aRes, hRes] = await Promise.all([
        fetch("/api/v1/expenses/anomalies", { cache: "no-store" }),
        fetch(`/api/v1/expenses/heatmap?${params.toString()}`, { cache: "no-store" }),
      ]);
      const [aJson, hJson] = await Promise.all([aRes.json(), hRes.json()]);
      if (aJson.success) {
        setAlerts(aJson.data.alerts ?? []);
        setTxMap(aJson.data.transactionsById ?? {});
      }
      if (hJson.success) {
        setHeatData(hJson.data);
      } else {
        setError(hJson.error?.message || "Could not load heatmap.");
      }
    } catch {
      setError("Network error while loading spending insights.");
    } finally {
      setLoading(false);
    }
  }, [granularity, categoryFilter, accountFilter]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  async function updateAnomalyStatus(alert: AnomalyAlert, status: "PLANNED" | "SNOOZED") {
    const snoozeUntil =
      status === "SNOOZED"
        ? new Date(Date.now() + 86_400_000).toISOString().slice(0, 10)
        : undefined;
    const res = await fetch("/api/v1/expenses/anomalies", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "SET_STATUS",
        reviewDate: alert.reviewDate,
        category: alert.category,
        status,
        snoozeUntil,
      }),
    });
    if ((await res.json()).success) {
      setFeedback(
        status === "PLANNED"
          ? `Marked ${alert.category} (${formatInrPaise(alert.observedPaise)}) as planned. It stays visible in charts and monthly reports.`
          : `Snoozed reminder for ${alert.category}.`,
      );
      await loadAll();
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#9a3412]">
          Unusual Expense Review &amp; Spending Heatmap
        </p>
        <h1 className="mt-1 text-2xl font-normal tracking-[-0.02em] text-[#181b16] sm:text-3xl">
          Spending Overview &amp; Heatmap
        </h1>
        <p className="mt-1 text-xs text-[#585c58]">
          Was today&apos;s higher spending intentional? Which days, weeks and months account for most of my spending?
        </p>
      </div>

      {error && <ErrorBanner message={error} onRetry={() => void loadAll()} />}
      {feedback && (
        <div role="status" className="rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950">
          {feedback}
        </div>
      )}

      {/* #3 Unusual Expense Detection — Amber Review Card */}
      {alerts.map((alert) => {
        const isPlanned = alert.status === "PLANNED";
        const chartSeries = alert.fourWeekSeries.slice(-14).map((p) => ({
          date: p.date.slice(5),
          fullDate: p.date,
          amountRs: Number(BigInt(p.amountPaise) / 100n),
          isToday: p.date === alert.reviewDate,
          txIds: p.transactionIds,
        }));

        return (
          <section
            key={`${alert.reviewDate}-${alert.category}`}
            className={`rounded-[24px] border p-5 shadow-sm ${
              isPlanned ? "border-[#485735]/30 bg-[#f6faf3]" : "border-amber-300 bg-amber-50/90"
            }`}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  {isPlanned ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#e9f5eb] px-2.5 py-0.5 text-[11px] font-semibold text-[#1f5c2d]">
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Marked planned (stays in totals)
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-200 px-2.5 py-0.5 text-[11px] font-semibold text-amber-950">
                      <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                      Worth checking — Was this planned?
                    </span>
                  )}
                </div>
                <div className="mt-2 flex flex-wrap items-baseline gap-4">
                  <p className="text-lg font-semibold text-[#1e1e1c]">
                    {alert.category} today <span className="font-mono">{formatInrPaise(alert.observedPaise)}</span>
                  </p>
                  <p className="text-sm text-[#585c58]">
                    Usual daily spend <span className="font-mono font-medium">{formatInrPaise(alert.baselineDailyPaise)}</span>
                  </p>
                </div>
                <p className="mt-1 text-xs font-medium text-amber-900">
                  {formatInrPaise(alert.excessPaise)} above usual · {alert.multiplierText} ({alert.validDaysCount}-day baseline)
                </p>
              </div>
              {!isPlanned && (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void updateAnomalyStatus(alert, "PLANNED")}
                    className="min-h-[44px] rounded-full bg-[#292f21] px-4 text-xs font-semibold text-white"
                  >
                    Yes, planned
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedAnomalyDay({ date: alert.reviewDate, txIds: alert.fourWeekSeries[alert.fourWeekSeries.length - 1]?.transactionIds ?? [] })}
                    className="min-h-[44px] rounded-full border border-black/15 bg-white px-4 text-xs font-semibold text-[#1e1e1c]"
                  >
                    Review entries
                  </button>
                  <button
                    type="button"
                    onClick={() => void updateAnomalyStatus(alert, "SNOOZED")}
                    className="min-h-[44px] rounded-full border border-amber-400 bg-white px-4 text-xs font-semibold text-amber-950"
                  >
                    Remind me later
                  </button>
                </div>
              )}
            </div>

            <div className="mt-4 h-44 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartSeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(0,0,0,0.08)" />
                  <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 10 }} />
                  <Tooltip formatter={(val) => `₹${Number(val).toLocaleString("en-IN")}`} />
                  <Bar
                    dataKey="amountRs"
                    name="Daily spend (₹)"
                    radius={[4, 4, 0, 0]}
                    onClick={(entry) => {
                      const p = entry?.payload as { fullDate?: string; txIds?: string[] } | undefined;
                      if (p?.fullDate) setSelectedAnomalyDay({ date: p.fullDate, txIds: p.txIds ?? [] });
                    }}
                  >
                    {chartSeries.map((c, idx) => (
                      <Cell key={idx} fill={c.isToday ? (isPlanned ? "#485735" : "#d97706") : "#b7b1a7"} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
            <p className="mt-1 text-[10.5px] text-[#686c68]">Tap any bar to reveal that day&apos;s entries. Planned spikes stay visible in the chart and monthly total.</p>

            {selectedAnomalyDay && (
              <div className="mt-3 rounded-xl border border-black/10 bg-white p-3 text-xs">
                <div className="flex items-center justify-between font-semibold">
                  <span>Entries on {selectedAnomalyDay.date}</span>
                  <button type="button" onClick={() => setSelectedAnomalyDay(null)} className="underline">Close</button>
                </div>
                {selectedAnomalyDay.txIds.length === 0 ? (
                  <p className="mt-1 text-[#585c58]">No posted entries recorded on that day.</p>
                ) : (
                  <ul className="mt-1.5 space-y-1">
                    {selectedAnomalyDay.txIds.map((id) => {
                      const t = txMap[id];
                      return t ? (
                        <li key={id} className="flex justify-between font-mono">
                          <span className="font-sans">{t.merchantRaw || t.category}</span>
                          <span>{formatInrPaise(t.amountPaise)}</span>
                        </li>
                      ) : null;
                    })}
                  </ul>
                )}
              </div>
            )}
          </section>
        );
      })}

      {/* #21 Spending Heatmap */}
      {loading && !heatData ? (
        <LoadingSkeleton label="Loading spending heatmap" />
      ) : heatData && (
        <section className="rounded-[24px] border border-black/[0.08] bg-white p-5 shadow-sm sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2" role="group" aria-label="Granularity">
              {(["DAY", "WEEK", "MONTH"] as const).map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => {
                    setGranularity(g);
                    setSelectedCell(null);
                  }}
                  className={`min-h-[40px] rounded-full px-4 text-xs font-semibold ${
                    granularity === g ? "bg-[#c2410c] text-white" : "border border-black/15 bg-white text-[#1e1e1c]"
                  }`}
                >
                  {g === "DAY" ? "Day" : g === "WEEK" ? "Week" : "Month"}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <select
                aria-label="Filter by category"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="min-h-[40px] rounded-xl border border-black/15 bg-white px-3"
              >
                <option value="">All categories</option>
                {heatData.heatmap.availableCategories.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
              <select
                aria-label="Filter by account"
                value={accountFilter}
                onChange={(e) => setAccountFilter(e.target.value)}
                className="min-h-[40px] rounded-xl border border-black/15 bg-white px-3"
              >
                <option value="">All accounts</option>
                {heatData.heatmap.availableAccounts.map((a) => (
                  <option key={a} value={a}>{a}</option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setViewMode((v) => (v === "GRID" ? "LIST" : "GRID"))}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-black/15 bg-[#f7f8f5] px-3.5 font-semibold"
              >
                {viewMode === "GRID" ? <List className="h-3.5 w-3.5" aria-hidden="true" /> : <Calendar className="h-3.5 w-3.5" aria-hidden="true" />}
                {viewMode === "GRID" ? "Accessible List" : "Calendar Grid"}
              </button>
            </div>
          </div>

          {/* Summary & Legend */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#fff7ed] p-3.5 text-xs">
            <div className="flex flex-wrap gap-4 font-mono">
              <span>Purchases: <strong>{formatInrPaise(heatData.heatmap.totalPurchasesPaise)}</strong></span>
              <span>Refunds: <strong className="text-[#15803d]">−{formatInrPaise(heatData.heatmap.totalRefundsPaise)}</strong></span>
              <span>Net spend: <strong className="text-[#9a3412]">{formatInrPaise(heatData.heatmap.totalNetSpendPaise)}</strong></span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-[10.5px]">
              <span className="font-semibold text-[#7c2d12]">₹ Scale:</span>
              {heatData.heatmap.legendBands.map((b) => (
                <span key={b.band} className={`rounded border px-2 py-0.5 font-mono ${ORANGE_BANDS[b.band]}`}>
                  {b.band === 0 ? "₹0" : `${formatInrPaise(b.maxPaise)}`}
                </span>
              ))}
              <span className="rounded border border-emerald-400 bg-emerald-50 px-2 py-0.5 text-emerald-900">Credit</span>
              <span className="rounded border border-dashed border-black/30 bg-white px-2 py-0.5">Missing</span>
            </div>
          </div>

          {heatData.heatmap.cells.length === 0 ? (
            <EmptyState title="No spending records in range" description="Log expenses in Transactions or load demo data to view heatmap patterns." />
          ) : viewMode === "GRID" ? (
            <div className="grid grid-cols-4 gap-2 sm:grid-cols-7">
              {heatData.heatmap.cells.map((cell) => {
                const stateCls =
                  cell.state === "NET_CREDIT"
                    ? "bg-emerald-100 border-emerald-500 text-emerald-950"
                    : cell.state === "MISSING"
                      ? "bg-white border-dashed border-black/25 text-[#686c68]"
                      : cell.state === "FUTURE"
                        ? "bg-[#f4f4f2] border-black/10 text-[#9ca3af]"
                        : cell.state === "CONFIRMED_ZERO"
                          ? "bg-[#f4fdf6] border-[#485735]/30 text-[#292f21]"
                          : ORANGE_BANDS[cell.intensityBand];

                const stateText =
                  cell.state === "NET_CREDIT"
                    ? "Credit"
                    : cell.state === "MISSING"
                      ? "Missing"
                      : cell.state === "FUTURE"
                        ? "Future"
                        : cell.state === "CONFIRMED_ZERO"
                          ? "₹0 ok"
                          : formatInrPaise(cell.netSpendPaise);

                return (
                  <button
                    key={cell.key}
                    type="button"
                    onClick={() => setSelectedCell(cell)}
                    aria-label={`${cell.label}: ${stateText}, purchases ${formatInrPaise(cell.purchasesPaise)}, refunds ${formatInrPaise(cell.refundsPaise)}`}
                    className={`min-h-[68px] rounded-xl border p-2 text-left transition hover:ring-2 hover:ring-[#9a3412] focus-visible:ring-2 focus-visible:ring-[#1e1e1c] ${stateCls} ${
                      selectedCell?.key === cell.key ? "ring-2 ring-[#1e1e1c]" : ""
                    }`}
                  >
                    <div className="truncate font-mono text-[10px] opacity-85">{cell.label.length > 7 ? cell.label.slice(5) : cell.label}</div>
                    <div className="mt-1 font-mono text-xs font-bold">{stateText}</div>
                    {cell.isPartialPeriod && <div className="text-[9px] underline">Partial</div>}
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-black/10 text-[11px] uppercase text-[#686c68]">
                    <th className="py-2 pr-3">Period</th>
                    <th className="py-2 pr-3">State</th>
                    <th className="py-2 pr-3 text-right">Purchases</th>
                    <th className="py-2 pr-3 text-right">Refunds</th>
                    <th className="py-2 text-right">Net Spend</th>
                  </tr>
                </thead>
                <tbody>
                  {heatData.heatmap.cells.map((c) => (
                    <tr key={c.key} className="border-b border-black/5 cursor-pointer hover:bg-[#fff7ed]" onClick={() => setSelectedCell(c)}>
                      <td className="py-2 pr-3 font-mono">{c.label}{c.isPartialPeriod ? " (Partial)" : ""}</td>
                      <td className="py-2 pr-3">{c.state.replace(/_/g, " ")}</td>
                      <td className="py-2 pr-3 text-right font-mono">{formatInrPaise(c.purchasesPaise)}</td>
                      <td className="py-2 pr-3 text-right font-mono">{formatInrPaise(c.refundsPaise)}</td>
                      <td className="py-2 text-right font-mono font-semibold">{formatInrPaise(c.netSpendPaise)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {selectedCell && (
            <div className="rounded-2xl border border-[#ea580c]/30 bg-[#fffaf5] p-4 text-xs space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-semibold text-[#7c2d12]">
                  Detail: {selectedCell.label} ({selectedCell.state.replace(/_/g, " ")})
                </h3>
                <button type="button" onClick={() => setSelectedCell(null)} className="underline">Close</button>
              </div>
              <div className="flex flex-wrap gap-4 font-mono">
                <span>Purchases: <strong>{formatInrPaise(selectedCell.purchasesPaise)}</strong></span>
                <span>Refunds: <strong>−{formatInrPaise(selectedCell.refundsPaise)}</strong></span>
                <span>Net: <strong>{formatInrPaise(selectedCell.netSpendPaise)}</strong></span>
                {selectedCell.deltaFromPreviousPaise !== null && (
                  <span>vs previous: <strong>{selectedCell.deltaFromPreviousPaise.startsWith("-") ? "" : "+"}{formatInrPaise(selectedCell.deltaFromPreviousPaise)}</strong></span>
                )}
              </div>
              {selectedCell.categorySplit.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {selectedCell.categorySplit.map((cs) => (
                    <span key={cs.category} className="rounded-full border border-orange-200 bg-white px-2.5 py-0.5 font-mono">
                      {cs.category}: {formatInrPaise(cs.netPaise)}
                    </span>
                  ))}
                </div>
              )}
              {selectedCell.largestTransactions.length > 0 && (
                <ul className="space-y-1 border-t border-orange-200 pt-2">
                  {selectedCell.largestTransactions.map((t) => (
                    <li key={t.id} className="flex justify-between font-mono">
                      <span className="font-sans">{t.merchant} ({t.transactionType})</span>
                      <span>{t.transactionType === "REFUND" ? "−" : ""}{formatInrPaise(t.amountPaise)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </section>
      )}

      <AssumptionsFooter
        assumptions={[
          "Savings transfers, reversed entries, and duplicates are excluded from both anomaly detection and heatmap totals.",
          "Anomalies require at least 14 valid days in the previous 28 complete days (zero baselines never divide by zero).",
          "Marking an unusual expense as 'Planned' dismisses the amber alert without hiding or deleting the spending.",
        ]}
      />
    </div>
  );
}
