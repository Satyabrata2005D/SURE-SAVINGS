"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Download, FileSpreadsheet, FileText } from "lucide-react";
import { formatInrPaise } from "@/domain/money/money";
import { AssumptionsFooter, ErrorBanner, LoadingSkeleton } from "@/components/common/StateViews";

interface MonthlyReportPayload {
  monthKey: string;
  generatedAtIso: string;
  displayName: string;
  report: {
    monthKey: string;
    isPartialMonth: boolean;
    hasMissingData: boolean;
    missingDataNotes: string[];
    totalEarningsPaise: string;
    cashReceivedPaise: string;
    grossExpensesPaise: string;
    refundsPaise: string;
    totalExpensesNetPaise: string;
    netCashFlowBeforeSavingsPaise: string;
    recommendedSavingsPaise: string;
    reportedSavingsPaise: string;
    confirmedDepositsPaise: string;
    awaitingConfirmationPaise: string;
    categoryBreakdown: Array<{ category: string; netPaise: string }>;
    healthChangesText: string[];
  };
}

export default function MonthlyReportsPage() {
  const defaultMonth = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date()).slice(0, 7);
  const [month, setMonth] = useState(defaultMonth);
  const [data, setData] = useState<MonthlyReportPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exportMsg, setExportMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/reports/monthly?month=${encodeURIComponent(month)}`, { cache: "no-store" });
      const json = await res.json();
      if (!json.success) setError(json.error?.message || "Failed to load report preview.");
      else setData(json.data);
    } catch {
      setError("Network error while loading monthly report.");
    } finally {
      setLoading(false);
    }
  }, [month]);

  useEffect(() => {
    void load();
  }, [load]);

  async function exportLegacy(format: "CSV" | "XLSX") {
    setExportMsg(null);
    const res = await fetch("/api/v1/reports/exports", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ format, section: "FULL_SUMMARY" }),
    });
    const json = await res.json();
    if (json.success && json.data?.downloadUrl) {
      window.location.href = json.data.downloadUrl;
      setExportMsg(`${format} six-balance export generated.`);
    } else {
      setError(json.error?.message || `${format} export failed.`);
    }
  }

  const r = data?.report;
  const chartData = r
    ? [
        { name: "Earned", rs: Number(BigInt(r.totalEarningsPaise) / 100n) },
        { name: "Received", rs: Number(BigInt(r.cashReceivedPaise) / 100n) },
        { name: "Expenses (net)", rs: Number((BigInt(r.totalExpensesNetPaise) > 0n ? BigInt(r.totalExpensesNetPaise) : 0n) / 100n) },
        { name: "Recommended", rs: Number(BigInt(r.recommendedSavingsPaise) / 100n) },
      ]
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#485735]">
            A4 Searchable PDF · Embedded ₹ Font · Preview Matches Export
          </p>
          <h1 className="mt-1 text-2xl font-normal tracking-[-0.02em] text-[#181b16] sm:text-3xl">
            Monthly Financial Report Generator
          </h1>
          <p className="mt-1 text-xs text-[#585c58]">
            What did I earn, spend and actually save this month?
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="month"
            aria-label="Select report month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="min-h-[44px] rounded-xl border border-black/15 bg-white px-3 text-xs font-mono"
          />
          <a
            href={`/api/v1/reports/monthly/pdf?month=${encodeURIComponent(month)}`}
            download={`sure-savings-monthly-report-${month}.pdf`}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#292f21] px-5 text-xs font-semibold text-white hover:bg-black"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            Download PDF
          </a>
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={() => void load()} />}
      {exportMsg && (
        <div role="status" className="rounded-2xl border border-[#485735]/30 bg-[#f4fdf6] px-4 py-3 text-xs text-[#292f21]">
          {exportMsg}
        </div>
      )}

      {loading && !data ? (
        <LoadingSkeleton label="Building report preview" />
      ) : r && (
        <>
          <article className="rounded-[26px] border border-black/10 bg-white p-6 shadow-sm space-y-6">
            <header className="flex flex-wrap items-start justify-between gap-2 border-b border-black/10 pb-4">
              <div>
                <h2 className="text-lg font-semibold text-[#1e1e1c]">
                  Report Preview — {r.monthKey} {r.isPartialMonth && <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900">Partial month</span>}
                </h2>
                <p className="text-[11px] text-[#686c68]">
                  Generated {data.generatedAtIso.slice(0, 10)} · Sensitive identifiers (phone, email, PAN) omitted from PDF export
                </p>
              </div>
              <FileText className="h-6 w-6 text-[#485735]" aria-hidden="true" />
            </header>

            {/* Six-part Summary */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 text-xs">
              <div className="rounded-2xl bg-[#f6faf3] p-4">
                <p className="text-[#585c58]">Total earnings (work date)</p>
                <p className="mt-1 font-mono text-2xl font-semibold text-[#1e1e1c]">{formatInrPaise(r.totalEarningsPaise)}</p>
              </div>
              <div className="rounded-2xl bg-[#f4fdf6] p-4">
                <p className="text-[#585c58]">Cash received (receipt date)</p>
                <p className="mt-1 font-mono text-2xl font-semibold text-[#1f5c2d]">{formatInrPaise(r.cashReceivedPaise)}</p>
              </div>
              <div className="rounded-2xl bg-[#fff7ed] p-4">
                <p className="text-[#7c2d12]">Total expenses (net of refunds)</p>
                <p className="mt-1 font-mono text-2xl font-semibold text-[#9a3412]">{formatInrPaise(r.totalExpensesNetPaise)}</p>
                <p className="text-[10.5px] text-[#9a3412]/80">Refunds subtracted: {formatInrPaise(r.refundsPaise)}</p>
              </div>
              <div className="rounded-2xl bg-[#f8faf6] p-4">
                <p className="text-[#585c58]">Net cash flow before savings</p>
                <p className="mt-1 font-mono text-2xl font-semibold text-[#292f21]">{formatInrPaise(r.netCashFlowBeforeSavingsPaise)}</p>
              </div>
              <div className="rounded-2xl bg-violet-50 p-4">
                <p className="text-violet-900">Recommended savings</p>
                <p className="mt-1 font-mono text-2xl font-semibold text-violet-950">{formatInrPaise(r.recommendedSavingsPaise)}</p>
                <p className="text-[10.5px] text-violet-800">1 saved suggestion per day summed</p>
              </div>
              <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4">
                <p className="font-semibold text-amber-950">Reported vs Confirmed (separate)</p>
                <div className="mt-1 flex justify-between font-mono text-sm">
                  <span>Reported: <strong>{formatInrPaise(r.reportedSavingsPaise)}</strong></span>
                  <span>Confirmed: <strong>{formatInrPaise(r.confirmedDepositsPaise)}</strong></span>
                </div>
                <p className="mt-1 text-[11px] font-medium text-amber-900">
                  {formatInrPaise(r.awaitingConfirmationPaise)} awaiting confirmation (never added together)
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <div>
                <h3 className="text-sm font-semibold text-[#1e1e1c]">Income vs. Expense Overview</h3>
                <div className="mt-3 h-52 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(0,0,0,0.08)" />
                      <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                      <YAxis tick={{ fontSize: 10 }} />
                      <Tooltip formatter={(val) => `₹${Number(val).toLocaleString("en-IN")}`} />
                      <Bar dataKey="rs" name="Amount (₹)" fill="#485735" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="space-y-3 text-xs">
                <h3 className="text-sm font-semibold text-[#1e1e1c]">Category Breakdown (net of refunds)</h3>
                {r.categoryBreakdown.length === 0 ? (
                  <p className="text-[#686c68]">No posted expense categories in {r.monthKey}.</p>
                ) : (
                  <ul className="space-y-1.5">
                    {r.categoryBreakdown.map((c) => (
                      <li key={c.category} className="flex justify-between rounded-xl bg-[#f7f8f5] px-3 py-2 font-mono">
                        <span className="font-sans">{c.category}</span>
                        <strong>{formatInrPaise(c.netPaise)}</strong>
                      </li>
                    ))}
                  </ul>
                )}

                <div className="border-t border-black/10 pt-3">
                  <h3 className="text-sm font-semibold text-[#1e1e1c]">Changes in Financial Health</h3>
                  <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[#292f21]">
                    {r.healthChangesText.map((h, i) => <li key={i}>{h}</li>)}
                  </ul>
                </div>
              </div>
            </div>
          </article>

          {/* Existing Six-Balance CSV/XLSX Exports retained without rebuilding */}
          <section className="rounded-[24px] border border-black/[0.08] bg-white p-5 shadow-sm flex flex-wrap items-center justify-between gap-3 text-xs">
            <div>
              <h2 className="font-semibold text-[#1e1e1c]">Full Six-Balance Ledger Exports</h2>
              <p className="text-[#585c58]">Uses existing report export pipeline.</p>
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={() => void exportLegacy("CSV")} className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-black/15 bg-white px-4 font-semibold">
                <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" /> Export CSV
              </button>
              <button type="button" onClick={() => void exportLegacy("XLSX")} className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-black/15 bg-white px-4 font-semibold">
                <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" /> Export XLSX
              </button>
            </div>
          </section>

          <AssumptionsFooter
            assumptions={[
              "Earnings use work dates; cash received uses receipt dates.",
              "Reported savings and confirmed deposits stay in separate columns and are never summed together.",
              ...(r.missingDataNotes ?? []),
            ]}
          />
        </>
      )}
    </div>
  );
}
