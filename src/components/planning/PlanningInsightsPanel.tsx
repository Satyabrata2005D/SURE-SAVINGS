"use client";

import React, { useEffect, useState } from "react";
import { Activity, Flame, Layers, ShieldAlert, Smartphone, Sparkles, TrendingUp } from "lucide-react";
import { formatInrPaise, parseDecimalRupeesToPaise } from "@/domain/money/money";

interface InsightsData {
  cashflow: {
    windowStartDate: string;
    windowEndDate: string;
    periodDays: number;
    periodIncomePaise: string;
    lifetimeIncomePaise: string;
    rawExpensesPaise: string;
    normalizedExpensesPaise: string;
    monthlyEssentialExpensesPaise: string;
    emergencyBalancePaise: string;
    availableSurplusPaise: string;
    savingCeilingPaise: string;
    affordableDailyPaise: string;
  };
  safeIncome: {
    periodCount: number;
    meanPaise: string;
    stdDevPaise: string;
    p25Paise: string;
    safeBaselinePaise: string;
    windfallAboveSafePaise: string;
    recommendedWindfallSavePaise: string;
    volatilityRatioBps: string;
    volatilityTier: "STABLE" | "MODERATE" | "HIGH";
  };
  dynamicRate: {
    recommendedRateBps: string;
    appliedRateBps: string;
    emergencyRunwayMonthsTenths: number;
    emergencyAllocationShareBps: string;
    goalAllocationShareBps: string;
    runwayStatus: "CRITICAL" | "BUILDING" | "HEALTHY" | "STRONG";
    rationale: string;
  };
  portfolio: {
    totalRequiredDailyPaise: string;
    sharedAffordableDailyPaise: string;
    portfolioGapDailyPaise: string;
    isPortfolioFeasible: boolean;
    allocations: Array<{
      goalId: string;
      goalName: string;
      priorityRank: number;
      requiredDailyPaise: string;
      waterfallAllocatedDailyPaise: string;
      weightedAllocatedDailyPaise: string;
      waterfallFeasibility: string;
      weightedFeasibility: string;
    }>;
  };
  catchUps: Array<{
    goalId: string;
    goalName: string;
    rawRequiredDailyPaise: string;
    cappedCatchUpDailyPaise: string;
    isSpikeCapped: boolean;
    minExtensionDays: number | null;
  }>;
  streak: {
    currentStreakDays: number;
    longestStreakDays: number;
    graceDaysUsed: number;
    graceDaysRemaining: number;
    savedDaysCount: number;
    missedDaysCount: number;
  };
}

interface SinkingResult {
  nominalTargetPaise: string;
  inflationAdjustedTargetPaise: string;
  estimatedDailyContributionPaise: string;
  estimatedMonthlyContributionPaise: string;
  estimatedYieldEarnedPaise: string;
}

export function PlanningInsightsPanel() {
  const [data, setData] = useState<InsightsData | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Sinking-fund calculator state
  const [sfTarget, setSfTarget] = useState("100000");
  const [sfDays, setSfDays] = useState(365);
  const [sfInflation, setSfInflation] = useState(6);
  const [sfReturn, setSfReturn] = useState(6.5);
  const [sfResult, setSfResult] = useState<SinkingResult | null>(null);

  // UPI deep link builder state
  const [upiVpa, setUpiVpa] = useState("");
  const [upiName, setUpiName] = useState("Self Savings Account");
  const [upiAmount, setUpiAmount] = useState("100");
  const [upiNote, setUpiNote] = useState("SURE SAVINGS Daily Transfer");
  const [upiUri, setUpiUri] = useState<string | null>(null);
  const [upiError, setUpiError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/v1/planning/insights", { cache: "no-store" })
      .then((r) => r.json())
      .then((json) => {
        if (json.success) setData(json.data);
        else setError(json.error?.message ?? "Could not load planning insights.");
      })
      .catch(() => setError("Network error while loading planning insights."));
  }, []);

  async function runSinkingFund(e: React.FormEvent) {
    e.preventDefault();
    setSfResult(null);
    const res = await fetch("/api/v1/planning/insights", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "SINKING_FUND",
        nominalTargetPaise: parseDecimalRupeesToPaise(sfTarget || "0").toString(),
        days: Number(sfDays),
        annualInflationPct: Number(sfInflation),
        annualReturnPct: Number(sfReturn),
      }),
    }).then((r) => r.json());
    if (res.success) setSfResult(res.data);
  }

  async function generateUpiLink(e: React.FormEvent) {
    e.preventDefault();
    setUpiError(null);
    setUpiUri(null);
    const res = await fetch("/api/v1/planning/insights", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "UPI_LINK",
        payeeVpa: upiVpa,
        payeeName: upiName,
        amountPaise: parseDecimalRupeesToPaise(upiAmount || "0").toString(),
        transactionNote: upiNote,
      }),
    }).then((r) => r.json());
    if (res.success) setUpiUri(res.data.upiUri);
    else setUpiError(res.error?.message ?? "Could not generate UPI link.");
  }

  if (error) {
    return (
      <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-xs text-red-800">
        {error}
      </div>
    );
  }
  if (!data) {
    return (
      <div className="rounded-2xl border border-black/10 bg-white p-6 text-xs text-[#686c68]">
        Loading upgraded planning insights (safe income, emergency runway, portfolio allocator)…
      </div>
    );
  }

  const runwayMonths = (data.dynamicRate.emergencyRunwayMonthsTenths / 10).toFixed(1);
  const runwayPct = Math.min(100, Math.round((data.dynamicRate.emergencyRunwayMonthsTenths / 60) * 100));
  const appliedRatePct = (Number(data.dynamicRate.appliedRateBps) / 100).toFixed(0);
  const emergSharePct = (Number(data.dynamicRate.emergencyAllocationShareBps) / 100).toFixed(0);
  const goalSharePct = (Number(data.dynamicRate.goalAllocationShareBps) / 100).toFixed(0);

  return (
    <div className="space-y-6">
      {/* Row 1: Normalized Cashflow, Safe Income, Emergency Runway & Streaks */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-black/[0.08] bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#585c58]">
            <TrendingUp className="h-3.5 w-3.5 text-[#485735]" />
            Windowed Income ({data.cashflow.periodDays}d)
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#1e1e1c] tabular-nums">
            {formatInrPaise(data.cashflow.periodIncomePaise)}
          </p>
          <p className="mt-1 text-[11px] text-[#686c68]">
            {data.cashflow.windowStartDate} → {data.cashflow.windowEndDate}
          </p>
          <p className="mt-1 text-[11px] text-[#585c58]">
            Normalized essentials: <strong>{formatInrPaise(data.cashflow.normalizedExpensesPaise)}</strong>
          </p>
        </div>

        <div className="rounded-2xl border border-black/[0.08] bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-[0.12em] text-[#585c58]">
            <span className="flex items-center gap-1.5">
              <Activity className="h-3.5 w-3.5 text-[#485735]" />
              Safe Baseline (I_safe)
            </span>
            <span className="rounded-full bg-[#f4fdf6] px-2 py-0.5 text-[10px] text-[#292f21]">
              {data.safeIncome.volatilityTier}
            </span>
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#1e1e1c] tabular-nums">
            {formatInrPaise(data.safeIncome.safeBaselinePaise)}
          </p>
          <p className="mt-1 text-[11px] text-[#585c58]">
            P25 floor: {formatInrPaise(data.safeIncome.p25Paise)} · σ:{" "}
            {formatInrPaise(data.safeIncome.stdDevPaise)}
          </p>
          {BigInt(data.safeIncome.recommendedWindfallSavePaise) > 0n && (
            <p className="mt-1 text-[11px] font-medium text-[#485735]">
              Windfall boost: save {formatInrPaise(data.safeIncome.recommendedWindfallSavePaise)} (50%)
            </p>
          )}
        </div>

        <div className="rounded-2xl border border-black/[0.08] bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-[0.12em] text-[#585c58]">
            <span className="flex items-center gap-1.5">
              <ShieldAlert className="h-3.5 w-3.5 text-[#485735]" />
              Emergency Runway
            </span>
            <span className="rounded-full bg-[#ededd2] px-2 py-0.5 text-[10px] text-[#292f21]">
              {data.dynamicRate.runwayStatus}
            </span>
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#1e1e1c] tabular-nums">
            {runwayMonths} mo
          </p>
          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-black/10">
            <div className="h-full rounded-full bg-[#485735]" style={{ width: `${runwayPct}%` }} />
          </div>
          <p className="mt-1.5 text-[11px] text-[#585c58]">
            Rate: <strong>{appliedRatePct}%</strong> · Split {emergSharePct}% Emerg / {goalSharePct}% Goals
          </p>
        </div>

        <div className="rounded-2xl border border-black/[0.08] bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#585c58]">
            <Flame className="h-3.5 w-3.5 text-[#485735]" />
            Streak &amp; Grace Days
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#1e1e1c] tabular-nums">
            {data.streak.currentStreakDays} day{data.streak.currentStreakDays === 1 ? "" : "s"}
          </p>
          <p className="mt-1 text-[11px] text-[#585c58]">
            Best: <strong>{data.streak.longestStreakDays}d</strong> · Grace left:{" "}
            <strong>{data.streak.graceDaysRemaining}</strong>
          </p>
          <p className="mt-1 text-[11px] text-[#686c68]">
            Saved: {data.streak.savedDaysCount}d · Missed: {data.streak.missedDaysCount}d
          </p>
        </div>
      </div>

      {/* Row 2: Multi-Goal Portfolio Allocator */}
      <section className="rounded-[24px] border border-black/[0.09] bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-[#1e1e1c]">
              <Layers className="h-4 w-4 text-[#485735]" />
              Multi-Goal Portfolio Allocator (Shared Daily Ceiling)
            </h2>
            <p className="mt-1 text-xs text-[#585c58]">{data.dynamicRate.rationale}</p>
          </div>
          <span
            className={`rounded-full px-3 py-1 text-xs font-medium ${
              data.portfolio.isPortfolioFeasible
                ? "bg-[#e9f5eb] text-[#292f21]"
                : "bg-[#fff5e4] text-[#6a4d22]"
            }`}
          >
            {data.portfolio.isPortfolioFeasible
              ? "All Goals Fit Within Ceiling"
              : `Portfolio Gap: ${formatInrPaise(data.portfolio.portfolioGapDailyPaise)}/day`}
          </span>
        </div>

        {data.portfolio.allocations.length === 0 ? (
          <p className="mt-4 rounded-xl border border-dashed border-black/15 bg-[#f7f7f5] p-4 text-xs text-[#585c58]">
            No active goals yet. Create goals to compare priority waterfall vs. weighted allocation of your shared{" "}
            {formatInrPaise(data.portfolio.sharedAffordableDailyPaise)}/day budget.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-black/10 text-[11px] uppercase tracking-[0.08em] text-[#686c68]">
                  <th className="py-2 pr-3">Rank</th>
                  <th className="py-2 pr-3">Goal</th>
                  <th className="py-2 pr-3">Required / Day</th>
                  <th className="py-2 pr-3">Waterfall Fill</th>
                  <th className="py-2 pr-3">Weighted Split</th>
                  <th className="py-2">Catch-Up Cap</th>
                </tr>
              </thead>
              <tbody>
                {data.portfolio.allocations.map((row) => {
                  const cu = data.catchUps.find((c) => c.goalId === row.goalId);
                  return (
                    <tr key={row.goalId} className="border-b border-black/5">
                      <td className="py-2.5 pr-3 font-mono">#{row.priorityRank}</td>
                      <td className="py-2.5 pr-3 font-medium text-[#1e1e1c]">{row.goalName}</td>
                      <td className="py-2.5 pr-3 font-mono">{formatInrPaise(row.requiredDailyPaise)}/d</td>
                      <td className="py-2.5 pr-3 font-mono">
                        {formatInrPaise(row.waterfallAllocatedDailyPaise)}/d{" "}
                        <span className="text-[10px] text-[#686c68]">({row.waterfallFeasibility})</span>
                      </td>
                      <td className="py-2.5 pr-3 font-mono">
                        {formatInrPaise(row.weightedAllocatedDailyPaise)}/d{" "}
                        <span className="text-[10px] text-[#686c68]">({row.weightedFeasibility})</span>
                      </td>
                      <td className="py-2.5 text-[11px]">
                        {cu?.isSpikeCapped ? (
                          <span className="rounded-full bg-[#fff5e4] px-2 py-0.5 text-[#6a4d22]">
                            Capped {formatInrPaise(cu.cappedCatchUpDailyPaise)}/d (+{cu.minExtensionDays ?? 0}d)
                          </span>
                        ) : (
                          <span className="text-[#485735]">Smooth</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Row 3: Sinking-Fund Calculator + One-Tap UPI Self-Transfer Link */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-[24px] border border-black/[0.09] bg-white p-6 shadow-sm">
          <h2 className="flex items-center gap-2 text-base font-semibold text-[#1e1e1c]">
            <Sparkles className="h-4 w-4 text-[#485735]" />
            Inflation &amp; Yield Sinking-Fund Planner
          </h2>
          <p className="mt-1 text-xs text-[#585c58]">
            Planning projection only (ledger remains strictly nominal integer paise).
          </p>
          <form onSubmit={runSinkingFund} className="mt-4 grid grid-cols-2 gap-3 text-xs">
            <label>
              <span className="text-[#585c58]">Nominal Target (₹)</span>
              <input
                type="number"
                min="1"
                value={sfTarget}
                onChange={(e) => setSfTarget(e.target.value)}
                className="mt-1 w-full rounded-xl border border-black/15 px-3 py-2 font-mono"
              />
            </label>
            <label>
              <span className="text-[#585c58]">Horizon (days)</span>
              <input
                type="number"
                min="30"
                max="10950"
                value={sfDays}
                onChange={(e) => setSfDays(Number(e.target.value))}
                className="mt-1 w-full rounded-xl border border-black/15 px-3 py-2 font-mono"
              />
            </label>
            <label>
              <span className="text-[#585c58]">Annual Inflation (%)</span>
              <input
                type="number"
                step="0.5"
                min="0"
                max="25"
                value={sfInflation}
                onChange={(e) => setSfInflation(Number(e.target.value))}
                className="mt-1 w-full rounded-xl border border-black/15 px-3 py-2 font-mono"
              />
            </label>
            <label>
              <span className="text-[#585c58]">Expected Return (%)</span>
              <input
                type="number"
                step="0.5"
                min="0"
                max="25"
                value={sfReturn}
                onChange={(e) => setSfReturn(Number(e.target.value))}
                className="mt-1 w-full rounded-xl border border-black/15 px-3 py-2 font-mono"
              />
            </label>
            <button
              type="submit"
              className="col-span-2 rounded-full bg-[#292f21] py-2 text-xs font-semibold text-white hover:bg-[#1e1e1c]"
            >
              Calculate Real Sinking-Fund Pace
            </button>
          </form>
          {sfResult && (
            <div className="mt-4 grid grid-cols-2 gap-2 rounded-xl bg-[#f7f7f5] p-3 text-xs">
              <div>
                <div className="text-[#686c68]">Inflation-Adjusted Target</div>
                <div className="font-mono font-semibold">{formatInrPaise(sfResult.inflationAdjustedTargetPaise)}</div>
              </div>
              <div>
                <div className="text-[#686c68]">Est. Yield Offset</div>
                <div className="font-mono font-semibold text-[#485735]">
                  {formatInrPaise(sfResult.estimatedYieldEarnedPaise)}
                </div>
              </div>
              <div>
                <div className="text-[#686c68]">Daily Contribution</div>
                <div className="font-mono font-semibold">
                  {formatInrPaise(sfResult.estimatedDailyContributionPaise)}/day
                </div>
              </div>
              <div>
                <div className="text-[#686c68]">Monthly Contribution</div>
                <div className="font-mono font-semibold">
                  {formatInrPaise(sfResult.estimatedMonthlyContributionPaise)}/mo
                </div>
              </div>
            </div>
          )}
        </section>

        <section className="rounded-[24px] border border-black/[0.09] bg-white p-6 shadow-sm">
          <h2 className="flex items-center gap-2 text-base font-semibold text-[#1e1e1c]">
            <Smartphone className="h-4 w-4 text-[#485735]" />
            One-Tap UPI Self-Transfer Link
          </h2>
          <p className="mt-1 text-xs text-[#585c58]">
            Model A reminder link only—transfer directly inside your own UPI app.
          </p>
          <form onSubmit={generateUpiLink} className="mt-4 grid grid-cols-2 gap-3 text-xs">
            <label className="col-span-2">
              <span className="text-[#585c58]">Your Savings Account UPI ID</span>
              <input
                required
                placeholder="name@okaxis"
                value={upiVpa}
                onChange={(e) => setUpiVpa(e.target.value)}
                className="mt-1 w-full rounded-xl border border-black/15 px-3 py-2 font-mono"
              />
            </label>
            <label>
              <span className="text-[#585c58]">Payee Label</span>
              <input
                value={upiName}
                onChange={(e) => setUpiName(e.target.value)}
                className="mt-1 w-full rounded-xl border border-black/15 px-3 py-2"
              />
            </label>
            <label>
              <span className="text-[#585c58]">Amount (₹)</span>
              <input
                type="number"
                min="1"
                step="0.01"
                value={upiAmount}
                onChange={(e) => setUpiAmount(e.target.value)}
                className="mt-1 w-full rounded-xl border border-black/15 px-3 py-2 font-mono"
              />
            </label>
            <label className="col-span-2">
              <span className="text-[#585c58]">Note</span>
              <input
                value={upiNote}
                onChange={(e) => setUpiNote(e.target.value)}
                className="mt-1 w-full rounded-xl border border-black/15 px-3 py-2"
              />
            </label>
            <button
              type="submit"
              className="col-span-2 rounded-full bg-[#485735] py-2 text-xs font-semibold text-white hover:bg-[#292f21]"
            >
              Generate UPI Deep Link
            </button>
          </form>
          {upiError && <p className="mt-2 text-xs text-red-700">{upiError}</p>}
          {upiUri && (
            <div className="mt-3 rounded-xl bg-[#f4fdf6] p-3 text-xs">
              <a href={upiUri} className="font-semibold text-[#292f21] underline break-all">
                {upiUri}
              </a>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
