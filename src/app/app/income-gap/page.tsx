"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Hourglass, ShieldCheck } from "lucide-react";
import { formatInrPaise } from "@/domain/money/money";
import { AssumptionsFooter, EmptyState, ErrorBanner, LoadingSkeleton } from "@/components/common/StateViews";

interface GapTimelineRow {
  dayNumber: number;
  date: string;
  openingBalancePaise: string;
  dailyEssentialCostPaise: string;
  billsDueToday: Array<{ id: string; title: string; amountPaise: string }>;
  billsTotalPaise: string;
  incomeTodayPaise: string;
  closingBalancePaise: string;
  isShortfall: boolean;
}

interface GapResult {
  displayLabel: string;
  fullDaysCovered: number;
  missingExpenseData: boolean;
  firstShortfall: {
    dayNumber: number;
    date: string;
    uncoveredAmountPaise: string;
    triggeringBills: Array<{ id: string; title: string; amountPaise: string }>;
  } | null;
  timeline: GapTimelineRow[];
  assumptions: string[];
}

interface GapPayload {
  istToday: string;
  lastBalanceUpdatedAt: string | null;
  includeReserve: boolean;
  availableCashPaise: string;
  accessibleEmergencyReservePaise: string;
  lockedEmergencyDisclosedPaise: string;
  active: GapResult;
  cashOnly: GapResult;
  withReserve: GapResult;
  delayedInvoiceComparison: GapResult | null;
  selectableInvoices: Array<{ id: string; label: string; expectedReceiptDate: string; amountPaise: string }>;
}

export default function IncomeGapPage() {
  const [includeReserve, setIncludeReserve] = useState(false);
  const [data, setData] = useState<GapPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/income-gap?includeReserve=${includeReserve}&horizonDays=30`, { cache: "no-store" });
      const json = await res.json();
      if (!json.success) setError(json.error?.message || "Could not load income gap prediction.");
      else setData(json.data);
    } catch {
      setError("Network error while calculating income gap.");
    } finally {
      setLoading(false);
    }
  }, [includeReserve]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#485735]">
            Zero-Income Runway Depletion · Read-Only Forecast
          </p>
          <h1 className="mt-1 text-2xl font-normal tracking-[-0.02em] text-[#181b16] sm:text-3xl">
            Income Gap Predictor
          </h1>
          <p className="mt-1 text-xs text-[#585c58]">
            When would my cash run short if no new income arrived?
          </p>
        </div>
        <div className="flex gap-2" role="group" aria-label="Reserve toggle">
          <button
            type="button"
            onClick={() => setIncludeReserve(false)}
            className={`min-h-[44px] rounded-full px-4 text-xs font-semibold ${
              !includeReserve ? "bg-[#292f21] text-white" : "border border-black/15 bg-white text-[#1e1e1c]"
            }`}
          >
            Available cash only
          </button>
          <button
            type="button"
            onClick={() => setIncludeReserve(true)}
            className={`min-h-[44px] rounded-full px-4 text-xs font-semibold ${
              includeReserve ? "bg-[#15803d] text-white" : "border border-black/15 bg-white text-[#1e1e1c]"
            }`}
          >
            Include emergency reserve
          </button>
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={() => void load()} />}

      {loading && !data ? (
        <LoadingSkeleton />
      ) : data && (
        <>
          {data.active.missingExpenseData ? (
            <EmptyState
              title="Essential expense data missing"
              description="Enter and confirm your monthly essential budget in Emergency Shield before estimating how many full days your cash lasts."
              action={
                <Link href="/app/emergency" className="inline-flex min-h-[44px] items-center rounded-full bg-[#292f21] px-5 text-xs font-semibold text-white">
                  Review essentials
                </Link>
              }
            />
          ) : (
            <>
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                <div className="rounded-[24px] bg-[#292f21] p-6 text-white lg:col-span-2">
                  <div className="flex items-center gap-2 text-xs uppercase tracking-[0.12em] text-[#c9df96]">
                    <Hourglass className="h-4 w-4" aria-hidden="true" />
                    {includeReserve ? "Cash + Accessible Emergency Reserve" : "Available Cash Only (Strict No-Income)"}
                  </div>
                  <p className="mt-2 text-3xl font-semibold tabular-nums">{data.active.displayLabel}</p>
                  {data.active.firstShortfall ? (
                    <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-red-600/90 px-3 py-1 text-xs font-semibold">
                      <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                      First shortfall: Day {data.active.firstShortfall.dayNumber} ({data.active.firstShortfall.date}) · Short by {formatInrPaise(data.active.firstShortfall.uncoveredAmountPaise)}
                    </p>
                  ) : (
                    <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-emerald-600/90 px-3 py-1 text-xs font-semibold">
                      <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                      Covers full 30-day horizon without new income
                    </p>
                  )}
                  <div className="mt-4 flex flex-wrap gap-5 border-t border-white/15 pt-3 text-xs font-mono text-[#ededd2]">
                    <span>Cash only: <strong>{data.cashOnly.displayLabel}</strong></span>
                    <span>With reserve: <strong>{data.withReserve.displayLabel}</strong></span>
                    {data.delayedInvoiceComparison && (
                      <span>With delayed invoice: <strong>{data.delayedInvoiceComparison.displayLabel}</strong></span>
                    )}
                  </div>
                </div>

                <div className="rounded-[24px] border border-black/[0.08] bg-white p-5 space-y-2 text-xs">
                  <p className="font-semibold text-[#1e1e1c]">Accessible balances used</p>
                  <div className="flex justify-between font-mono">
                    <span className="font-sans text-[#585c58]">Available cash</span>
                    <strong>{formatInrPaise(data.availableCashPaise)}</strong>
                  </div>
                  <div className="flex justify-between font-mono">
                    <span className="font-sans text-[#585c58]">Unlocked reserve</span>
                    <strong>{formatInrPaise(data.accessibleEmergencyReservePaise)}</strong>
                  </div>
                  {BigInt(data.lockedEmergencyDisclosedPaise) > 0n && (
                    <div className="flex justify-between font-mono text-amber-900">
                      <span className="font-sans">Locked (excluded)</span>
                      <span>{formatInrPaise(data.lockedEmergencyDisclosedPaise)}</span>
                    </div>
                  )}
                  <p className="pt-2 text-[10.5px] text-[#686c68]">
                    Last balance update: {data.lastBalanceUpdatedAt ? new Date(data.lastBalanceUpdatedAt).toLocaleString("en-IN") : "Not yet updated"}
                  </p>
                </div>
              </div>

              <section className="rounded-[24px] border border-black/[0.08] bg-white p-5 shadow-sm">
                <h2 className="text-sm font-semibold text-[#1e1e1c]">Daily balance timeline</h2>
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-black/10 text-[11px] uppercase text-[#686c68]">
                        <th className="py-2 pr-3">Day</th>
                        <th className="py-2 pr-3">Date</th>
                        <th className="py-2 pr-3 text-right">Opening</th>
                        <th className="py-2 pr-3 text-right">Daily Essentials</th>
                        <th className="py-2 pr-3">Bills Due</th>
                        <th className="py-2 text-right">Closing</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.active.timeline.map((row) => (
                        <tr key={row.date} className={`border-b border-black/5 ${row.isShortfall ? "bg-red-50 font-semibold text-red-900" : ""}`}>
                          <td className="py-2 pr-3 font-mono">Day {row.dayNumber}</td>
                          <td className="py-2 pr-3 font-mono">{row.date}</td>
                          <td className="py-2 pr-3 text-right font-mono">{formatInrPaise(row.openingBalancePaise)}</td>
                          <td className="py-2 pr-3 text-right font-mono">−{formatInrPaise(row.dailyEssentialCostPaise)}</td>
                          <td className="py-2 pr-3">
                            {row.billsDueToday.length > 0
                              ? row.billsDueToday.map((b) => `${b.title} (−${formatInrPaise(b.amountPaise)})`).join(", ")
                              : "—"}
                          </td>
                          <td className="py-2 text-right font-mono">{formatInrPaise(row.closingBalancePaise)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          )}

          <AssumptionsFooter
            asOfLabel={`As of ${data.istToday}`}
            assumptions={data.active.assumptions}
          />
        </>
      )}
    </div>
  );
}
