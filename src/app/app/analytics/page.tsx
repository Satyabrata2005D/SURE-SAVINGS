"use client";

import React, { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Calculator, ShieldCheck, Sliders, TrendingUp } from "lucide-react";
import { formatInrPaise, parseDecimalRupeesToPaise } from "@/domain/money/money";
import { SignalBandChart } from "@/components/charts/SignalBandChart";
import { RiveStatePulseBadge } from "@/components/motion/RiveStatePulseBadge";

const PortalHeroHabitat3D = dynamic(
  () => import("@/components/three/PortalHeroHabitat3D").then((m) => m.PortalHeroHabitat3D),
  { ssr: false },
);

interface GoalMetricRow {
  id: string;
  goalName: string;
  targetAmountPaise: string;
  allocatedPaise: string;
  endDate: string;
  metrics: {
    selfReportedPaise: string;
    verifiedPaise: string;
    remainingPaise: string;
    remainingDays: number;
    requiredDailyPaise: string;
    affordableDailyPaise: string;
    recommendedDailyPaise: string;
    dailyGapPaise: string;
    feasibility: string;
  };
}

interface WhatIfResult {
  simulatedOnly: boolean;
  note: string;
  affordability: {
    remainingPaise: string;
    requiredDailyPaise: string;
    availableSurplusPaise: string;
    savingCeilingPaise: string;
    affordableDailyPaise: string;
    recommendedDailyPaise: string;
    dailyGapPaise: string;
    feasibility: string;
  };
  realityCheck: {
    isRealisticAtCurrentPace: boolean;
    requiredDailyPaise: string;
    affordableDailyPaise: string;
    dailyGapPaise: string;
    suggestedTotalDays: number | null;
    additionalDaysNeeded: number | null;
    canAchieveWithCurrentSurplus: boolean;
  };
  recoveryOptions: Array<{
    option: "KEEP_DEADLINE_INCREASE_TARGET" | "EXTEND_DEADLINE";
    proposedDays: number;
    proposedDailyPaise: string;
    affordableDailyPaise: string;
    remainingDailyGapPaise: string;
    feasibleWithinSurplus: boolean;
  }>;
}

export default function AnalyticsAndWhatIfPage() {
  const [mounted, setMounted] = useState(false);
  const [goals, setGoals] = useState<GoalMetricRow[]>([]);

  // Interactive non-mutating What-If inputs hydrated directly from the authenticated customer's DB records
  const [goalTargetRupees, setGoalTargetRupees] = useState("0");
  const [savedRupees, setSavedRupees] = useState("0");
  const [remainingDays, setRemainingDays] = useState(30);
  const [incomeRupees, setIncomeRupees] = useState("0");
  const [essentialsRupees, setEssentialsRupees] = useState("0");
  const [obligationsRupees, setObligationsRupees] = useState("0");
  const [protectedFloorRupees, setProtectedFloorRupees] = useState("0");
  const [periodDays, setPeriodDays] = useState(30);
  const [hasCustomerRecords, setHasCustomerRecords] = useState(false);

  const [simResult, setSimResult] = useState<WhatIfResult | null>(null);
  const [simError, setSimError] = useState<string | null>(null);
  const [simBusy, setSimBusy] = useState(false);

  async function runWhatIf(
    e?: React.FormEvent,
    goalIdOverride?: string,
    overrideNums?: {
      goalTargetRupees: string;
      savedRupees: string;
      remainingDays: number;
      incomeRupees: string;
      essentialsRupees: string;
      obligationsRupees: string;
      protectedFloorRupees: string;
      periodDays: number;
    },
  ) {
    if (e) e.preventDefault();
    setSimBusy(true);
    setSimError(null);
    const src = overrideNums ?? {
      goalTargetRupees,
      savedRupees,
      remainingDays,
      incomeRupees,
      essentialsRupees,
      obligationsRupees,
      protectedFloorRupees,
      periodDays,
    };
    try {
      const payload = {
        goalTargetPaise: parseDecimalRupeesToPaise(src.goalTargetRupees || "0").toString(),
        eligibleSavingsPaise: parseDecimalRupeesToPaise(src.savedRupees || "0").toString(),
        remainingDays: Number(src.remainingDays),
        incomePeriodPaise: parseDecimalRupeesToPaise(src.incomeRupees || "0").toString(),
        essentialExpensesPaise: parseDecimalRupeesToPaise(src.essentialsRupees || "0").toString(),
        committedObligationsPaise: parseDecimalRupeesToPaise(src.obligationsRupees || "0").toString(),
        protectedCashFloorPaise: parseDecimalRupeesToPaise(src.protectedFloorRupees || "0").toString(),
        periodDays: Number(src.periodDays),
      };
      const goalId = goalIdOverride ?? goals[0]?.id ?? "what-if-calc";
      const res = await fetch(`/api/v1/goals/${encodeURIComponent(goalId)}/what-if`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!json.success) {
        setSimError(json.error?.message || "Simulation failed.");
      } else {
        setSimResult(json.data);
      }
    } catch {
      setSimError("Enter valid non-negative rupee values for the What-If calculation.");
    } finally {
      setSimBusy(false);
    }
  }

  useEffect(() => {
    setMounted(true);
    Promise.all([
      fetch("/api/v1/goals", { cache: "no-store" }).then((r) => r.json()),
      fetch("/api/v1/income", { cache: "no-store" }).then((r) => r.json()),
    ])
      .then(([gJson, incJson]) => {
        const gList: GoalMetricRow[] = gJson.success && Array.isArray(gJson.data.goals) ? gJson.data.goals : [];
        setGoals(gList);

        const g0 = gList[0];
        const incTot = incJson.success ? incJson.data.totals : null;
        const aff = incJson.success ? incJson.data.affordabilityProfile : null;
        const hasAny = gList.length > 0 || Boolean(incTot?.hasIncomeInputs || incTot?.hasExpenseInputs);
        setHasCustomerRecords(hasAny);

        const nextOverride = {
          goalTargetRupees: g0 ? String(BigInt(g0.targetAmountPaise) / 100n) : "0",
          savedRupees: g0
            ? String((BigInt(g0.metrics.selfReportedPaise || "0") + BigInt(g0.metrics.verifiedPaise || "0")) / 100n)
            : "0",
          remainingDays: g0 ? Math.max(1, g0.metrics.remainingDays || 30) : 30,
          incomeRupees: incTot ? String(BigInt(incTot.totalIncomePaise || "0") / 100n) : "0",
          essentialsRupees: incTot ? String(BigInt(incTot.totalExpensesPaise || "0") / 100n) : "0",
          obligationsRupees: aff ? String(BigInt(aff.committed_obligations_paise || "0") / 100n) : "0",
          protectedFloorRupees: aff ? String(BigInt(aff.protected_cash_floor_paise || "0") / 100n) : "0",
          periodDays: aff?.period_days || 30,
        };
        setGoalTargetRupees(nextOverride.goalTargetRupees);
        setSavedRupees(nextOverride.savedRupees);
        setRemainingDays(nextOverride.remainingDays);
        setIncomeRupees(nextOverride.incomeRupees);
        setEssentialsRupees(nextOverride.essentialsRupees);
        setObligationsRupees(nextOverride.obligationsRupees);
        setProtectedFloorRupees(nextOverride.protectedFloorRupees);
        setPeriodDays(nextOverride.periodDays);

        if (hasAny) {
          void runWhatIf(undefined, g0?.id, nextOverride);
        }
      })
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const barData = goals.map((g) => ({
    name: g.goalName.slice(0, 18),
    requiredDaily: Number(BigInt(g.metrics.requiredDailyPaise || "0") / 100n),
    recommendedDaily: Number(BigInt(g.metrics.recommendedDailyPaise || "0") / 100n),
  }));

  const targetNum = Number(goalTargetRupees) || 0;
  const projectionData =
    simResult || hasCustomerRecords
      ? Array.from({ length: 6 }, (_, idx) => {
          const day = (idx + 1) * Math.max(1, Math.round(remainingDays / 6));
          const recDailyPaise = BigInt(simResult?.affordability?.recommendedDailyPaise ?? "0");
          const recDaily = Number(recDailyPaise / 100n);
          const saved = Number(savedRupees) || 0;
          return {
            day: `Day ${day}`,
            projectedRs: targetNum > 0 ? Math.min(targetNum, Math.round(saved + recDaily * day)) : Math.round(saved + recDaily * day),
            targetRs: targetNum,
          };
        })
      : [];

  const bandPoints = goals.map((g, i) => ({
    label: `G${i + 1}`,
    value:
      g.metrics.feasibility === "FEASIBLE"
        ? 92
        : g.metrics.feasibility === "TIGHT"
          ? 70
          : 44,
  }));

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <section className="ss-glass-light ss-card-hover relative overflow-hidden rounded-[28px] p-6 sm:p-7 lg:col-span-8">
          <div
            aria-hidden="true"
            className="ss-specular-sheen absolute inset-0 bg-gradient-to-r from-transparent via-white/30 to-transparent opacity-0"
          />
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="text-[11px] uppercase tracking-[0.2em] text-[#585c58]">
                M-18 &amp; ADV-03 · Affordability · 70% Surplus Rule · Non-Mutating Simulator
              </div>
              <h1 className="mt-1.5 text-3xl font-light tracking-[-0.03em] text-[#1e1e1c]">
                Financial Forecasts &amp; What-If Reality Check
              </h1>
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#2e322e]">
                Test income dips, deadline extensions, and emergency-floor buffers without altering any
                database goal or ledger journal. Enforces the 70% Disposable Cash Surplus Rule.
              </p>
            </div>
            <RiveStatePulseBadge mode="SIMULATED" label="Non-Mutating Sandbox Preview" />
          </div>
        </section>

        <div className="lg:col-span-4">
          <PortalHeroHabitat3D
            progressRatio={0.7}
            accentMode="obsidian"
            label="70% Surplus Cap"
            sublabel="Forecast Reality Check"
            className="h-full"
          />
        </div>
      </div>

      {/* Botanical Signal Chart + Recharts Charts */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="lg:col-span-5 ss-botanical-card rounded-[24px] p-6 text-white flex flex-col justify-between">
          <div>
            <div className="text-[11px] uppercase tracking-[0.2em] text-[#ededd2]/80">
              Pacing Feasibility Index
            </div>
            <h2 className="mt-1 text-xl font-light text-white">Live Goal Buffer Trajectory</h2>
            <p className="mt-1.5 text-xs text-[#ededd2]/75">
              Derived solely from PostgreSQL goal targets and half-even daily targets.
            </p>
          </div>
          <div className="my-4">
            {bandPoints.length > 0 ? (
              <SignalBandChart
                points={bandPoints}
                calloutLabel={`${goals.length} active plan${goals.length === 1 ? "" : "s"}`}
              />
            ) : (
              <div className="rounded-2xl border border-white/15 bg-black/20 p-5 text-center text-xs text-[#ededd2]/80">
                No savings goals added yet. Create your first goal to render live trajectory indices from your database records.
              </div>
            )}
          </div>
          <div className="flex items-center justify-between text-xs text-[#ededd2]/85 border-t border-white/15 pt-3">
            <span>Cap: 70% Disposable Cash</span>
            <span>Rounding: Half-Even (paise)</span>
          </div>
        </section>

        <section className="lg:col-span-7 rounded-[24px] bg-white border border-[rgba(30,30,28,0.09)] p-6 shadow-[var(--ss-shadow-card)]">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-[#485735]" />
              <h2 className="text-lg font-normal text-[#1e1e1c]">
                Required vs. Safe Recommended Daily Savings (₹)
              </h2>
            </div>
          </div>
          <div className="h-60 w-full">
            {mounted && barData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={barData} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(30,30,28,0.08)" />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: "#585c58" }} />
                  <YAxis tick={{ fontSize: 11, fill: "#585c58" }} />
                  <Tooltip />
                  <Bar dataKey="requiredDaily" name="Required Daily (₹)" fill="#8c9cb7" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="recommendedDaily" name="Safe Recommended (₹)" fill="#485735" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center rounded-2xl bg-[#f7f7f5] text-xs text-[#686c68]">
                Create a goal in Goals &amp; Categories to inspect per-goal daily pacing charts.
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Interactive What-If Simulator */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="lg:col-span-6 rounded-[24px] bg-white border border-[rgba(30,30,28,0.09)] p-6 shadow-[var(--ss-shadow-card)]">
          <div className="flex items-center gap-2 mb-4">
            <Sliders className="h-4 w-4 text-[#485735]" />
            <h2 className="text-lg font-normal text-[#1e1e1c]">What-If &amp; Affordability Inputs</h2>
          </div>

          <form onSubmit={(e) => void runWhatIf(e)} className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div>
              <label htmlFor="wi-target" className="block text-xs font-medium text-[#1e1e1c] mb-1">
                Goal Target (₹)
              </label>
              <input
                id="wi-target"
                value={goalTargetRupees}
                onChange={(e) => setGoalTargetRupees(e.target.value)}
                className="w-full rounded-xl border border-[rgba(30,30,28,0.18)] px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="wi-saved" className="block text-xs font-medium text-[#1e1e1c] mb-1">
                Eligible Savings So Far (₹)
              </label>
              <input
                id="wi-saved"
                value={savedRupees}
                onChange={(e) => setSavedRupees(e.target.value)}
                className="w-full rounded-xl border border-[rgba(30,30,28,0.18)] px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="wi-days" className="block text-xs font-medium text-[#1e1e1c] mb-1">
                Remaining Days to Target
              </label>
              <input
                id="wi-days"
                type="number"
                min={1}
                max={3650}
                value={remainingDays}
                onChange={(e) => setRemainingDays(Number(e.target.value))}
                className="w-full rounded-xl border border-[rgba(30,30,28,0.18)] px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="wi-period-days" className="block text-xs font-medium text-[#1e1e1c] mb-1">
                Income Period Length (days)
              </label>
              <input
                id="wi-period-days"
                type="number"
                min={1}
                max={365}
                value={periodDays}
                onChange={(e) => setPeriodDays(Number(e.target.value))}
                className="w-full rounded-xl border border-[rgba(30,30,28,0.18)] px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="wi-income" className="block text-xs font-medium text-[#1e1e1c] mb-1">
                Period Income (₹)
              </label>
              <input
                id="wi-income"
                value={incomeRupees}
                onChange={(e) => setIncomeRupees(e.target.value)}
                className="w-full rounded-xl border border-[rgba(30,30,28,0.18)] px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="wi-essentials" className="block text-xs font-medium text-[#1e1e1c] mb-1">
                Essential Expenses (₹)
              </label>
              <input
                id="wi-essentials"
                value={essentialsRupees}
                onChange={(e) => setEssentialsRupees(e.target.value)}
                className="w-full rounded-xl border border-[rgba(30,30,28,0.18)] px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="wi-obligations" className="block text-xs font-medium text-[#1e1e1c] mb-1">
                Committed Obligations (₹)
              </label>
              <input
                id="wi-obligations"
                value={obligationsRupees}
                onChange={(e) => setObligationsRupees(e.target.value)}
                className="w-full rounded-xl border border-[rgba(30,30,28,0.18)] px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="wi-floor" className="block text-xs font-medium text-[#1e1e1c] mb-1">
                Protected Cash Floor (₹)
              </label>
              <input
                id="wi-floor"
                value={protectedFloorRupees}
                onChange={(e) => setProtectedFloorRupees(e.target.value)}
                className="w-full rounded-xl border border-[rgba(30,30,28,0.18)] px-3 py-2 text-sm tabular-nums"
              />
            </div>

            <div className="sm:col-span-2 flex justify-end pt-1">
              <button
                type="submit"
                disabled={simBusy}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#292f21] px-6 py-2.5 text-sm font-medium text-white hover:bg-[#485735] disabled:opacity-60"
              >
                <Calculator className="h-4 w-4" />
                {simBusy ? "Computing..." : "Run What-If Forecast"}
              </button>
            </div>
          </form>

          {simError && (
            <div role="alert" className="mt-4 rounded-xl bg-[#fff2f2] px-3 py-2 text-xs text-[#8b2828]">
              {simError}
            </div>
          )}
        </section>

        <section className="lg:col-span-6 rounded-[24px] bg-white border border-[rgba(30,30,28,0.09)] p-6 shadow-[var(--ss-shadow-card)] space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-normal text-[#1e1e1c]">Reality Check &amp; Recovery Paths</h2>
            {!simResult && (
            <p className="rounded-xl border border-dashed border-black/15 bg-[#f7f7f5] p-5 text-center text-xs text-[#585c58]">
              No What-If simulation loaded yet. Add your income, expenses, cash floor, and goal figures on the left, then click Run What-If Forecast.
            </p>
          )}
          {simResult && (
              <span
                className={`rounded-full px-3 py-1 text-xs font-medium ${
                  simResult.realityCheck.isRealisticAtCurrentPace
                    ? "bg-[#e9f5eb] text-[#292f21]"
                    : simResult.realityCheck.canAchieveWithCurrentSurplus
                      ? "bg-[#fff5e4] text-[#6a4d22]"
                      : "bg-[#fdecec] text-[#8b2828]"
                }`}
              >
                {simResult.affordability.feasibility}
              </span>
            )}
          </div>

          {!simResult && (
            <p className="rounded-xl border border-dashed border-black/15 bg-[#f7f7f5] p-5 text-center text-xs text-[#585c58]">
              No What-If simulation loaded yet. Add your income, expenses, cash floor, and goal figures on the left, then click Run What-If Forecast.
            </p>
          )}
          {simResult && (
            <>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="rounded-xl bg-[#f7f7f5] p-3">
                  <div className="text-[#686c68]">Disposable Surplus</div>
                  <div className="mt-1 text-base font-medium tabular-nums text-[#1e1e1c]">
                    {formatInrPaise(simResult.affordability.availableSurplusPaise)}
                  </div>
                </div>
                <div className="rounded-xl bg-[#f4fdf6] p-3">
                  <div className="text-[#292f21]">70% Safe Period Budget</div>
                  <div className="mt-1 text-base font-medium tabular-nums text-[#292f21]">
                    {formatInrPaise(simResult.affordability.savingCeilingPaise)}
                  </div>
                </div>
                <div className="rounded-xl bg-[#f7f7f5] p-3">
                  <div className="text-[#686c68]">Safe Recommended Daily</div>
                  <div className="mt-1 text-base font-medium tabular-nums text-[#1e1e1c]">
                    {formatInrPaise(simResult.affordability.recommendedDailyPaise)}/day
                  </div>
                </div>
                <div className="rounded-xl bg-[#fffbf2] p-3">
                  <div className="text-[#5b4931]">Unfunded Daily Gap</div>
                  <div className="mt-1 text-base font-medium tabular-nums text-[#1e1e1c]">
                    {formatInrPaise(simResult.realityCheck.dailyGapPaise)}/day
                  </div>
                </div>
              </div>

              <div className="h-44 w-full">
                {mounted && (
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={projectionData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(30,30,28,0.08)" />
                      <XAxis dataKey="day" tick={{ fontSize: 11, fill: "#585c58" }} />
                      <YAxis tick={{ fontSize: 11, fill: "#585c58" }} />
                      <Tooltip />
                      <Area
                        type="monotone"
                        dataKey="projectedRs"
                        name="Projected Buffer (₹)"
                        stroke="#485735"
                        fill="#a9b77f"
                        fillOpacity={0.35}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                )}
              </div>

              {simResult.recoveryOptions.length > 0 && (
                <div className="space-y-2">
                  <div className="text-[11px] uppercase tracking-[0.14em] text-[#686c68]">
                    ADV-03 &amp; ADV-04 Guided Recovery Options
                  </div>
                  {simResult.recoveryOptions.map((opt) => (
                    <div
                      key={opt.option}
                      className="flex items-center justify-between gap-2 rounded-xl border border-[rgba(30,30,28,0.08)] bg-[#f7f7f5] px-3 py-2 text-xs text-[#1e1e1c]"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <ShieldCheck className="h-3.5 w-3.5 text-[#485735]" />
                        {opt.option === "EXTEND_DEADLINE"
                          ? `Extend horizon to ${opt.proposedDays} days`
                          : `Keep ${opt.proposedDays}-day deadline`}
                      </span>
                      <span className="font-mono text-[11px] text-[#585c58]">
                        {formatInrPaise(opt.proposedDailyPaise)}/day (
                        {opt.feasibleWithinSurplus ? "Feasible" : "Over Cap"})
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
