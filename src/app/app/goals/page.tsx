"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Download, Plus } from "lucide-react";
import { formatInrPaise, parseDecimalRupeesToPaise } from "@/domain/money/money";
import { PrioritizerAndStreakPanels } from "@/components/goals/PrioritizerAndStreakPanels";

interface GoalItem {
  id: string;
  goalName: string;
  description: string | null;
  targetAmountPaise: string;
  allocatedPaise: string;
  startDate: string;
  endDate: string;
  status: string;
  completedAt?: string | null;
  metrics: {
    selfReportedPaise: string;
    verifiedPaise: string;
    remainingPaise: string;
    remainingDays: number;
    requiredDailyPaise: string;
    affordableDailyPaise: string;
    feasibility: string;
  };
}

export default function GoalsListPage() {
  const [goals, setGoals] = useState<GoalItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [goalName, setGoalName] = useState("");
  const [description, setDescription] = useState("");
  const [targetRupees, setTargetRupees] = useState("");
  const istToday = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  const defaultEnd = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
  const [startDate, setStartDate] = useState(istToday);
  const [endDate, setEndDate] = useState(defaultEnd);
  const [priorityRank, setPriorityRank] = useState("1");
  const [allowUnallocated, setAllowUnallocated] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function loadGoals() {
    setLoading(true);
    const res = await fetch("/api/v1/goals", { cache: "no-store" });
    const json = await res.json();
    if (json.success) setGoals(json.data.goals);
    setLoading(false);
  }

  useEffect(() => {
    void loadGoals();
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    try {
      const targetAmountPaise = parseDecimalRupeesToPaise(targetRupees).toString();
      const res = await fetch("/api/v1/goals", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": `GOAL-${Date.now()}`,
        },
        body: JSON.stringify({
          goalName,
          description: description || undefined,
          targetAmountPaise,
          startDate,
          endDate,
          priorityRank: Math.max(1, Number(priorityRank) || 1),
          allowUnallocatedActivation: allowUnallocated,
        }),
      });
      const json = await res.json();
      if (!json.success) {
        setMsg(json.error?.message ?? "Could not create goal.");
        return;
      }
      setGoalName("");
      setDescription("");
      setTargetRupees("");
      setMsg("Goal created! Open it below to define your custom categories, subcategories, and participants.");
      await loadGoals();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Invalid input.");
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#485735]">
          CUSTOMER-DEFINED SAVINGS GOALS &amp; RECURSIVE CATEGORIES
        </p>
        <h1 className="mt-1 text-2xl font-normal tracking-[-0.02em] text-[#181b16] sm:text-3xl">
          Your Savings Goals &amp; Calendars
        </h1>
        <p className="mt-1 text-xs text-[#585c58]">
          Examples for inspiration only (not auto-created): monthly household rent, family clinic fund, bike upkeep, or tool purchase.
        </p>
      </div>

      {/* #7 Intelligent Goal Prioritization & #10 Flexible Savings Streak */}
      <PrioritizerAndStreakPanels />

      <section className="rounded-[26px] border border-black/[0.08] bg-white p-5 shadow-sm sm:p-6">
        <h2 className="flex items-center gap-2 text-base font-medium text-[#1e1e1c]">
          <Plus className="h-4 w-4 text-[#485735]" />
          Create a New Goal
        </h2>
        <form onSubmit={handleCreate} className="mt-4 grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3 text-xs">
          <div>
            <label htmlFor="gl-name" className="block font-medium">
              Goal Name *
            </label>
            <input
              id="gl-name"
              required
              value={goalName}
              onChange={(e) => setGoalName(e.target.value)}
              placeholder="Enter goal name"
              className="mt-1 w-full rounded-xl border border-black/15 px-3 py-2"
            />
          </div>
          <div>
            <label htmlFor="gl-target" className="block font-medium">
              Target Amount (₹) *
            </label>
            <input
              id="gl-target"
              type="number"
              min="1"
              required
              value={targetRupees}
              onChange={(e) => setTargetRupees(e.target.value)}
              placeholder="Enter target amount (₹)"
              className="mt-1 w-full rounded-xl border border-black/15 px-3 py-2 font-mono"
            />
          </div>
          <div>
            <label htmlFor="gl-pri" className="block font-medium">
              Priority Order
            </label>
            <input
              id="gl-pri"
              type="number"
              min="1"
              value={priorityRank}
              onChange={(e) => setPriorityRank(e.target.value)}
              className="mt-1 w-full rounded-xl border border-black/15 px-3 py-2 font-mono"
            />
          </div>
          <div>
            <label htmlFor="gl-start" className="block font-medium">
              Start Date *
            </label>
            <input
              id="gl-start"
              type="date"
              required
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="mt-1 w-full rounded-xl border border-black/15 px-3 py-2"
            />
          </div>
          <div>
            <label htmlFor="gl-end" className="block font-medium">
              Target Completion Date *
            </label>
            <input
              id="gl-end"
              type="date"
              required
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="mt-1 w-full rounded-xl border border-black/15 px-3 py-2"
            />
          </div>
          <div>
            <label htmlFor="gl-desc" className="block font-medium">
              Optional Notes
            </label>
            <input
              id="gl-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Notes"
              className="mt-1 w-full rounded-xl border border-black/15 px-3 py-2"
            />
          </div>

          <div className="sm:col-span-2 lg:col-span-3 flex flex-wrap items-center justify-between gap-3 border-t border-black/10 pt-3">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={allowUnallocated}
                onChange={(e) => setAllowUnallocated(e.target.checked)}
              />
              <span>Activate immediately even before splitting categories to 100%</span>
            </label>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-full bg-[#1e1e1c] px-5 py-2.5 font-semibold text-white hover:bg-[#292f21]"
            >
              {goals.length === 0 ? "Create Your First Goal" : "Create Goal"}
            </button>
          </div>
        </form>
        {msg && <p className="mt-3 text-xs text-[#292f21]">{msg}</p>}
      </section>

      {loading ? (
        <p className="text-xs text-[#585c58]">Loading your savings goals…</p>
      ) : goals.length === 0 ? (
        <div className="rounded-[24px] border border-dashed border-black/20 bg-white p-8 text-center text-xs text-[#585c58]">
          You haven&apos;t created a savings goal yet. Create your first savings goal to begin.
        </div>
      ) : (
        (() => {
          const isGoalDone = (g: GoalItem) =>
            g.status === "COMPLETED" || BigInt(g.metrics.remainingPaise || "1") === 0n;
          const activeGoals = goals.filter((g) => !isGoalDone(g));
          const completedGoals = goals.filter(isGoalDone);

          return (
            <div className="space-y-8">
              {activeGoals.length > 0 && (
                <div className="space-y-3">
                  <h2 className="text-sm font-semibold text-[#1e1e1c]">
                    Active Goals ({activeGoals.length})
                  </h2>
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    {activeGoals.map((g) => (
                      <div
                        key={g.id}
                        className="rounded-[24px] border border-black/[0.08] bg-white p-5 shadow-sm transition hover:border-[#485735]"
                      >
                        <Link href={`/app/goals/${g.id}`} className="block">
                          <div className="flex items-center justify-between gap-2">
                            <h3 className="text-base font-semibold text-[#1e1e1c]">{g.goalName}</h3>
                            <span className="rounded-full bg-[#f4fdf6] px-2.5 py-0.5 text-[11px] font-medium text-[#485735]">
                              {g.status} · {g.metrics.remainingDays}d left
                            </span>
                          </div>
                          {g.description && <p className="mt-1 text-xs text-[#585c58]">{g.description}</p>}
                          <div className="mt-4 grid grid-cols-3 gap-2 text-xs font-mono">
                            <div>
                              <span className="block font-sans text-[10.5px] text-[#585c58]">Target</span>
                              <strong className="text-[#1e1e1c]">{formatInrPaise(g.targetAmountPaise)}</strong>
                            </div>
                            <div>
                              <span className="block font-sans text-[10.5px] text-[#585c58]">Remaining</span>
                              <strong className="text-[#1e1e1c]">{formatInrPaise(g.metrics.remainingPaise)}</strong>
                            </div>
                            <div>
                              <span className="block font-sans text-[10.5px] text-[#585c58]">Daily Target</span>
                              <strong className="text-[#485735]">{formatInrPaise(g.metrics.requiredDailyPaise)}/d</strong>
                            </div>
                          </div>
                        </Link>
                        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-black/10 pt-2.5 text-xs">
                          <Link
                            href={`/app/goals/${g.id}`}
                            className="inline-flex items-center gap-1 font-medium text-[#485735] hover:underline"
                          >
                            <span>Open Categories, Participants &amp; Calendar</span>
                            <ArrowRight className="h-3.5 w-3.5" />
                          </Link>
                          <a
                            href={`/api/v1/goals/${g.id}/report-pdf`}
                            download
                            className="inline-flex items-center gap-1 rounded-full border border-black/15 px-3 py-1 text-[11px] font-medium text-[#1e1e1c] hover:bg-[#f4fdf6]"
                          >
                            <Download className="h-3 w-3" />
                            <span>Export PDF</span>
                          </a>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {completedGoals.length > 0 && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-[#485735]" />
                    <h2 className="text-sm font-semibold text-[#1e1e1c]">
                      Completed &amp; Expired Goals ({completedGoals.length})
                    </h2>
                  </div>
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    {completedGoals.map((g) => (
                      <div
                        key={g.id}
                        className="rounded-[24px] border border-[#485735]/30 bg-[#f6faf3] p-5 shadow-sm"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-base font-semibold text-[#1e1e1c]">{g.goalName}</h3>
                          <span className="rounded-full bg-[#292f21] px-2.5 py-0.5 text-[10.5px] font-semibold text-[#ededd2]">
                            COMPLETED · EXPIRED
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] text-[#585c58]">
                          Target reached — this goal is automatically expired and archived for read-only history.
                          {g.completedAt ? ` Completed on ${g.completedAt.slice(0, 10)}.` : ""}
                        </p>
                        <div className="mt-4 grid grid-cols-3 gap-2 text-xs font-mono">
                          <div>
                            <span className="block font-sans text-[10.5px] text-[#585c58]">Target</span>
                            <strong className="text-[#1e1e1c]">{formatInrPaise(g.targetAmountPaise)}</strong>
                          </div>
                          <div>
                            <span className="block font-sans text-[10.5px] text-[#585c58]">Saved</span>
                            <strong className="text-[#485735]">
                              {formatInrPaise(
                                (BigInt(g.metrics.selfReportedPaise || "0") + BigInt(g.metrics.verifiedPaise || "0")).toString(),
                              )}
                            </strong>
                          </div>
                          <div>
                            <span className="block font-sans text-[10.5px] text-[#585c58]">Remaining</span>
                            <strong className="text-[#1e1e1c]">₹0</strong>
                          </div>
                        </div>
                        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#485735]/15 pt-3 text-xs">
                          <Link
                            href={`/app/goals/${g.id}`}
                            className="inline-flex items-center gap-1 font-medium text-[#485735] hover:underline"
                          >
                            <span>View History</span>
                            <ArrowRight className="h-3.5 w-3.5" />
                          </Link>
                          <a
                            href={`/api/v1/goals/${g.id}/report-pdf`}
                            download
                            className="inline-flex items-center gap-1.5 rounded-full bg-[#1e1e1c] px-4 py-1.5 text-[11px] font-semibold text-white hover:bg-[#292f21]"
                          >
                            <Download className="h-3.5 w-3.5" />
                            <span>Download PDF Report</span>
                          </a>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })()
      )}
    </div>
  );
}
