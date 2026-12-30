"use client";

import React, { useCallback, useEffect, useState } from "react";
import { AlertTriangle, CalendarClock, CheckCircle2, Clock, Trash2 } from "lucide-react";
import { formatInrPaise, parseDecimalRupeesToPaise } from "@/domain/money/money";
import { AssumptionsFooter, EmptyState, ErrorBanner, LoadingSkeleton } from "@/components/common/StateViews";

interface BillForecastRow {
  billId: string;
  title: string;
  category: string;
  dueDate: string;
  expectedAmountPaise: string;
  paidAmountPaise: string;
  unpaidAmountPaise: string;
  isPaid: boolean;
  isOverdue: boolean;
  status: "PAID" | "COVERED" | "DEPENDS_ON_INCOME" | "SHORTFALL";
  cashBeforeBillPaise: string;
  projectedBalanceAfterPaise: string;
  projectedBalanceWithIncomeAfterPaise: string;
  shortfallPaise: string;
  fundingCalculation: string[];
}

interface BillsPayload {
  istToday: string;
  horizonEndDate: string;
  availableCashPaise: string;
  forecast: {
    rows: BillForecastRow[];
    firstShortfall: BillForecastRow | null;
    totalUnpaidPaise: string;
  };
  suggestions: Array<{
    merchantNormalized: string;
    displayName: string;
    suggestedCategory: string;
    expectedAmountPaise: string;
    nextDueDate: string;
    occurrencesCount: number;
  }>;
}

const CATEGORIES = ["RENT", "ELECTRICITY", "EMI", "INTERNET", "EDUCATION", "OTHER"] as const;

export default function BillsPredictorPage() {
  const [data, setData] = useState<BillsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);

  const todayFallback = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>("RENT");
  const [amountRupees, setAmountRupees] = useState("");
  const [dueDate, setDueDate] = useState(todayFallback);
  const [recurrence, setRecurrence] = useState<"ONE_TIME" | "MONTHLY" | "QUARTERLY" | "YEARLY">("MONTHLY");
  const [reminderDays, setReminderDays] = useState("2");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/bills?horizonDays=35", { cache: "no-store" });
      const json = await res.json();
      if (!json.success) setError(json.error?.message || "Could not load bills.");
      else setData(json.data);
    } catch {
      setError("Network error while loading bills.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleCreateBill(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setError(null);
    const res = await fetch("/api/v1/bills", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "CREATE",
        title,
        category,
        expectedAmountPaise: parseDecimalRupeesToPaise(amountRupees).toString(),
        dueDate,
        recurrence,
        isEssential: category !== "OTHER",
        reminderDaysBefore: Number(reminderDays) || 0,
      }),
    });
    const json = await res.json();
    if (!json.success) setError(json.error?.message || "Failed to add bill.");
    else {
      setTitle("");
      setAmountRupees("");
      setFeedback("Bill added and cashflow coverage recalculated.");
      await load();
    }
  }

  async function handleMatchPayment(row: BillForecastRow) {
    setFeedback(null);
    const res = await fetch("/api/v1/bills", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "MATCH_PAYMENT",
        billId: row.billId,
        createNewPayment: true,
        amountPaise: row.unpaidAmountPaise,
        paymentDate: data?.istToday || todayFallback,
      }),
    });
    const json = await res.json();
    if (json.success) {
      setFeedback(`Matched payment for ${row.title}. Available cash reduced once; remaining bill projections stay identical.`);
      await load();
    } else setError(json.error?.message || "Could not match payment.");
  }

  async function handleArchive(billId: string) {
    const res = await fetch("/api/v1/bills", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "ARCHIVE", billId }),
    });
    if ((await res.json()).success) await load();
  }

  async function handleConfirmSuggestion(s: BillsPayload["suggestions"][number]) {
    const res = await fetch("/api/v1/bills", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "CREATE",
        title: s.displayName,
        category: s.suggestedCategory,
        expectedAmountPaise: s.expectedAmountPaise,
        dueDate: s.nextDueDate,
        recurrence: "MONTHLY",
        isEssential: true,
      }),
    });
    if ((await res.json()).success) {
      setFeedback(`Confirmed recurring bill: ${s.displayName}.`);
      await load();
    }
  }

  const statusMeta = (status: BillForecastRow["status"]) => {
    switch (status) {
      case "PAID":
        return { label: "Paid", cls: "bg-[#e9f5eb] text-[#1f5c2d]", icon: CheckCircle2 };
      case "COVERED":
        return { label: "Covered", cls: "bg-[#e9f5eb] text-[#1f5c2d]", icon: CheckCircle2 };
      case "DEPENDS_ON_INCOME":
        return { label: "Depends on income", cls: "bg-amber-100 text-amber-900", icon: Clock };
      default:
        return { label: "Shortfall", cls: "bg-red-100 text-red-900", icon: AlertTriangle };
    }
  };

  const rowsForSelected = selectedDate
    ? (data?.forecast.rows ?? []).filter((r) => r.dueDate === selectedDate)
    : (data?.forecast.rows ?? []);

  // Build simple calendar days for current month from istToday
  const baseYm = (data?.istToday || todayFallback).slice(0, 7);
  const [by, bm] = baseYm.split("-").map(Number);
  const daysInMonth = new Date(Date.UTC(by, bm, 0)).getUTCDate();
  const billByDay = new Map<string, BillForecastRow[]>();
  for (const r of data?.forecast.rows ?? []) {
    const arr = billByDay.get(r.dueDate) ?? [];
    arr.push(r);
    billByDay.set(r.dueDate, arr);
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#485735]">
          Due-Date Cash Projection · Never Uses Future Income for Earlier Bills
        </p>
        <h1 className="mt-1 text-2xl font-normal tracking-[-0.02em] text-[#181b16] sm:text-3xl">
          Smart Bill &amp; Commitment Predictor
        </h1>
        <p className="mt-1 text-xs text-[#585c58]">Will I have enough when each bill is due?</p>
      </div>

      {error && <ErrorBanner message={error} onRetry={() => void load()} />}
      {feedback && (
        <div role="status" className="rounded-2xl border border-[#485735]/30 bg-[#f4fdf6] px-4 py-3 text-xs text-[#292f21]">
          {feedback}
        </div>
      )}

      {loading && !data ? (
        <LoadingSkeleton />
      ) : data && (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-black/[0.08] bg-white p-5">
              <p className="text-[11px] uppercase text-[#686c68]">Available cash today</p>
              <p className="mt-1 font-mono text-2xl font-semibold text-[#1e1e1c]">{formatInrPaise(data.availableCashPaise)}</p>
            </div>
            <div className="rounded-2xl border border-black/[0.08] bg-white p-5">
              <p className="text-[11px] uppercase text-[#686c68]">Total unpaid commitments</p>
              <p className="mt-1 font-mono text-2xl font-semibold text-[#1e1e1c]">{formatInrPaise(data.forecast.totalUnpaidPaise)}</p>
            </div>
            <div className={`rounded-2xl border p-5 ${data.forecast.firstShortfall ? "border-red-300 bg-red-50" : "border-[#485735]/25 bg-[#f4fdf6]"}`}>
              <p className="text-[11px] uppercase text-[#585c58]">First cash gap</p>
              <p className="mt-1 font-mono text-xl font-semibold text-[#1e1e1c]">
                {data.forecast.firstShortfall
                  ? `${data.forecast.firstShortfall.dueDate} (${formatInrPaise(
                      data.forecast.firstShortfall.shortfallPaise !== "0"
                        ? data.forecast.firstShortfall.shortfallPaise
                        : data.forecast.firstShortfall.projectedBalanceAfterPaise.replace("-", ""),
                    )})`
                  : "All upcoming bills covered"}
              </p>
            </div>
          </div>

          {data.suggestions.length > 0 && (
            <section className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs">
              <p className="font-semibold text-amber-950">Suggested recurring commitments detected (please confirm):</p>
              <div className="mt-2 space-y-2">
                {data.suggestions.map((s) => (
                  <div key={s.merchantNormalized} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white p-3">
                    <span>
                      <strong>{s.displayName}</strong> · {s.suggestedCategory} · {formatInrPaise(s.expectedAmountPaise)} (seen {s.occurrencesCount}×, next est. {s.nextDueDate})
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleConfirmSuggestion(s)}
                      className="min-h-[38px] rounded-full bg-[#292f21] px-4 font-semibold text-white"
                    >
                      Confirm schedule
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <section className="rounded-[24px] border border-black/[0.08] bg-white p-5 shadow-sm lg:col-span-5">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-[#1e1e1c]">
                  <CalendarClock className="h-4 w-4 text-[#485735]" aria-hidden="true" />
                  {baseYm} Calendar
                </h2>
                {selectedDate && (
                  <button type="button" onClick={() => setSelectedDate(null)} className="text-xs text-[#485735] underline">
                    Show all
                  </button>
                )}
              </div>
              <div className="mt-3 grid grid-cols-7 gap-1.5 text-center text-[10.5px]">
                {Array.from({ length: daysInMonth }, (_, i) => {
                  const dayNum = i + 1;
                  const iso = `${baseYm}-${String(dayNum).padStart(2, "0")}`;
                  const dayBills = billByDay.get(iso) ?? [];
                  const hasShort = dayBills.some((b) => b.status === "SHORTFALL");
                  const hasDep = dayBills.some((b) => b.status === "DEPENDS_ON_INCOME");
                  const cls = hasShort
                    ? "border-red-400 bg-red-100 text-red-950 font-bold"
                    : hasDep
                      ? "border-amber-400 bg-amber-100 text-amber-950 font-bold"
                      : dayBills.length > 0
                        ? "border-[#485735] bg-[#e9f5eb] text-[#1f5c2d] font-bold"
                        : "border-black/[0.08] bg-[#fafaf8] text-[#585c58]";
                  return (
                    <button
                      key={iso}
                      type="button"
                      onClick={() => setSelectedDate(iso)}
                      aria-label={`${iso}${dayBills.length ? `: ${dayBills.length} bill(s)` : ""}`}
                      className={`min-h-[44px] rounded-xl border p-1 transition ${cls} ${selectedDate === iso ? "ring-2 ring-[#1e1e1c]" : ""}`}
                    >
                      <div>{dayNum}</div>
                      {dayBills.length > 0 && <div className="text-[9px]">{dayBills.length}•</div>}
                    </button>
                  );
                })}
              </div>
            </section>

            <section className="rounded-[24px] border border-black/[0.08] bg-white p-5 shadow-sm lg:col-span-7">
              <h2 className="text-sm font-semibold text-[#1e1e1c]">Add a bill or commitment</h2>
              <form onSubmit={handleCreateBill} className="mt-3 grid grid-cols-1 gap-3 text-xs sm:grid-cols-3">
                <label>
                  <span>Title</span>
                  <input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. House Rent" className="mt-1 min-h-[44px] w-full rounded-xl border border-black/15 px-3" />
                </label>
                <label>
                  <span>Category</span>
                  <select value={category} onChange={(e) => setCategory(e.target.value as (typeof CATEGORIES)[number])} className="mt-1 min-h-[44px] w-full rounded-xl border border-black/15 bg-white px-3">
                    {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </label>
                <label>
                  <span>Expected amount (₹)</span>
                  <input type="number" step="0.01" min="1" required value={amountRupees} onChange={(e) => setAmountRupees(e.target.value)} className="mt-1 min-h-[44px] w-full rounded-xl border border-black/15 px-3 font-mono" />
                </label>
                <label>
                  <span>Due date</span>
                  <input type="date" required value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="mt-1 min-h-[44px] w-full rounded-xl border border-black/15 px-3" />
                </label>
                <label>
                  <span>Recurrence</span>
                  <select value={recurrence} onChange={(e) => setRecurrence(e.target.value as typeof recurrence)} className="mt-1 min-h-[44px] w-full rounded-xl border border-black/15 bg-white px-3">
                    <option value="ONE_TIME">One-time</option>
                    <option value="MONTHLY">Monthly</option>
                    <option value="QUARTERLY">Quarterly</option>
                    <option value="YEARLY">Yearly</option>
                  </select>
                </label>
                <label>
                  <span>Reminder (days before)</span>
                  <input type="number" min="0" max="30" value={reminderDays} onChange={(e) => setReminderDays(e.target.value)} className="mt-1 min-h-[44px] w-full rounded-xl border border-black/15 px-3 font-mono" />
                </label>
                <button type="submit" className="sm:col-span-3 min-h-[44px] rounded-full bg-[#1e1e1c] font-semibold text-white">
                  Save commitment
                </button>
              </form>
            </section>
          </div>

          <section className="rounded-[24px] border border-black/[0.08] bg-white p-5 shadow-sm">
            <h2 className="text-sm font-semibold text-[#1e1e1c]">
              {selectedDate ? `Bills due on ${selectedDate}` : "Chronological commitment forecast"}
            </h2>
            {rowsForSelected.length === 0 ? (
              <div className="mt-3">
                <EmptyState title="No bills in this view" description="Add rent, electricity, EMIs, internet, or fees above to see whether cash covers each due date." />
              </div>
            ) : (
              <div className="mt-3 space-y-3 text-xs">
                {rowsForSelected.map((r) => {
                  const meta = statusMeta(r.status);
                  const Icon = meta.icon;
                  return (
                    <div key={r.billId} className="rounded-2xl border border-black/[0.09] p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-[#1e1e1c] text-sm">{r.title}</span>
                            <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${meta.cls}`}>
                              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                              {meta.label}
                            </span>
                            {r.isOverdue && <span className="rounded-full bg-red-700 px-2 py-0.5 text-[10px] font-semibold text-white">Overdue</span>}
                          </div>
                          <p className="mt-1 text-[11px] text-[#585c58]">
                            Due {r.dueDate} · Expected {formatInrPaise(r.expectedAmountPaise)} · Paid {formatInrPaise(r.paidAmountPaise)} · Unpaid {formatInrPaise(r.unpaidAmountPaise)}
                          </p>
                          <p className="mt-0.5 font-mono text-[11px] text-[#292f21]">
                            Est. balance after (cash only): <strong>{formatInrPaise(r.projectedBalanceAfterPaise)}</strong> · With expected receipts: <strong>{formatInrPaise(r.projectedBalanceWithIncomeAfterPaise)}</strong>
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          {!r.isPaid && (
                            <button
                              type="button"
                              onClick={() => void handleMatchPayment(r)}
                              className="min-h-[40px] rounded-full bg-[#485735] px-4 font-semibold text-white"
                            >
                              Mark paid &amp; match
                            </button>
                          )}
                          <button
                            type="button"
                            aria-label={`Archive ${r.title}`}
                            onClick={() => void handleArchive(r.billId)}
                            className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-full border border-black/15 text-[#585c58] hover:bg-red-50 hover:text-red-700"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <AssumptionsFooter
            assumptions={[
              "Bills are projected strictly in due-date order; expected client income is never used to cover earlier bills.",
              "Once a payment is matched to a transaction, only the unpaid remainder is projected.",
            ]}
          />
        </>
      )}
    </div>
  );
}
