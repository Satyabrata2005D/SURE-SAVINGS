"use client";

import React, { useCallback, useEffect, useState } from "react";
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { RotateCcw, SlidersHorizontal } from "lucide-react";
import { formatInrPaise, parseDecimalRupeesToPaise } from "@/domain/money/money";
import { AssumptionsFooter, ErrorBanner } from "@/components/common/StateViews";

interface SimPoint {
  dayNumber: number;
  date: string;
  baselineAvailableCashPaise: string;
  scenarioAvailableCashPaise: string;
  baselineGoalTotalPaise: string;
  scenarioGoalTotalPaise: string;
  unaffordableTransferPaise: string;
  notes: string[];
}

interface SimResponse {
  simulatedOnly: boolean;
  baseline: {
    startDate: string;
    horizonDays: number;
    availableCashPaise: string;
    goals: Array<{ id: string; name: string }>;
  };
  result: {
    points: SimPoint[];
    endingAvailableCashDeltaPaise: string;
    endingGoalTotalDeltaPaise: string;
    endingTotalCashDeltaPaise: string;
    baselineFirstShortfallDate: string | null;
    scenarioFirstShortfallDate: string | null;
    baselineEmergencyCoverageDays: number | null;
    scenarioEmergencyCoverageDays: number | null;
    totalUnaffordableTransferPaise: string;
    oneTimeExpenseChargedCount: number;
    goalImpacts: Array<{
      goalId: string;
      goalName: string;
      deltaSavedPaise: string;
      baselineEtaDate: string | null;
      scenarioEtaDate: string | null;
    }>;
    assumptions: string[];
  };
}

export function ScenarioSimulatorPanel() {
  const todayFallback = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  const [startDate, setStartDate] = useState(todayFallback);
  const [horizonDays, setHorizonDays] = useState(30);
  const [incomeDropPct, setIncomeDropPct] = useState(0);
  const [extraDailyRupees, setExtraDailyRupees] = useState(100);
  const [oneTimeRupees, setOneTimeRupees] = useState(0);
  const [noWorkDays, setNoWorkDays] = useState(0);
  const [targetGoalId, setTargetGoalId] = useState<string | null>(null);
  const [selectedPoint, setSelectedPoint] = useState<SimPoint | null>(null);

  const [data, setData] = useState<SimResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = useCallback(async () => {
    setError(null);
    try {
      const res = await fetch("/api/v1/simulator", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          startDate,
          horizonDays,
          incomeDropPercent: incomeDropPct,
          extraDailySavingPaise: parseDecimalRupeesToPaise(String(extraDailyRupees || 0)).toString(),
          extraDailySavingDays: horizonDays,
          targetGoalId,
          oneTimeExpensePaise: parseDecimalRupeesToPaise(String(oneTimeRupees || 0)).toString(),
          noWorkDays,
        }),
      });
      const json = await res.json();
      if (!json.success) setError(json.error?.message || "Simulation failed.");
      else setData(json.data);
    } catch {
      setError("Could not run scenario simulation.");
    }
  }, [startDate, horizonDays, incomeDropPct, extraDailyRupees, oneTimeRupees, noWorkDays, targetGoalId]);

  useEffect(() => {
    void run();
  }, [run]);

  function resetAll() {
    setIncomeDropPct(0);
    setExtraDailyRupees(0);
    setOneTimeRupees(0);
    setNoWorkDays(0);
    setHorizonDays(30);
    setSelectedPoint(null);
  }

  function applyPreset(preset: "DROP" | "EXTRA" | "EXPENSE" | "NOWORK") {
    resetAll();
    if (preset === "DROP") setIncomeDropPct(30);
    if (preset === "EXTRA") setExtraDailyRupees(100);
    if (preset === "EXPENSE") setOneTimeRupees(5000);
    if (preset === "NOWORK") setNoWorkDays(10);
  }

  const chartData = (data?.result.points ?? []).map((p) => ({
    day: p.date.slice(5),
    currentPlan: Number(BigInt(p.baselineAvailableCashPaise) / 100n),
    whatIf: Number(BigInt(p.scenarioAvailableCashPaise) / 100n),
    raw: p,
  }));

  return (
    <section className="space-y-4 rounded-[26px] border border-black/[0.08] bg-white p-5 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-violet-700">
            Cloned Workspace · Read-Only Scenario Comparison
          </p>
          <h2 className="flex items-center gap-2 text-lg font-medium text-[#1e1e1c]">
            <SlidersHorizontal className="h-4 w-4 text-violet-700" aria-hidden="true" />
            4-Scenario What-If Financial Simulator
          </h2>
          <p className="text-xs text-[#585c58]">How would this decision change my next month?</p>
        </div>
        <button
          type="button"
          onClick={resetAll}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-black/15 bg-white px-4 text-xs font-semibold hover:bg-[#f7f7f5]"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          Reset baseline
        </button>
      </div>

      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => applyPreset("DROP")} className="min-h-[40px] rounded-full border border-violet-300 bg-violet-50 px-3.5 text-xs font-semibold text-violet-950">30% income drop</button>
        <button type="button" onClick={() => applyPreset("EXTRA")} className="min-h-[40px] rounded-full border border-violet-300 bg-violet-50 px-3.5 text-xs font-semibold text-violet-950">+₹100/day saved</button>
        <button type="button" onClick={() => applyPreset("EXPENSE")} className="min-h-[40px] rounded-full border border-violet-300 bg-violet-50 px-3.5 text-xs font-semibold text-violet-950">One-time ₹5,000 expense</button>
        <button type="button" onClick={() => applyPreset("NOWORK")} className="min-h-[40px] rounded-full border border-violet-300 bg-violet-50 px-3.5 text-xs font-semibold text-violet-950">10 days without work</button>
      </div>

      {error && <ErrorBanner message={error} onRetry={() => void run()} />}

      {/* Dark Navy Chart Panel + Violet What-If Line */}
      <div className="rounded-[22px] bg-[#0f172a] p-5 text-white">
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              data={chartData}
              onClick={(state) => {
                const idx = typeof state?.activeTooltipIndex === "number" ? state.activeTooltipIndex : -1;
                if (idx >= 0 && chartData[idx]) setSelectedPoint(chartData[idx].raw);
              }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.12)" />
              <XAxis dataKey="day" tick={{ fontSize: 10, fill: "#cbd5e1" }} />
              <YAxis tick={{ fontSize: 10, fill: "#cbd5e1" }} />
              <Tooltip
                contentStyle={{ background: "#1e293b", border: "1px solid #475569", color: "#fff" }}
                formatter={(val) => `₹${Number(val).toLocaleString("en-IN")}`}
              />
              <Legend />
              <Line type="monotone" dataKey="currentPlan" name="Current plan" stroke="#38bdf8" strokeWidth={2.5} dot={false} />
              <Line type="monotone" dataKey="whatIf" name="What if" stroke="#a78bfa" strokeWidth={2.5} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
        <p className="mt-2 text-[10.5px] text-slate-300">Tap any date on the chart to inspect that day&apos;s balance breakdown.</p>
      </div>

      {/* Controls: Slider + Matching Numeric Field + Date Picker */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 text-xs">
        <div className="rounded-xl border border-black/10 p-3 space-y-1.5">
          <label className="font-semibold">Extra daily saved (₹)</label>
          <input type="range" min={0} max={500} step={10} value={extraDailyRupees} onChange={(e) => setExtraDailyRupees(Number(e.target.value))} className="w-full accent-violet-700" />
          <input type="number" min={0} value={extraDailyRupees} onChange={(e) => setExtraDailyRupees(Number(e.target.value))} className="min-h-[40px] w-full rounded-lg border border-black/15 px-2 font-mono" />
        </div>
        <div className="rounded-xl border border-black/10 p-3 space-y-1.5">
          <label className="font-semibold">Income drop (%)</label>
          <input type="range" min={0} max={100} value={incomeDropPct} onChange={(e) => setIncomeDropPct(Number(e.target.value))} className="w-full accent-violet-700" />
          <input type="number" min={0} max={100} value={incomeDropPct} onChange={(e) => setIncomeDropPct(Number(e.target.value))} className="min-h-[40px] w-full rounded-lg border border-black/15 px-2 font-mono" />
        </div>
        <div className="rounded-xl border border-black/10 p-3 space-y-1.5">
          <label className="font-semibold">One-time expense (₹)</label>
          <input type="range" min={0} max={25000} step={500} value={oneTimeRupees} onChange={(e) => setOneTimeRupees(Number(e.target.value))} className="w-full accent-violet-700" />
          <input type="number" min={0} value={oneTimeRupees} onChange={(e) => setOneTimeRupees(Number(e.target.value))} className="min-h-[40px] w-full rounded-lg border border-black/15 px-2 font-mono" />
        </div>
        <div className="rounded-xl border border-black/10 p-3 space-y-1.5">
          <label className="font-semibold">No-work days</label>
          <input type="range" min={0} max={30} value={noWorkDays} onChange={(e) => setNoWorkDays(Number(e.target.value))} className="w-full accent-violet-700" />
          <input type="number" min={0} max={60} value={noWorkDays} onChange={(e) => setNoWorkDays(Number(e.target.value))} className="min-h-[40px] w-full rounded-lg border border-black/15 px-2 font-mono" />
        </div>
        <label className="rounded-xl border border-black/10 p-3 block">
          <span className="font-semibold">Start date</span>
          <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="mt-1 min-h-[40px] w-full rounded-lg border border-black/15 px-2" />
        </label>
        <label className="rounded-xl border border-black/10 p-3 block">
          <span className="font-semibold">Duration (days)</span>
          <input type="number" min={7} max={90} value={horizonDays} onChange={(e) => setHorizonDays(Number(e.target.value))} className="mt-1 min-h-[40px] w-full rounded-lg border border-black/15 px-2 font-mono" />
        </label>
        {data && data.baseline.goals.length > 0 && (
          <label className="rounded-xl border border-black/10 p-3 block sm:col-span-2">
            <span className="font-semibold">Goal receiving extra savings transfer</span>
            <select value={targetGoalId ?? data.baseline.goals[0].id} onChange={(e) => setTargetGoalId(e.target.value)} className="mt-1 min-h-[40px] w-full rounded-lg border border-black/15 bg-white px-2">
              {data.baseline.goals.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
            </select>
          </label>
        )}
      </div>

      {data && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-4 text-xs">
          <div className="rounded-xl bg-[#f7f8f5] p-3">
            <p className="text-[#686c68]">Available cash delta</p>
            <p className="mt-1 font-mono text-base font-semibold">{formatInrPaise(data.result.endingAvailableCashDeltaPaise)}</p>
          </div>
          <div className="rounded-xl bg-violet-50 p-3">
            <p className="text-violet-900">Goal delta</p>
            <p className="mt-1 font-mono text-base font-semibold text-violet-950">{formatInrPaise(data.result.endingGoalTotalDeltaPaise)}</p>
          </div>
          <div className="rounded-xl bg-[#f7f8f5] p-3">
            <p className="text-[#686c68]">First shortfall date</p>
            <p className="mt-1 font-mono text-base font-semibold">{data.result.scenarioFirstShortfallDate ?? "None"}</p>
          </div>
          <div className="rounded-xl bg-[#f7f8f5] p-3">
            <p className="text-[#686c68]">Unaffordable transfer</p>
            <p className={`mt-1 font-mono text-base font-semibold ${BigInt(data.result.totalUnaffordableTransferPaise) > 0n ? "text-red-700" : ""}`}>
              {formatInrPaise(data.result.totalUnaffordableTransferPaise)}
            </p>
          </div>
        </div>
      )}

      {selectedPoint && (
        <div className="rounded-xl border border-violet-300 bg-violet-50/60 p-3 text-xs">
          <div className="flex justify-between font-semibold">
            <span>Day {selectedPoint.dayNumber} ({selectedPoint.date})</span>
            <button type="button" onClick={() => setSelectedPoint(null)} className="underline">Close</button>
          </div>
          <p className="mt-1 font-mono">
            Current plan: {formatInrPaise(selectedPoint.baselineAvailableCashPaise)} · What if: {formatInrPaise(selectedPoint.scenarioAvailableCashPaise)}
          </p>
          {selectedPoint.notes.length > 0 && <p className="mt-0.5 text-violet-900">{selectedPoint.notes.join(" · ")}</p>}
        </div>
      )}

      {data && <AssumptionsFooter assumptions={data.result.assumptions} />}
    </section>
  );
}
