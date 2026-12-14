"use client";

import React, { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Lock, Sliders, Sparkles } from "lucide-react";
import { FloatingSentenceReveal } from "@/components/motion/FloatingSentenceReveal";
import { Spatial3DCard } from "@/components/motion/Spatial3DCard";
import { ViewportCanvasMount } from "@/components/three/ViewportCanvasMount";
import { formatInrPaise } from "@/domain/money/money";

const EcosystemVault3DCanvas = dynamic(
  () =>
    import("@/components/three/EcosystemVault3DCanvas").then((m) => m.EcosystemVault3DCanvas),
  { ssr: false },
);

interface LedgerArchetype {
  id: "deposit" | "self" | "unlock";
  label: string;
  tag: string;
  debitAccount: string;
  creditAccount: string;
  amountRupees: string;
  bucketEffect: string;
  ruleRef: string;
}

const LEDGER_ARCHETYPES: LedgerArchetype[] = [
  {
    id: "deposit",
    label: "Verified Custody Deposit",
    tag: "POSTED · PARTNER_VERIFIED",
    debitAccount: "CUSTODY_ESCROW_MIRROR_BANK",
    creditAccount: "CUSTOMER_VERIFIED_BALANCE",
    amountRupees: "₹1,500.00",
    bucketEffect: "Verified Deposited Balance (+₹1,500) · Unaffected by Self-Reported marks",
    ruleRef: "INV-04 Balanced Journal (Σ Debits = Σ Credits = 150,000p)",
  },
  {
    id: "self",
    label: "Self-Reported Calendar Save",
    tag: "ACTIVITY ONLY · NON-CUSTODIAL",
    debitAccount: "MEMO_SELF_REPORTED_ACTIVITY",
    creditAccount: "MEMO_CALENDAR_PROGRESS",
    amountRupees: "₹350.00",
    bucketEffect: "Self-Reported Tracking (+₹350) · Never enters Verified Balance bucket",
    ruleRef: "Provenance Boundary · Keeps tracking truth separate from bank custody",
  },
  {
    id: "unlock",
    label: "Protected Commitment Unlock",
    tag: "DUAL ADMIN + OTP + 24H COOL-OFF",
    debitAccount: "LOCKED_COMMITMENT_BUCKET",
    creditAccount: "VERIFIED_PAYOUT_CLEARING",
    amountRupees: "₹2,000.00",
    bucketEffect: "Locked Commitment (−₹2,000) · Recalculates Goal Daily Target T_new = R ÷ D",
    ruleRef: "CT-008 Independent Dual Approvers + 3-Day Operational SLA",
  },
];

export function InteractiveSandboxSection() {
  const [income, setIncome] = useState(18000);
  const [expenses, setExpenses] = useState(11500);
  const [cashFloor, setCashFloor] = useState(1500);
  const [goalTarget, setGoalTarget] = useState(12000);
  const [days, setDays] = useState(90);
  const [selectedArchId, setSelectedArchId] = useState<LedgerArchetype["id"]>("deposit");

  const sim = useMemo(() => {
    const disposable = Math.max(0, income - expenses - cashFloor);
    const seventyPctMonthly = Math.floor(disposable * 0.7);
    const affordableDaily = Math.floor(seventyPctMonthly / 30);
    const requiredDaily = Math.ceil(goalTarget / Math.max(1, days));
    const feasible = affordableDaily >= requiredDaily && disposable > 0;
    const recommendedDays = affordableDaily > 0 ? Math.ceil(goalTarget / affordableDaily) : 365;
    const safetyRatio = Math.min(
      100,
      requiredDaily > 0 ? Math.round((affordableDaily / requiredDaily) * 100) : 100,
    );

    return {
      disposablePaise: BigInt(disposable * 100).toString(),
      seventyPctPaise: BigInt(seventyPctMonthly * 100).toString(),
      affordableDailyPaise: BigInt(affordableDaily * 100).toString(),
      requiredDailyPaise: BigInt(requiredDaily * 100).toString(),
      feasible,
      recommendedDays,
      safetyRatio,
    };
  }, [income, expenses, cashFloor, goalTarget, days]);

  const activeArch = LEDGER_ARCHETYPES.find((a) => a.id === selectedArchId) ?? LEDGER_ARCHETYPES[0];

  return (
    <section
      id="interactive-sandbox"
      className="border-t border-black/[0.06] bg-gradient-to-b from-white via-[#f6f8f5] to-[#f4f5f5] py-20 sm:py-28"
    >
      <div className="mx-auto max-w-[1220px] px-4 sm:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-md border border-black/10 bg-white px-2.5 py-1 text-[11px] font-medium uppercase tracking-[0.12em] text-[#485735]">
              <Sliders className="h-3 w-3" aria-hidden="true" />
              EXAMPLE PLANNING SANDBOX · CUR-01 &amp; ADV-03 · PORTAL USES YOUR SAVED RECORDS
            </span>
            <FloatingSentenceReveal
              as="h2"
              className="mt-3 text-3xl font-normal tracking-[-0.025em] text-[#1e1e1c] sm:text-[42px]"
              clauses={[
                { text: "Test your", muted: true },
                { text: "70% Surplus Rule", accent: true },
                { text: "in real time" },
              ]}
            />
          </div>
          <Link
            href="/auth/login"
            className="inline-flex min-h-[40px] items-center gap-2 rounded-full bg-[#1e1e1c] px-5 text-xs font-semibold text-white transition hover:bg-[#292f21]"
          >
            <span>Sign in to Portal Simulator</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left Interactive Parametric Sliders Card */}
          <Spatial3DCard
            maxTiltDeg={2.4}
            glowColor="rgba(169, 183, 127, 0.16)"
            className="rounded-[26px] border border-black/[0.08] bg-white p-6 shadow-[0_20px_50px_-16px_rgba(24,30,18,0.08)] sm:p-7 lg:col-span-7"
          >
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              <label className="block">
                <div className="flex items-center justify-between text-xs font-medium text-[#1e1e1c]">
                  <span>Monthly Income</span>
                  <span className="font-mono font-semibold text-[#485735]">
                    ₹{income.toLocaleString("en-IN")}
                  </span>
                </div>
                <input
                  type="range"
                  min={8000}
                  max={60000}
                  step={500}
                  value={income}
                  onChange={(e) => setIncome(Number(e.target.value))}
                  className="mt-2 w-full accent-[#485735]"
                />
              </label>

              <label className="block">
                <div className="flex items-center justify-between text-xs font-medium text-[#1e1e1c]">
                  <span>Essential Living Costs</span>
                  <span className="font-mono font-semibold text-[#1e1e1c]">
                    ₹{expenses.toLocaleString("en-IN")}
                  </span>
                </div>
                <input
                  type="range"
                  min={4000}
                  max={40000}
                  step={500}
                  value={expenses}
                  onChange={(e) => setExpenses(Number(e.target.value))}
                  className="mt-2 w-full accent-[#292f21]"
                />
              </label>

              <label className="block">
                <div className="flex items-center justify-between text-xs font-medium text-[#1e1e1c]">
                  <span>Protected Cash Floor</span>
                  <span className="font-mono font-semibold text-[#6d5434]">
                    ₹{cashFloor.toLocaleString("en-IN")}
                  </span>
                </div>
                <input
                  type="range"
                  min={500}
                  max={5000}
                  step={250}
                  value={cashFloor}
                  onChange={(e) => setCashFloor(Number(e.target.value))}
                  className="mt-2 w-full accent-[#887261]"
                />
              </label>

              <label className="block">
                <div className="flex items-center justify-between text-xs font-medium text-[#1e1e1c]">
                  <span>Goal Target · {days} Days</span>
                  <span className="font-mono font-semibold text-[#1e1e1c]">
                    ₹{goalTarget.toLocaleString("en-IN")}
                  </span>
                </div>
                <div className="mt-2 flex gap-3">
                  <input
                    type="range"
                    min={3000}
                    max={80000}
                    step={1000}
                    value={goalTarget}
                    onChange={(e) => setGoalTarget(Number(e.target.value))}
                    className="w-2/3 accent-[#485735]"
                  />
                  <input
                    type="range"
                    aria-label="Duration days"
                    min={30}
                    max={365}
                    step={15}
                    value={days}
                    onChange={(e) => setDays(Number(e.target.value))}
                    className="w-1/3 accent-[#8c9cb7]"
                  />
                </div>
              </label>
            </div>

            {/* Interactive Double-Entry Journal Inspector */}
            <div className="mt-7 border-t border-black/[0.08] pt-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#585c58]">
                  PostgreSQL Immutable Double-Entry Preview
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {LEDGER_ARCHETYPES.map((arch) => (
                    <button
                      key={arch.id}
                      type="button"
                      onClick={() => setSelectedArchId(arch.id)}
                      className={`rounded-full px-3 py-1 text-[11px] font-medium transition ${
                        selectedArchId === arch.id
                          ? "bg-[#292f21] text-white shadow-sm"
                          : "border border-black/10 bg-[#f7f7f5] text-[#585c58] hover:text-[#1e1e1c]"
                      }`}
                    >
                      {arch.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-3 rounded-2xl border border-black/[0.08] bg-[#f8faf7] p-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase text-[#485735]">
                    <Lock className="h-3 w-3" aria-hidden="true" />
                    {activeArch.tag}
                  </span>
                  <span className="font-mono font-semibold text-[#1e1e1c]">
                    {activeArch.amountRupees}
                  </span>
                </div>
                <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2 font-mono text-[11px]">
                  <div className="rounded-xl bg-white px-3 py-2 border border-black/[0.06]">
                    <span className="text-[#686c68]">DEBIT: </span>
                    <span className="font-semibold text-[#1e1e1c]">{activeArch.debitAccount}</span>
                  </div>
                  <div className="rounded-xl bg-white px-3 py-2 border border-black/[0.06]">
                    <span className="text-[#686c68]">CREDIT: </span>
                    <span className="font-semibold text-[#485735]">{activeArch.creditAccount}</span>
                  </div>
                </div>
                <p className="mt-2 text-[11px] text-[#585c58]">
                  {activeArch.bucketEffect} · <em>{activeArch.ruleRef}</em>
                </p>
              </div>
            </div>
          </Spatial3DCard>

          {/* Right Botanical Real-Time Affordability Result Card */}
          <Spatial3DCard
            maxTiltDeg={3.6}
            glowColor="rgba(169, 183, 127, 0.3)"
            className="ss-botanical-card ss-card-hover relative flex flex-col justify-between overflow-hidden rounded-[26px] p-6 text-white sm:p-7 lg:col-span-5"
          >
            <div
              aria-hidden="true"
              className="ss-specular-sheen absolute inset-0 bg-gradient-to-r from-transparent via-white/25 to-transparent opacity-0"
            />
            <div className="relative z-10 flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-[10px] font-medium uppercase tracking-[0.14em] text-[#ededd2]">
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                {sim.feasible ? "FEASIBLE · SAFE PACE" : "STRETCH · EXTEND TIMELINE"}
              </span>
              <span className="font-mono text-xs text-[#a9b77f]">{sim.safetyRatio}% buffer</span>
            </div>

            {/* Real-Time Interactive 3D Ledger Core reacting cleanly to active ledger mode */}
            <div className="relative z-10 my-3 flex items-center gap-4">
              <ViewportCanvasMount className="h-[132px] w-[132px] shrink-0 overflow-hidden rounded-2xl border border-white/15 bg-black/20">
                <EcosystemVault3DCanvas activeMode={selectedArchId} className="h-full w-full" />
              </ViewportCanvasMount>
              <div className="min-w-0 flex-1">
                <p className="text-xs text-[#ededd2]/75">Safe Affordable Daily Target (70% Cap)</p>
                <p className="mt-1 font-mono text-3xl font-semibold tabular-nums text-white sm:text-4xl">
                  {formatInrPaise(sim.affordableDailyPaise)}
                  <span className="ml-1 text-base font-normal text-[#a9b77f]">/ day</span>
                </p>
                <p className="mt-1.5 text-xs text-white/80">
                  Required Pace:{" "}
                  <strong className="font-mono text-white">
                    {formatInrPaise(sim.requiredDailyPaise)}/day
                  </strong>{" "}
                  · Ceiling{" "}
                  <strong className="font-mono text-[#a9b77f]">
                    {formatInrPaise(sim.seventyPctPaise)}
                  </strong>
                </p>
              </div>
            </div>

            {/* Animated SVG Safety Gauge */}
            <div className="relative z-10 space-y-2 border-t border-white/15 pt-4">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#ededd2]/80">Protected Monthly Ceiling</span>
                <span className="font-mono font-medium">
                  {formatInrPaise(sim.disposablePaise)} disposable
                </span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/15">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#8ea64d] to-[#ededd2] transition-all duration-300"
                  style={{ width: `${Math.min(100, sim.safetyRatio)}%` }}
                />
              </div>
              <p className="flex items-center gap-1.5 text-[11px] text-[#ededd2]/90">
                <CheckCircle2 className="h-3.5 w-3.5 text-[#a9b77f]" aria-hidden="true" />
                {sim.feasible
                  ? `Goal fits comfortably inside your ${days}-day schedule.`
                  : `Reality Check suggests extending timeline to ${sim.recommendedDays} days.`}
              </p>
            </div>
          </Spatial3DCard>
        </div>
      </div>
    </section>
  );
}
