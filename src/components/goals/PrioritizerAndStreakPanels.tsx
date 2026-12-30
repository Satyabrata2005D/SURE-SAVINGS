"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Award, CheckCircle2, Clock, Flame, Lock, Pause, ShieldCheck, XCircle } from "lucide-react";
import { formatInrPaise, parseDecimalRupeesToPaise } from "@/domain/money/money";

interface PrioritizedRow {
  goalId: string;
  goalName: string;
  rank: number;
  priorityRank: number;
  dueDate: string;
  isOverdue: boolean;
  isPaused: boolean;
  isLocked: boolean;
  remainingPaise: string;
  dailyNeedPaise: string;
  proposedTodayPaise: string;
  shortfallTodayPaise: string;
  progressPercent: number;
  flags: string[];
  reason: string;
}

interface PrioritizerResponse {
  plan: {
    todayIso: string;
    availableTodayPaise: string;
    allocatedTotalPaise: string;
    unallocatedRemainderPaise: string;
    hasConflictingLocks: boolean;
    rows: PrioritizedRow[];
    explanation: string[];
  };
}

interface StreakDay {
  localDate: string;
  suggestedPaise: string;
  effectiveSavedPaise: string;
  status: "SAVED" | "PROTECTED" | "MISSED" | "PENDING";
  streakAfterDay: number;
}

interface StreakResponse {
  streak: {
    currentStreak: number;
    longestStreak: number;
    summaryMessage: string;
    lastSevenDays: StreakDay[];
    earnedBadges: Array<{ badgeCode: string; badgeTitle: string; badgeDescription: string; awardedOn: string }>;
  };
}

const SEG_COLORS = ["bg-[#292f21]", "bg-[#485735]", "bg-[#75864d]", "bg-[#a9b77f]", "bg-[#8c9cb7]"];

export function PrioritizerAndStreakPanels() {
  const [prio, setPrio] = useState<PrioritizerResponse | null>(null);
  const [streak, setStreak] = useState<StreakResponse | null>(null);
  const [showWhy, setShowWhy] = useState(false);
  const [lockDraft, setLockDraft] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [pRes, sRes] = await Promise.all([
      fetch("/api/v1/goals/prioritize", { cache: "no-store" }),
      fetch("/api/v1/streak", { cache: "no-store" }),
    ]);
    const [pJson, sJson] = await Promise.all([pRes.json(), sRes.json()]);
    if (pJson.success) setPrio(pJson.data);
    if (sJson.success) setStreak(sJson.data);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function applyOverride(goalId: string, body: Record<string, unknown>, label: string) {
    setMsg(null);
    const res = await fetch("/api/v1/goals/prioritize", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ goalId, ...body }),
    });
    const json = await res.json();
    if (json.success) {
      setPrio({ plan: json.data.plan });
      setMsg(label);
    }
  }

  return (
    <div className="space-y-5">
      {/* #10 Flexible Savings Streak — Warm Coral Accent */}
      {streak && (
        <section className="rounded-[24px] border border-orange-300/60 bg-gradient-to-br from-[#fff5f2] via-white to-[#fff1eb] p-5 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#c2410c]">
                <Flame className="h-3.5 w-3.5 text-[#ea580c]" aria-hidden="true" />
                Flexible Savings Streak · ₹0 Days Stay Safe
              </p>
              <h2 className="mt-1 text-xl font-semibold text-[#1e1e1c]">
                {streak.streak.currentStreak}-day streak <span className="text-xs font-normal text-[#585c58]">(Best: {streak.streak.longestStreak}d)</span>
              </h2>
              <p className="mt-0.5 text-xs text-[#7c2d12]">{streak.streak.summaryMessage}</p>
            </div>
            {streak.streak.earnedBadges.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {streak.streak.earnedBadges.map((b) => (
                  <span key={`${b.badgeCode}-${b.awardedOn}`} className="inline-flex items-center gap-1 rounded-full border border-orange-300 bg-white px-2.5 py-1 text-[10.5px] font-semibold text-[#9a3412]">
                    <Award className="h-3 w-3" aria-hidden="true" />
                    {b.badgeTitle}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="mt-4 grid grid-cols-7 gap-1.5">
            {streak.streak.lastSevenDays.length === 0 ? (
              <p className="col-span-7 text-xs text-[#686c68]">Your 7-day strip fills automatically as daily suggestions and savings are logged.</p>
            ) : (
              streak.streak.lastSevenDays.map((d) => {
                const meta =
                  d.status === "SAVED"
                    ? { label: "Saved", cls: "bg-[#ea580c] text-white border-[#c2410c]", icon: CheckCircle2 }
                    : d.status === "PROTECTED"
                      ? { label: "Protected", cls: "bg-[#fff1eb] text-[#9a3412] border-[#fdba74]", icon: ShieldCheck }
                      : d.status === "MISSED"
                        ? { label: "Missed", cls: "bg-[#f3f4f6] text-[#4b5563] border-[#d1d5db]", icon: XCircle }
                        : { label: "Pending", cls: "bg-white text-[#6b7280] border-dashed border-[#d1d5db]", icon: Clock };
                const Icon = meta.icon;
                return (
                  <div key={d.localDate} className={`rounded-xl border p-2 text-center text-[10px] ${meta.cls}`}>
                    <Icon className="mx-auto h-4 w-4" aria-hidden="true" />
                    <div className="mt-1 font-mono">{d.localDate.slice(5)}</div>
                    <div className="font-semibold">{meta.label}</div>
                  </div>
                );
              })
            )}
          </div>
        </section>
      )}

      {/* #7 Intelligent Goal Prioritization */}
      {prio && prio.plan.rows.length > 0 && (
        <section className="rounded-[24px] border border-black/[0.08] bg-white p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#485735]">
                Intelligent Goal Prioritization · Advisory Only
              </p>
              <h2 className="text-base font-semibold text-[#1e1e1c]">
                Today&apos;s allocation of {formatInrPaise(prio.plan.availableTodayPaise)}
              </h2>
            </div>
            <button type="button" onClick={() => setShowWhy((v) => !v)} className="min-h-[38px] rounded-full border border-black/15 px-3.5 text-xs font-semibold">
              {showWhy ? "Hide order rules" : "Why this order?"}
            </button>
          </div>

          {msg && <p role="status" className="rounded-xl bg-[#f4fdf6] px-3 py-2 text-xs text-[#292f21]">{msg}</p>}
          {prio.plan.hasConflictingLocks && (
            <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-xs font-semibold text-red-800">
              Conflicting locks detected: total locked amounts exceed today&apos;s available cash.
            </p>
          )}
          {showWhy && (
            <ul className="list-disc space-y-1 rounded-xl bg-[#f8faf6] p-3 pl-7 text-xs text-[#292f21]">
              {prio.plan.explanation.map((line, i) => <li key={i}>{line}</li>)}
            </ul>
          )}

          {/* Segmented Allocation Bar */}
          {BigInt(prio.plan.availableTodayPaise) > 0n && (
            <div className="flex h-4 w-full overflow-hidden rounded-full bg-black/10" role="img" aria-label="Allocation bar summing to today's available amount">
              {prio.plan.rows.map((r, i) => {
                const pct = Number((BigInt(r.proposedTodayPaise) * 100n) / BigInt(prio.plan.availableTodayPaise));
                if (pct <= 0) return null;
                return (
                  <div
                    key={r.goalId}
                    title={`${r.goalName}: ${formatInrPaise(r.proposedTodayPaise)}`}
                    className={`${SEG_COLORS[i % SEG_COLORS.length]} h-full`}
                    style={{ width: `${pct}%` }}
                  />
                );
              })}
            </div>
          )}

          <div className="space-y-2.5 text-xs">
            {prio.plan.rows.map((r) => (
              <div key={r.goalId} className="rounded-2xl border border-black/[0.08] p-3.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-mono font-semibold text-[#485735]">#{r.rank}</span>{" "}
                    <strong className="text-sm text-[#1e1e1c]">{r.goalName}</strong>
                    <span className="ml-2 text-[11px] text-[#686c68]">Due {r.dueDate}</span>
                    {r.isLocked && <span className="ml-2 inline-flex items-center gap-0.5 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-900"><Lock className="h-3 w-3" /> Locked</span>}
                    {r.isPaused && <span className="ml-2 inline-flex items-center gap-0.5 rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-semibold"><Pause className="h-3 w-3" /> Paused</span>}
                  </div>
                  <div className="font-mono text-right">
                    <p className="text-sm font-semibold text-[#292f21]">Today: {formatInrPaise(r.proposedTodayPaise)}</p>
                    {BigInt(r.shortfallTodayPaise) > 0n && (
                      <p className="text-[10.5px] text-amber-800">Shortfall: {formatInrPaise(r.shortfallTodayPaise)}</p>
                    )}
                  </div>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-black/10">
                  <div className="h-full rounded-full bg-[#485735]" style={{ width: `${r.progressPercent}%` }} />
                </div>
                <p className="text-[11px] text-[#585c58]">{r.reason} · Remaining {formatInrPaise(r.remainingPaise)}</p>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <input
                    type="number"
                    min="0"
                    placeholder="Lock ₹"
                    value={lockDraft[r.goalId] ?? ""}
                    onChange={(e) => setLockDraft((p) => ({ ...p, [r.goalId]: e.target.value }))}
                    className="min-h-[36px] w-24 rounded-lg border border-black/15 px-2 font-mono text-[11px]"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      void applyOverride(
                        r.goalId,
                        { lockedDailyPaise: lockDraft[r.goalId] ? parseDecimalRupeesToPaise(lockDraft[r.goalId]).toString() : null },
                        `Updated lock for ${r.goalName}.`,
                      )
                    }
                    className="min-h-[36px] rounded-full border border-black/15 px-3 text-[11px] font-semibold"
                  >
                    {lockDraft[r.goalId] ? "Set lock" : "Clear lock"}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void applyOverride(r.goalId, { isPaused: !r.isPaused }, `${r.isPaused ? "Resumed" : "Paused"} ${r.goalName}.`)
                    }
                    className="min-h-[36px] rounded-full border border-black/15 px-3 text-[11px] font-semibold"
                  >
                    {r.isPaused ? "Resume" : "Pause"}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
