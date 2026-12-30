"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CheckCircle2, PauseCircle, Trash2, Wallet } from "lucide-react";
import { formatInrPaise, parseDecimalRupeesToPaise } from "@/domain/money/money";
import { AssumptionsFooter, EmptyState, ErrorBanner, LoadingSkeleton } from "@/components/common/StateViews";
import { CsvImportPanel } from "@/components/income/CsvImportPanel";

interface EarningItem {
  id: string;
  workDate: string;
  sourceLabel: string;
  amountEarnedPaise: string;
  receiptStatus: "PAID_NOW" | "PARTIAL" | "UNPAID";
  expectedReceiptDate: string | null;
  outstandingPaise: string;
  receipts: Array<{ transactionId: string; receiptDate: string; amountPaise: string }>;
}

interface EarningsPayload {
  istToday: string;
  windowDays: number;
  sources: Array<{ id: string; source_name: string }>;
  today: { earnedPaise: string; receivedPaise: string; stillOwedPaise: string };
  totalStillOwedAllPaise: string;
  periodSummary: {
    fromDate: string;
    toDate: string;
    earnedPaise: string;
    receivedPaise: string;
    stillOwedPaise: string;
    recordedWorkdays: number;
    explicitNoWorkDays: number;
    missingDays: number;
    averagePerRecordedWorkdayPaise: string | null;
    bySource: Array<{ sourceLabel: string; earnedPaise: string; receivedPaise: string; owedPaise: string; entriesCount: number }>;
    weekdayBreakdown: Array<{ weekdayLabel: string; totalEarnedPaise: string; sampleDays: number; averagePaise: string | null }>;
    strongestWeekday: { weekdayLabel: string; averagePaise: string; sampleDays: number } | null;
    hasSufficientPatternData: boolean;
  };
  earnings: EarningItem[];
}

const QUICK_SOURCES = ["Delivery Shifts", "Design Freelance", "Tuition", "Consultation", "Repair Work"];

export default function DailyEarningsPage() {
  const [windowDays, setWindowDays] = useState<7 | 30>(7);
  const [data, setData] = useState<EarningsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const todayFallback = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  const [amountRupees, setAmountRupees] = useState("");
  const [sourceLabel, setSourceLabel] = useState("Delivery Shifts");
  const [workDate, setWorkDate] = useState(todayFallback);
  const [payMode, setPayMode] = useState<"PAID_NOW" | "PAY_LATER">("PAID_NOW");
  const [receivedNowRupees, setReceivedNowRupees] = useState("");
  const [receiptDate, setReceiptDate] = useState(todayFallback);
  const [expectedDate, setExpectedDate] = useState(todayFallback);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/income?days=${windowDays}`, { cache: "no-store" });
      const json = await res.json();
      if (!json.success) setError(json.error?.message || "Could not load earnings.");
      else setData(json.data);
    } catch {
      setError("Network error while loading earnings.");
    } finally {
      setLoading(false);
    }
  }, [windowDays]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleAddEarning(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setError(null);
    try {
      const amountPaise = parseDecimalRupeesToPaise(amountRupees).toString();
      const receivedNowPaise =
        payMode === "PAY_LATER" && receivedNowRupees.trim()
          ? parseDecimalRupeesToPaise(receivedNowRupees).toString()
          : "0";
      const receiptStatus =
        payMode === "PAID_NOW"
          ? "PAID_NOW"
          : BigInt(receivedNowPaise) > 0n
            ? "PARTIAL"
            : "UNPAID";

      const res = await fetch("/api/v1/income", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "ENTRY",
          sourceLabel,
          amountPaise,
          earningDate: workDate,
          receiptStatus,
          receivedNowPaise: receiptStatus === "PARTIAL" ? receivedNowPaise : undefined,
          receiptDate: receiptStatus !== "UNPAID" ? receiptDate : undefined,
          expectedReceiptDate: payMode === "PAY_LATER" ? expectedDate : undefined,
        }),
      });
      const json = await res.json();
      if (!json.success) {
        setError(json.error?.message || "Could not record earning.");
        return;
      }
      setAmountRupees("");
      setReceivedNowRupees("");
      setFeedback(
        `Recorded ${formatInrPaise(amountPaise)} earned on ${workDate} (${formatInrPaise(json.data.receivedPaise)} received, ${formatInrPaise(json.data.owedPaise)} owed).`,
      );
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid amount.");
    }
  }

  async function handleNoWorkToday() {
    setFeedback(null);
    const res = await fetch("/api/v1/income", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "NO_WORK_TODAY", localDate: workDate, noWorkConfirmed: true }),
    });
    const json = await res.json();
    if (json.success) {
      setFeedback(`Marked ${workDate} as "No work day" — kept distinct from missing days.`);
      await load();
    }
  }

  async function handleCollectRemaining(item: EarningItem) {
    setFeedback(null);
    const res = await fetch("/api/v1/income", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "COLLECT_RECEIPT",
        earningEntryId: item.id,
        amountPaise: item.outstandingPaise,
        receiptDate: data?.istToday || todayFallback,
      }),
    });
    const json = await res.json();
    if (!json.success) {
      setError(json.error?.message || "Could not collect receipt.");
      return;
    }
    setFeedback(
      `Collected ${formatInrPaise(item.outstandingPaise)} today — linked to original ${item.workDate} job without duplicating earnings.`,
    );
    await load();
  }

  async function handleDelete(id: string) {
    const res = await fetch("/api/v1/income", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "DELETE_ENTRY", earningEntryId: id }),
    });
    if ((await res.json()).success) {
      setFeedback("Entry removed and linked receipt reversed.");
      await load();
    }
  }

  const weekdayChartData = (data?.periodSummary.weekdayBreakdown ?? []).map((w) => ({
    day: `${w.weekdayLabel} (n=${w.sampleDays})`,
    avgRs: w.averagePaise ? Number(BigInt(w.averagePaise) / 100n) : 0,
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#485735]">
            Work Date vs. Receipt Date · Variable Income Log
          </p>
          <h1 className="mt-1 text-2xl font-normal tracking-[-0.02em] text-[#181b16] sm:text-3xl">
            Daily Earnings Tracker
          </h1>
          <p className="mt-1 text-xs text-[#585c58]">
            What did I earn today, and how much has actually arrived?
          </p>
        </div>
        <div className="flex gap-2" role="group" aria-label="View period">
          {([7, 30] as const).map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setWindowDays(d)}
              className={`min-h-[44px] rounded-full px-4 text-xs font-semibold ${
                windowDays === d ? "bg-[#292f21] text-white" : "border border-black/15 bg-white text-[#1e1e1c]"
              }`}
            >
              {d}-day view
            </button>
          ))}
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={() => void load()} />}
      {feedback && (
        <div role="status" className="rounded-2xl border border-[#485735]/30 bg-[#f4fdf6] px-4 py-3 text-xs text-[#292f21]">
          {feedback}
        </div>
      )}

      {loading && !data ? (
        <LoadingSkeleton label="Loading daily earnings" />
      ) : data && (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-black/[0.08] bg-white p-5 shadow-sm">
              <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#585c58]">Earned today</p>
              <p className="mt-1 font-mono text-2xl font-semibold text-[#1e1e1c] tabular-nums">
                {formatInrPaise(data.today.earnedPaise)}
              </p>
              <p className="mt-1 text-[11px] text-[#686c68]">By work date ({data.istToday})</p>
            </div>
            <div className="rounded-2xl border border-[#485735]/25 bg-[#f4fdf6] p-5 shadow-sm">
              <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#292f21]">Received today</p>
              <p className="mt-1 font-mono text-2xl font-semibold text-[#292f21] tabular-nums">
                {formatInrPaise(data.today.receivedPaise)}
              </p>
              <p className="mt-1 text-[11px] text-[#485735]">By receipt date (spendable cash)</p>
            </div>
            <div className="rounded-2xl border border-amber-300/60 bg-amber-50 p-5 shadow-sm">
              <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-amber-900">Still owed</p>
              <p className="mt-1 font-mono text-2xl font-semibold text-amber-950 tabular-nums">
                {formatInrPaise(data.totalStillOwedAllPaise)}
              </p>
              <p className="mt-1 text-[11px] text-amber-800">Uncollected earnings across all workdays</p>
            </div>
          </div>

          <section className="rounded-[24px] border border-black/[0.08] bg-white p-5 shadow-sm sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-base font-semibold text-[#1e1e1c]">
                <Wallet className="h-4 w-4 text-[#485735]" aria-hidden="true" />
                Record work performed
              </h2>
              <button
                type="button"
                onClick={() => void handleNoWorkToday()}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-black/15 bg-[#f8faf6] px-4 text-xs font-semibold text-[#292f21] hover:bg-[#ededd2]"
              >
                <PauseCircle className="h-4 w-4" aria-hidden="true" />
                No work today ({workDate})
              </button>
            </div>

            <form onSubmit={handleAddEarning} className="mt-4 space-y-4 text-xs">
              <div>
                <label htmlFor="earn-amt" className="block font-semibold text-[#1e1e1c]">Amount earned (₹)</label>
                <input
                  id="earn-amt"
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={amountRupees}
                  onChange={(e) => setAmountRupees(e.target.value)}
                  placeholder="0"
                  className="mt-1 w-full rounded-2xl border border-black/15 px-4 py-3 font-mono text-2xl font-semibold text-[#1e1e1c]"
                />
              </div>

              <div className="flex flex-wrap gap-2">
                {QUICK_SOURCES.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setSourceLabel(s)}
                    className={`min-h-[40px] rounded-full px-3.5 text-xs font-medium ${
                      sourceLabel === s ? "bg-[#292f21] text-white" : "border border-black/15 bg-white text-[#1e1e1c]"
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <label>
                  <span className="font-medium text-[#1e1e1c]">Source / client</span>
                  <input
                    required
                    value={sourceLabel}
                    onChange={(e) => setSourceLabel(e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-black/15 px-3"
                  />
                </label>
                <label>
                  <span className="font-medium text-[#1e1e1c]">Work date</span>
                  <input
                    type="date"
                    required
                    value={workDate}
                    onChange={(e) => setWorkDate(e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-black/15 px-3"
                  />
                </label>
                <div>
                  <span className="block font-medium text-[#1e1e1c]">Payment timing</span>
                  <div className="mt-1 grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPayMode("PAID_NOW")}
                      className={`min-h-[44px] rounded-xl font-semibold ${
                        payMode === "PAID_NOW" ? "bg-[#485735] text-white" : "border border-black/15 bg-white"
                      }`}
                    >
                      Paid now
                    </button>
                    <button
                      type="button"
                      onClick={() => setPayMode("PAY_LATER")}
                      className={`min-h-[44px] rounded-xl font-semibold ${
                        payMode === "PAY_LATER" ? "bg-amber-700 text-white" : "border border-black/15 bg-white"
                      }`}
                    >
                      Pay later
                    </button>
                  </div>
                </div>
              </div>

              {payMode === "PAY_LATER" && (
                <div className="grid grid-cols-1 gap-3 rounded-2xl border border-amber-200 bg-amber-50/70 p-3.5 sm:grid-cols-3">
                  <label>
                    <span className="font-medium text-amber-950">Received now (optional ₹)</span>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={receivedNowRupees}
                      onChange={(e) => setReceivedNowRupees(e.target.value)}
                      placeholder="0 (leave blank if unpaid)"
                      className="mt-1 min-h-[44px] w-full rounded-xl border border-amber-300 bg-white px-3 font-mono"
                    />
                  </label>
                  <label>
                    <span className="font-medium text-amber-950">Receipt date (if partial)</span>
                    <input
                      type="date"
                      value={receiptDate}
                      onChange={(e) => setReceiptDate(e.target.value)}
                      className="mt-1 min-h-[44px] w-full rounded-xl border border-amber-300 bg-white px-3"
                    />
                  </label>
                  <label>
                    <span className="font-medium text-amber-950">Expected full receipt date</span>
                    <input
                      type="date"
                      value={expectedDate}
                      onChange={(e) => setExpectedDate(e.target.value)}
                      className="mt-1 min-h-[44px] w-full rounded-xl border border-amber-300 bg-white px-3"
                    />
                  </label>
                </div>
              )}

              <button
                type="submit"
                className="min-h-[44px] rounded-full bg-[#1e1e1c] px-6 text-xs font-semibold text-white hover:bg-[#292f21]"
              >
                Save earning entry
              </button>
            </form>
          </section>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <section className="rounded-[24px] border border-black/[0.08] bg-white p-5 shadow-sm">
              <h2 className="text-sm font-semibold text-[#1e1e1c]">
                Weekday averages ({windowDays}d · {data.periodSummary.recordedWorkdays} workdays,{" "}
                {data.periodSummary.explicitNoWorkDays} no-work, {data.periodSummary.missingDays} blank)
              </h2>
              {data.periodSummary.strongestWeekday ? (
                <p className="mt-1 text-xs text-[#485735]">
                  Strongest weekday: <strong>{data.periodSummary.strongestWeekday.weekdayLabel}</strong> (avg{" "}
                  {formatInrPaise(data.periodSummary.strongestWeekday.averagePaise)}, n=
                  {data.periodSummary.strongestWeekday.sampleDays} day{data.periodSummary.strongestWeekday.sampleDays === 1 ? "" : "s"}).
                </p>
              ) : (
                <p className="mt-1 text-xs text-[#686c68]">
                  Record at least 4 workdays to highlight stronger weekdays reliably.
                </p>
              )}
              <div className="mt-4 h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={weekdayChartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(0,0,0,0.08)" />
                    <XAxis dataKey="day" tick={{ fontSize: 10 }} />
                    <YAxis tick={{ fontSize: 10 }} />
                    <Tooltip formatter={(val) => `₹${Number(val).toLocaleString("en-IN")}`} />
                    <Bar dataKey="avgRs" name="Avg earned (₹)" fill="#485735" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>

            <section className="rounded-[24px] border border-black/[0.08] bg-white p-5 shadow-sm">
              <h2 className="text-sm font-semibold text-[#1e1e1c]">Source breakdown ({windowDays} days)</h2>
              {data.periodSummary.bySource.length === 0 ? (
                <div className="mt-3">
                  <EmptyState title="No earnings logged yet" description="Add your first job above to see totals per source." />
                </div>
              ) : (
                <div className="mt-3 space-y-2 text-xs">
                  {data.periodSummary.bySource.map((s) => (
                    <div key={s.sourceLabel} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#f7f8f5] px-3.5 py-2.5">
                      <div>
                        <p className="font-semibold text-[#1e1e1c]">{s.sourceLabel}</p>
                        <p className="text-[11px] text-[#686c68]">{s.entriesCount} entry(ies)</p>
                      </div>
                      <div className="text-right font-mono">
                        <p className="font-semibold text-[#1e1e1c]">{formatInrPaise(s.earnedPaise)} earned</p>
                        <p className="text-[11px] text-[#485735]">
                          {formatInrPaise(s.receivedPaise)} recv · {formatInrPaise(s.owedPaise)} owed
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          <section className="rounded-[24px] border border-black/[0.08] bg-white p-5 shadow-sm">
            <h2 className="text-sm font-semibold text-[#1e1e1c]">Daily log &amp; linked receipts</h2>
            {data.earnings.length === 0 ? (
              <div className="mt-3">
                <EmptyState title="No entries recorded" description="Work entries appear here with their linked cash receipts." />
              </div>
            ) : (
              <div className="mt-3 space-y-2.5 text-xs">
                {data.earnings.map((item) => {
                  const owed = BigInt(item.outstandingPaise) > 0n;
                  return (
                    <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-black/[0.08] p-3.5">
                      <div>
                        <p className="font-semibold text-[#1e1e1c]">
                          {item.sourceLabel} · <span className="font-mono">{formatInrPaise(item.amountEarnedPaise)}</span>
                        </p>
                        <p className="text-[11px] text-[#585c58]">
                          Work date: {item.workDate} · Status: <strong>{owed ? `STILL OWED ${formatInrPaise(item.outstandingPaise)}` : "FULLY RECEIVED"}</strong>
                          {item.expectedReceiptDate && owed ? ` · Due ${item.expectedReceiptDate}` : ""}
                        </p>
                        {item.receipts.length > 0 && (
                          <p className="mt-0.5 text-[10.5px] text-[#485735]">
                            Receipts: {item.receipts.map((r) => `${formatInrPaise(r.amountPaise)} on ${r.receiptDate}`).join(", ")}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        {owed && (
                          <button
                            type="button"
                            onClick={() => void handleCollectRemaining(item)}
                            className="inline-flex min-h-[40px] items-center gap-1 rounded-full bg-[#485735] px-3.5 text-xs font-semibold text-white"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            Collect {formatInrPaise(item.outstandingPaise)}
                          </button>
                        )}
                        <button
                          type="button"
                          aria-label={`Delete ${item.sourceLabel} entry`}
                          onClick={() => void handleDelete(item.id)}
                          className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-full border border-black/15 text-[#585c58] hover:bg-red-50 hover:text-red-700"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <CsvImportPanel defaultSourceId={data.sources[0]?.id ?? ""} onImported={load} />

          <AssumptionsFooter
            asOfLabel={`As of ${data.istToday}`}
            assumptions={[
              "Work dates drive earnings totals and weekday trends; receipt dates drive spendable cash.",
              "Collecting a later payment links to the original job without counting the earning twice.",
              "Explicit 'No work today' days are kept distinct from blank/missing days.",
            ]}
          />
        </>
      )}
    </div>
  );
}
