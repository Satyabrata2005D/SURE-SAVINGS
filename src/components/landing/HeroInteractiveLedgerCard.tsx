"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  GitFork,
  HeartPulse,
  LayoutDashboard,
  Lock,
  ReceiptText,
  ShieldCheck,
  Sparkles,
  Target,
} from "lucide-react";
import { Spatial3DCard } from "@/components/motion/Spatial3DCard";
import { formatInrPaise } from "@/domain/money/money";
import { BrandLogo } from "@/components/brand/BrandLogo";

export interface HeroPersonaFixture {
  name: string;
  code: string;
  tag: string;
  verifiedPaise: string;
  selfReportedPaise: string;
  emergencyPaise: string;
  lockedPaise: string;
  receivablesPaise: string;
  dailyTargetPaise: string;
  monthlyIncome: number;
  monthlyCeiling: number;
  goalName: string;
  goalTarget: number;
  categories: Array<{ label: string; amount: number; pct: number; color: string }>;
}

const HERO_BAR_HEIGHTS = [
  24, 32, 28, 38, 45, 42, 52, 60, 56, 68, 72, 66, 74, 82, 78, 88, 92, 84, 96, 89, 95, 88, 98, 94,
];

const CALENDAR_DAYS = [
  { day: "01", state: "verified", amt: "₹220", note: "Bank Custody Verified" },
  { day: "02", state: "self", amt: "₹180", note: "Self-Reported Calendar" },
  { day: "03", state: "verified", amt: "₹250", note: "Bank Custody Verified" },
  { day: "04", state: "missed", amt: "₹0", note: "Low-Income Day · Restored" },
  { day: "05", state: "self", amt: "₹210", note: "Self-Reported Calendar" },
  { day: "06", state: "verified", amt: "₹300", note: "Bank Custody Verified" },
  { day: "07", state: "self", amt: "₹190", note: "Self-Reported Calendar" },
  { day: "08", state: "verified", amt: "₹240", note: "Bank Custody Verified" },
  { day: "09", state: "verified", amt: "₹280", note: "Bank Custody Verified" },
  { day: "10", state: "self", amt: "₹200", note: "Self-Reported Calendar" },
  { day: "11", state: "partial", amt: "₹120", note: "Partial Safe Save" },
  { day: "12", state: "verified", amt: "₹310", note: "Bank Custody Verified" },
  { day: "13", state: "self", amt: "₹230", note: "Self-Reported Calendar" },
  { day: "14", state: "verified", amt: "₹265", note: "Today · On Safe Pace" },
] as const;

type HeroTabId =
  | "overview"
  | "goals"
  | "categories"
  | "calendar"
  | "emergency"
  | "locks"
  | "receivables";

const NAV_TABS: Array<{ id: HeroTabId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "goals", label: "Dynamic Goals", icon: Target },
  { id: "categories", label: "Category Tree", icon: GitFork },
  { id: "calendar", label: "Daily Calendar", icon: Calendar },
  { id: "emergency", label: "Emergency Pocket", icon: HeartPulse },
  { id: "locks", label: "Protected Locks", icon: Lock },
  { id: "receivables", label: "Money to Receive", icon: ReceiptText },
];

export function HeroInteractiveLedgerCard({
  personas,
  demoAllowed = true,
}: {
  personas: HeroPersonaFixture[];
  demoAllowed?: boolean;
}) {
  const [activePersonaIdx, setActivePersonaIdx] = useState<0 | 1 | 2>(0);
  const [activeTab, setActiveTab] = useState<HeroTabId>("overview");
  const [hoveredBarIdx, setHoveredBarIdx] = useState<number | null>(null);
  const [selectedDayIdx, setSelectedDayIdx] = useState<number>(13);
  const [goalExtendDays, setGoalExtendDays] = useState<boolean>(false);
  const [simUnlockPreview, setSimUnlockPreview] = useState<boolean>(false);

  if (!demoAllowed || personas.length === 0) {
    return (
      <div
        data-hero-dashboard
        className="relative z-10 mx-auto mt-3 w-[min(94vw,860px)] xl:w-[min(60vw,860px)] px-1 pb-3 sm:px-0"
      >
        <Spatial3DCard
          maxTiltDeg={1.8}
          glowColor="rgba(169, 183, 127, 0.16)"
          className="rounded-[24px] shadow-[0_32px_84px_-18px_rgba(18,24,14,0.26)]"
        >
          <div className="overflow-hidden rounded-[24px] border border-black/[0.09] bg-[#f8faf7] p-6 sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/[0.07] pb-4">
              <div className="flex items-center gap-2.5">
                <BrandLogo size="compact" href="/" showTagline={false} />
                <span className="rounded-full border border-[#485735]/20 bg-[#f4fdf6] px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#292f21]">
                  PRODUCTION · USER-DEFINED WORKSPACE
                </span>
              </div>
              <span className="font-mono text-[10px] text-[#686c68]">ZERO PREDEFINED CUSTOMER DATA</span>
            </div>

            <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-3">
              <div className="ss-botanical-card rounded-2xl p-5 text-white">
                <p className="text-[10px] uppercase tracking-[0.14em] text-[#ededd2]/80">Starting Ledger Baseline</p>
                <p className="mt-2 font-mono text-3xl font-semibold">₹0.00</p>
                <p className="mt-1 text-[11px] text-[#ededd2]/80">
                  Every balance populates strictly from your authenticated entries &amp; partner ledger events.
                </p>
              </div>
              <div className="rounded-2xl border border-black/10 bg-white p-5 md:col-span-2 flex flex-col justify-between">
                <div>
                  <h3 className="text-base font-semibold text-[#1e1e1c]">
                    Build Your Personalized Savings Plan
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-[#585c58]">
                    Create your account to configure your own income sources, expenses, protected cash floor, goals, recursive categories, emergency pockets, and receivables through 11 guided setup steps.
                  </p>
                </div>
                <div className="mt-4 flex flex-wrap gap-2.5">
                  <Link
                    href="/auth/register"
                    className="inline-flex items-center gap-2 rounded-full bg-[#1e1e1c] px-5 py-2 text-xs font-semibold text-white hover:bg-[#292f21]"
                  >
                    <span>Create Customer Account</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                  <Link
                    href="/auth/login"
                    className="inline-flex items-center gap-2 rounded-full border border-black/15 bg-white px-5 py-2 text-xs font-semibold text-[#1e1e1c] hover:bg-[#f4f6f2]"
                  >
                    <span>Sign In to Resume</span>
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </Spatial3DCard>
      </div>
    );
  }

  const heroPersona = personas[activePersonaIdx] ?? personas[0];
  const selectedDay = CALENDAR_DAYS[selectedDayIdx] ?? CALENDAR_DAYS[13];

  const donutGradient = useMemo(() => {
    const cats = heroPersona.categories;
    const s1 = cats[0]?.pct ?? 35;
    const s2 = s1 + (cats[1]?.pct ?? 45);
    return `conic-gradient(#292f21 0% ${s1}%, #7c9347 ${s1}% ${s2}%, #9fb1ca ${s2}% 100%)`;
  }, [heroPersona]);

  const effectiveGoalDays = goalExtendDays ? 120 : 90;
  const effectiveDaily = Math.ceil(heroPersona.goalTarget / effectiveGoalDays);

  return (
    <div
      data-hero-dashboard
      className="relative z-10 mx-auto mt-3 w-[min(94vw,860px)] xl:w-[min(60vw,860px)] px-1 pb-3 sm:px-0"
    >
      <Spatial3DCard
        maxTiltDeg={1.8}
        glowColor="rgba(169, 183, 127, 0.16)"
        className="rounded-[24px] shadow-[0_32px_84px_-18px_rgba(18,24,14,0.26)]"
      >
        <div className="overflow-hidden rounded-[24px] border border-black/[0.09] bg-[#f8faf7]">
          {/* Clean Integrated Window Top Bar (zero overlapping corners or wrapped badges) */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-black/[0.07] bg-white px-4 py-2.5 sm:px-5">
            <div className="flex flex-wrap items-center gap-2">
              <div className="hidden items-center gap-1.5 pr-2 sm:flex">
                <span className="h-2.5 w-2.5 rounded-full bg-[#d3d7d1]" />
                <span className="h-2.5 w-2.5 rounded-full bg-[#d3d7d1]" />
                <span className="h-2.5 w-2.5 rounded-full bg-[#8fa260]" />
              </div>

              {/* Interactive Persona Switcher Segments */}
              <div
                role="tablist"
                aria-label="Select demo customer persona"
                className="inline-flex rounded-full border border-black/[0.08] bg-[#f4f6f2] p-0.5"
              >
                {personas.map((p, idx) => {
                  const active = idx === activePersonaIdx;
                  return (
                    <button
                      key={p.code}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setActivePersonaIdx(idx as 0 | 1 | 2)}
                      className={`rounded-full px-3 py-1 text-[11px] transition ${
                        active
                          ? "bg-[#292f21] font-semibold text-white shadow-sm"
                          : "font-medium text-[#585c58] hover:text-[#1e1e1c]"
                      }`}
                    >
                      {p.name}
                    </button>
                  );
                })}
              </div>

              <span className="hidden whitespace-nowrap rounded-full border border-black/[0.08] bg-[#f8faf7] px-2.5 py-1 font-mono text-[10px] font-medium text-[#485735] lg:inline-flex">
                DEMO · {heroPersona.code}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#485735]/20 bg-[#f4fdf6] px-2.5 py-1 text-[10px] font-medium text-[#292f21]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#5c7834]" />
                SHA-256 Verified · 70% Rule Active
              </span>
              <span className="hidden rounded-full border border-black/[0.08] bg-[#f7f7f5] px-2.5 py-1 text-[10px] font-semibold text-[#585c58] sm:inline-block">
                IST · Asia/Kolkata
              </span>
            </div>
          </div>

          {/* Mobile Horizontal Module Pills */}
          <div className="flex gap-1.5 overflow-x-auto border-b border-black/[0.06] bg-white/80 px-3 py-2 md:hidden">
            {NAV_TABS.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-medium transition ${
                    active
                      ? "bg-[#292f21] text-white"
                      : "border border-black/10 bg-white text-[#585c58]"
                  }`}
                >
                  <Icon className="h-3 w-3" aria-hidden="true" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* Two-Column Structured Application Grid (Credify Layout Hierarchy) */}
          <div className="grid grid-cols-1 md:grid-cols-[194px_1fr]">
            {/* Left Soft-Botanical Interactive Workspace Sidebar */}
            <aside className="hidden flex-col justify-between border-r border-black/[0.06] bg-[#f2f5ee] p-3.5 text-[#1e1e1c] md:flex">
              <div>
                <div className="px-1.5 pb-3">
                  <BrandLogo
                    href=""
                    brandName="SURE SAVINGS"
                    tagline={heroPersona.tag}
                    size="compact"
                  />
                </div>

                <nav aria-label="Hero showcase views" className="mt-2 space-y-1">
                  {NAV_TABS.map((tab) => {
                    const Icon = tab.icon;
                    const active = activeTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setActiveTab(tab.id)}
                        className={`flex w-full items-center justify-between rounded-full px-3 py-2 text-left text-[11.5px] transition-all ${
                          active
                            ? "bg-gradient-to-r from-[#a9b77f] to-[#97aa62] font-semibold text-[#141a0d] shadow-[0_6px_16px_-6px_rgba(72,87,53,0.45)]"
                            : "font-medium text-[#474b45] hover:bg-white/85 hover:text-[#1e1e1c]"
                        }`}
                      >
                        <span className="flex items-center gap-2.5 truncate">
                          <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span className="truncate">{tab.label}</span>
                        </span>
                        {tab.id === "overview" && (
                          <span
                            className={`rounded-full px-1.5 py-0.5 text-[9px] font-semibold ${
                              active ? "bg-[#292f21]/15 text-[#141a0d]" : "bg-black/[0.06] text-[#585c58]"
                            }`}
                          >
                            6
                          </span>
                        )}
                      </button>
                    );
                  })}
                </nav>
              </div>

              <div className="mt-6 rounded-2xl border border-black/[0.06] bg-white/85 p-3 shadow-sm">
                <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#485735]">
                  <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                  Custody Boundary
                </p>
                <p className="mt-1 text-[10px] leading-relaxed text-[#585c58]">
                  Self-reported saves never mix with partner-verified deposits.
                </p>
              </div>
            </aside>

            {/* Right Multi-Panel Structured Content Canvas */}
            <div className="min-w-0 p-3 sm:p-3.5">
              {/* OVERVIEW TAB: Full Credify-Structured Bento Grid + Trajectory + Category Donut */}
              {activeTab === "overview" && (
                <div className="space-y-2.5">
                  {/* Top Row: Flagship Vault Card + 3 KPI Metric Cards */}
                  <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-12">
                    {/* Hero Dark Botanical Vault Balance Card */}
                    <div className="ss-botanical-card flex flex-col justify-between rounded-2xl p-3.5 text-white lg:col-span-5">
                      <div className="flex items-center justify-between gap-2 text-[9.5px] uppercase tracking-[0.12em] text-[#ededd2]/80">
                        <span className="truncate">Verified Custody Mirror</span>
                        <span className="shrink-0 whitespace-nowrap rounded-full border border-white/20 bg-white/10 px-2 py-0.5 text-[9px] text-white">
                          Model A
                        </span>
                      </div>

                      <div className="my-2">
                        <p className="font-mono text-2xl font-semibold tracking-tight tabular-nums text-white sm:text-[26px]">
                          {formatInrPaise(heroPersona.verifiedPaise, true)}
                        </p>
                        <div className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-white/14 px-2.5 py-0.5 text-[10px] font-medium text-[#ededd2]">
                          <span>Self-reported calendar:</span>
                          <strong className="font-mono text-white">
                            {formatInrPaise(heroPersona.selfReportedPaise)}
                          </strong>
                        </div>
                      </div>

                      <div className="grid grid-cols-4 gap-1 border-t border-white/15 pt-2 text-[10px]">
                        <button
                          type="button"
                          onClick={() => setActiveTab("goals")}
                          className="rounded-lg bg-white/10 py-1.5 text-center font-medium text-white transition hover:bg-white/20"
                        >
                          Goals
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveTab("calendar")}
                          className="rounded-lg bg-white/10 py-1.5 text-center font-medium text-white transition hover:bg-white/20"
                        >
                          Calendar
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveTab("locks")}
                          className="rounded-lg bg-white/10 py-1.5 text-center font-medium text-white transition hover:bg-white/20"
                        >
                          Locks
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveTab("receivables")}
                          className="rounded-lg bg-[#ededd2] py-1.5 text-center font-semibold text-[#1e1e1c] transition hover:bg-white"
                        >
                          Receive
                        </button>
                      </div>
                    </div>

                    {/* Right 3 Structured KPI Metric Cards */}
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:col-span-7">
                      <button
                        type="button"
                        onClick={() => setActiveTab("emergency")}
                        className="flex flex-col justify-between rounded-2xl border border-black/[0.07] bg-white p-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-[#485735]/35"
                      >
                        <div className="flex items-center justify-between">
                          <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[#f4fdf6] text-[#485735]">
                            <HeartPulse className="h-3.5 w-3.5" aria-hidden="true" />
                          </span>
                          <span className="rounded-full bg-[#f4fdf6] px-2 py-0.5 text-[9px] font-semibold text-[#485735]">
                            Instant
                          </span>
                        </div>
                        <div className="mt-3">
                          <p className="text-[11px] text-[#686c68]">Emergency Reserve</p>
                          <p className="mt-0.5 font-mono text-lg font-semibold text-[#1e1e1c] tabular-nums">
                            {formatInrPaise(heroPersona.emergencyPaise)}
                          </p>
                        </div>
                        <p className="mt-2 text-[10px] text-[#585c58]">Zero-lock medical access</p>
                      </button>

                      <button
                        type="button"
                        onClick={() => setActiveTab("locks")}
                        className="flex flex-col justify-between rounded-2xl border border-black/[0.07] bg-white p-3.5 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-[#485735]/35"
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#ededd2]/60 text-[#292f21]">
                            <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                          </span>
                          <span className="shrink-0 whitespace-nowrap rounded-full bg-[#ededd2]/70 px-2 py-0.5 text-[9px] font-semibold text-[#292f21]">
                            24h Gate
                          </span>
                        </div>
                        <div className="mt-3">
                          <p className="text-[11px] text-[#686c68]">Locked Commitment</p>
                          <p className="mt-0.5 font-mono text-lg font-semibold text-[#485735] tabular-nums">
                            {formatInrPaise(heroPersona.lockedPaise)}
                          </p>
                        </div>
                        <p className="mt-2 text-[10px] text-[#585c58]">Dual admin &amp; OTP protected</p>
                      </button>

                      <button
                        type="button"
                        onClick={() => setActiveTab("receivables")}
                        className="flex flex-col justify-between rounded-2xl border border-black/[0.07] bg-white p-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-[#485735]/35"
                      >
                        <div className="flex items-center justify-between">
                          <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[#eef2f7] text-[#3c506b]">
                            <ReceiptText className="h-3.5 w-3.5" aria-hidden="true" />
                          </span>
                          <span className="rounded-full bg-[#eef2f7] px-2 py-0.5 text-[9px] font-semibold text-[#3c506b]">
                            REC-*
                          </span>
                        </div>
                        <div className="mt-3">
                          <p className="text-[11px] text-[#686c68]">Money to Receive</p>
                          <p className="mt-0.5 font-mono text-lg font-semibold text-[#1e1e1c] tabular-nums">
                            {formatInrPaise(heroPersona.receivablesPaise)}
                          </p>
                        </div>
                        <p className="mt-2 text-[10px] text-[#585c58]">Carry-forward enabled</p>
                      </button>
                    </div>
                  </div>

                  {/* Bottom Row: 24-Day Saving Trajectory Chart + Category Split Donut Statistics */}
                  <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-12">
                    {/* Interactive Cashflow & Daily Trajectory Chart Card */}
                    <div className="flex flex-col justify-between rounded-2xl border border-black/[0.07] bg-white p-3.5 shadow-sm lg:col-span-6">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-xs font-semibold text-[#1e1e1c]">24-Day Saving Trajectory</p>
                          <p className="text-[10px] text-[#686c68]">
                            {hoveredBarIdx !== null
                              ? `Day ${hoveredBarIdx + 1} Cadence · ${HERO_BAR_HEIGHTS[hoveredBarIdx]}% safe daily pace`
                              : "Hover bars to inspect daily target compliance"}
                          </p>
                        </div>
                        <div className="rounded-xl border border-black/[0.07] bg-[#f8faf7] px-2.5 py-0.5 text-right">
                          <p className="text-[8.5px] uppercase tracking-wider text-[#686c68]">Daily Target</p>
                          <p className="font-mono text-[11px] font-semibold text-[#292f21]">
                            {formatInrPaise(heroPersona.dailyTargetPaise)}
                          </p>
                        </div>
                      </div>

                      <div className="mt-2 flex h-[64px] items-end justify-between gap-1 rounded-xl bg-gradient-to-t from-[#f4f7f2] to-transparent px-2 pb-1 pt-2">
                        {HERO_BAR_HEIGHTS.map((h, i) => (
                          <span
                            key={i}
                            data-hero-bar
                            onMouseEnter={() => setHoveredBarIdx(i)}
                            onMouseLeave={() => setHoveredBarIdx(null)}
                            className="w-full cursor-pointer rounded-t-[4px] border-t border-white/55 transition-all duration-200 hover:-translate-y-1 hover:scale-x-110"
                            style={{
                              height: `${Math.max(16, Math.min(100, h - activePersonaIdx * 8))}%`,
                              background:
                                hoveredBarIdx === i
                                  ? "linear-gradient(180deg, #485735 0%, #1d2514 100%)"
                                  : i > 17
                                    ? "linear-gradient(180deg, #6b8045 0%, #3d4d26 100%)"
                                    : i > 10
                                      ? "linear-gradient(180deg, #98ab64 0%, #6d7f41 100%)"
                                      : "linear-gradient(180deg, #dce0dc 0%, #c1c6c1 100%)",
                            }}
                          />
                        ))}
                      </div>

                      <div className="mt-2 flex items-center justify-between text-[9.5px] font-mono text-[#686c68]">
                        <span>Day 01</span>
                        <span>Day 08</span>
                        <span>Day 16</span>
                        <span className="font-semibold text-[#485735]">Today</span>
                      </div>
                    </div>

                    {/* Right Category Allocation Donut Card */}
                    <div className="flex flex-col justify-between rounded-2xl border border-black/[0.07] bg-white p-3.5 shadow-sm lg:col-span-6">
                      <div className="flex items-center justify-between">
                        <div className="min-w-0 pr-2">
                          <p className="text-xs font-semibold text-[#1e1e1c]">Goal Split</p>
                          <p className="truncate text-[10px] text-[#686c68]">{heroPersona.goalName}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setActiveTab("categories")}
                          className="shrink-0 whitespace-nowrap rounded-full bg-[#f4f6f2] px-2.5 py-0.5 text-[10px] font-semibold text-[#485735] hover:bg-[#ededd2]"
                        >
                          Tree →
                        </button>
                      </div>

                      <div className="my-1.5 flex items-center gap-3">
                        {/* Crisp Concentric CSS Conic Donut Ring */}
                        <div
                          className="relative flex h-[72px] w-[72px] shrink-0 items-center justify-center rounded-full"
                          style={{ background: donutGradient }}
                        >
                          <div className="flex h-[48px] w-[48px] flex-col items-center justify-center rounded-full bg-white text-center shadow-inner">
                            <span className="text-[7.5px] uppercase text-[#686c68]">Target</span>
                            <span className="font-mono text-[9.5px] font-semibold text-[#1e1e1c]">
                              ₹{(heroPersona.goalTarget / 1000).toFixed(0)}k
                            </span>
                          </div>
                        </div>

                        <div className="min-w-0 flex-1 space-y-2">
                          {heroPersona.categories.map((cat) => (
                            <div key={cat.label}>
                              <div className="flex items-center justify-between text-[10.5px]">
                                <span className="flex items-center gap-1.5 truncate font-medium text-[#1e1e1c]">
                                  <span
                                    className="h-2 w-2 rounded-full shrink-0"
                                    style={{ backgroundColor: cat.color }}
                                  />
                                  <span className="truncate">{cat.label}</span>
                                </span>
                                <span className="font-mono text-[#585c58]">{cat.pct}%</span>
                              </div>
                              <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[#eef1ec]">
                                <div
                                  className="h-full rounded-full"
                                  style={{ width: `${cat.pct}%`, backgroundColor: cat.color }}
                                />
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="flex items-center justify-between border-t border-black/[0.06] pt-2 text-[10px] text-[#585c58]">
                        <span>70% Surplus Ceiling</span>
                        <span className="font-mono font-semibold text-[#1e1e1c]">
                          ₹{heroPersona.monthlyCeiling.toLocaleString("en-IN")}/mo
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* INTERACTIVE SUB-TAB 2: DYNAMIC GOALS & REALITY CHECK */}
              {activeTab === "goals" && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-black/[0.07] bg-white p-4">
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#485735]">
                        M-06 · ADV-03 Goal Reality Check
                      </p>
                      <h3 className="text-base font-semibold text-[#1e1e1c]">{heroPersona.goalName}</h3>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setGoalExtendDays((v) => !v)}
                        className={`rounded-full px-3 py-1.5 text-[11px] font-semibold transition ${
                          goalExtendDays
                            ? "bg-[#292f21] text-white"
                            : "border border-black/15 bg-[#f7f7f5] text-[#1e1e1c] hover:bg-[#ededd2]"
                        }`}
                      >
                        {goalExtendDays ? "120-Day Safe Duration ✓" : "Preview +30d Extension"}
                      </button>
                      <Link
                        href="/app/goals"
                        className="inline-flex items-center gap-1 rounded-full bg-[#1e1e1c] px-3.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#292f21]"
                      >
                        <span>Open Goals</span>
                        <ArrowRight className="h-3 w-3" />
                      </Link>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div className="rounded-2xl border border-black/[0.07] bg-white p-4">
                      <p className="text-[11px] text-[#686c68]">Target Amount</p>
                      <p className="mt-1 font-mono text-xl font-semibold text-[#1e1e1c]">
                        ₹{heroPersona.goalTarget.toLocaleString("en-IN")}
                      </p>
                      <p className="mt-1 text-[10px] text-[#585c58]">{effectiveGoalDays} calendar days horizon</p>
                    </div>
                    <div className="rounded-2xl border border-black/[0.07] bg-white p-4">
                      <p className="text-[11px] text-[#686c68]">Required Daily Rate (R ÷ D)</p>
                      <p className="mt-1 font-mono text-xl font-semibold text-[#485735]">
                        ₹{effectiveDaily} / day
                      </p>
                      <p className="mt-1 text-[10px] text-[#585c58]">Deterministic Banker&apos;s rounding</p>
                    </div>
                    <div className="ss-botanical-card rounded-2xl p-4 text-white">
                      <p className="text-[10px] uppercase tracking-wider text-[#ededd2]/80">70% Affordability Cap</p>
                      <p className="mt-1 font-mono text-xl font-semibold">
                        ₹{Math.floor(heroPersona.monthlyCeiling / 30)} / day
                      </p>
                      <p className="mt-1 flex items-center gap-1 text-[10px] text-[#b6ce6c]">
                        <CheckCircle2 className="h-3 w-3" /> Safe Surplus Feasibility Verified
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* INTERACTIVE SUB-TAB 3: DYNAMIC CATEGORY TREE */}
              {activeTab === "categories" && (
                <div className="space-y-3 rounded-2xl border border-black/[0.07] bg-white p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/[0.06] pb-3">
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#485735]">
                        M-07 · Zero Hardcoded Categories
                      </p>
                      <h3 className="text-base font-semibold text-[#1e1e1c]">
                        Recursive Envelope Validation (Σ Leaf = Parent)
                      </h3>
                    </div>
                    <Link
                      href="/app/goals"
                      className="rounded-full bg-[#292f21] px-3.5 py-1.5 text-[11px] font-semibold text-white"
                    >
                      Manage Tree →
                    </Link>
                  </div>

                  <div className="space-y-2.5">
                    {heroPersona.categories.map((cat) => (
                      <div
                        key={cat.label}
                        className="rounded-xl border border-black/[0.07] bg-[#f8faf7] p-3"
                      >
                        <div className="flex items-center justify-between">
                          <span className="flex items-center gap-2 text-xs font-semibold text-[#1e1e1c]">
                            <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: cat.color }} />
                            {cat.label}
                          </span>
                          <span className="font-mono text-xs font-semibold text-[#485735]">
                            ₹{cat.amount.toLocaleString("en-IN")} ({cat.pct}%)
                          </span>
                        </div>
                        <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-white">
                          <div
                            className="h-full rounded-full"
                            style={{ width: `${cat.pct}%`, backgroundColor: cat.color }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* INTERACTIVE SUB-TAB 4: DAILY IST CALENDAR HEATMAP */}
              {activeTab === "calendar" && (
                <div className="space-y-4 rounded-2xl border border-black/[0.07] bg-white p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#485735]">
                        M-10 · IST Rollover Heatmap
                      </p>
                      <h3 className="text-base font-semibold text-[#1e1e1c]">
                        Click any date to audit daily provenance
                      </h3>
                    </div>
                    <span className="rounded-full bg-[#f4fdf6] px-3 py-1 font-mono text-[11px] font-semibold text-[#292f21]">
                      Dec {selectedDay.day} · {selectedDay.amt} ({selectedDay.note})
                    </span>
                  </div>

                  <div className="grid grid-cols-7 gap-2">
                    {CALENDAR_DAYS.map((d, idx) => {
                      const active = idx === selectedDayIdx;
                      const styleMap = {
                        verified: "bg-[#292f21] text-white",
                        self: "bg-[#ededd2] text-[#292f21]",
                        partial: "bg-[#dde5ef] text-[#2f4259]",
                        missed: "bg-[#f2f2ef] text-[#686c68]",
                      };
                      return (
                        <button
                          key={d.day}
                          type="button"
                          onClick={() => setSelectedDayIdx(idx)}
                          className={`flex flex-col items-center rounded-xl p-2.5 text-center transition ${styleMap[d.state]} ${
                            active ? "ring-2 ring-[#485735] ring-offset-2" : "hover:opacity-90"
                          }`}
                        >
                          <span className="text-[10px] opacity-80">Dec {d.day}</span>
                          <span className="mt-0.5 font-mono text-xs font-semibold">{d.amt}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* INTERACTIVE SUB-TAB 5: ISOLATED EMERGENCY POCKET */}
              {activeTab === "emergency" && (
                <div className="grid grid-cols-1 gap-4 rounded-2xl border border-black/[0.07] bg-white p-5 sm:grid-cols-2">
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#485735]">
                      M-11 · Liquid Reserve Bucket
                    </p>
                    <h3 className="mt-1 text-base font-semibold text-[#1e1e1c]">
                      Emergency Fund stays zero-lock
                    </h3>
                    <p className="mt-2 font-mono text-3xl font-semibold text-[#292f21]">
                      {formatInrPaise(heroPersona.emergencyPaise, true)}
                    </p>
                    <p className="mt-2 text-xs leading-relaxed text-[#585c58]">
                      Never mixed with protected bill commitments. Available immediately for sudden medical or household shocks.
                    </p>
                    <Link
                      href="/app/emergency"
                      className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-[#1e1e1c] px-4 py-2 text-xs font-semibold text-white"
                    >
                      <span>Open Emergency Vault</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                  <div className="ss-botanical-card flex flex-col justify-between rounded-2xl p-4 text-white">
                    <span className="text-[10px] uppercase tracking-wider text-[#ededd2]/80">
                      Bucket Isolation Check
                    </span>
                    <p className="text-xs leading-relaxed text-white/90">
                      Withdrawing from Emergency Reserve leaves Goal Commitments untouched and records clean PostgreSQL ledger pairs.
                    </p>
                    <span className="rounded-full bg-white/15 px-3 py-1 text-center font-mono text-[10px] text-[#b6ce6c]">
                      available_emergency_balance ✓ Isolated
                    </span>
                  </div>
                </div>
              )}

              {/* INTERACTIVE SUB-TAB 6: PROTECTED COMMITMENT LOCKS */}
              {activeTab === "locks" && (
                <div className="space-y-4 rounded-2xl border border-black/[0.07] bg-white p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#485735]">
                        M-12 &amp; ADV-05 · Think-Before-Unlock Guard
                      </p>
                      <h3 className="text-base font-semibold text-[#1e1e1c]">
                        Locked Commitments ({formatInrPaise(heroPersona.lockedPaise)})
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSimUnlockPreview((v) => !v)}
                      className="rounded-full bg-[#292f21] px-4 py-1.5 text-[11px] font-semibold text-white"
                    >
                      {simUnlockPreview ? "Hide Impact Preview" : "Preview Early Unlock Impact"}
                    </button>
                  </div>

                  {simUnlockPreview ? (
                    <div className="rounded-xl border border-[#485735]/30 bg-[#f4fdf6] p-4 text-xs text-[#1e1e1c]">
                      <p className="font-semibold text-[#292f21]">
                        Safety Preview: Releasing ₹1,000 early raises remaining Daily Target by +₹34/day
                      </p>
                      <p className="mt-1 text-[#585c58]">
                        Requires 24-hour cooling-off timer, customer OTP confirmation, and 2 distinct Admin approvers (3-day SLA) unless fast-tracked for verified medical emergency.
                      </p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
                      <div className="rounded-xl bg-[#f8faf7] p-3">
                        <p className="font-semibold text-[#1e1e1c]">1 · Cooling-Off</p>
                        <p className="mt-0.5 text-[#585c58]">Mandatory 24-hour pause</p>
                      </div>
                      <div className="rounded-xl bg-[#f8faf7] p-3">
                        <p className="font-semibold text-[#1e1e1c]">2 · Dual Admin</p>
                        <p className="mt-0.5 text-[#585c58]">Two separate operators required</p>
                      </div>
                      <div className="rounded-xl bg-[#f8faf7] p-3">
                        <p className="font-semibold text-[#1e1e1c]">3 · Own Bank Only</p>
                        <p className="mt-0.5 text-[#585c58]">OTP verified payout boundary</p>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* INTERACTIVE SUB-TAB 7: MONEY TO RECEIVE */}
              {activeTab === "receivables" && (
                <div className="space-y-3 rounded-2xl border border-black/[0.07] bg-white p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#485735]">
                        M-14 &amp; ADV-12 · Receivables Ledger
                      </p>
                      <h3 className="text-base font-semibold text-[#1e1e1c]">
                        Money to Receive ({formatInrPaise(heroPersona.receivablesPaise)} active)
                      </h3>
                    </div>
                    <Link
                      href="/app/receivables"
                      className="rounded-full bg-[#1e1e1c] px-4 py-1.5 text-[11px] font-semibold text-white"
                    >
                      Open Spreadsheet Ledger →
                    </Link>
                  </div>

                  <div className="grid grid-cols-1 gap-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-black/[0.07] bg-[#f8faf7] px-3.5 py-2.5">
                      <div>
                        <span className="font-mono text-[10px] font-semibold text-[#485735]">
                          REC-2026-001
                        </span>
                        <p className="font-medium text-[#1e1e1c]">Monthly Student Tuition</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="rounded-full bg-[#ededd2] px-2.5 py-0.5 text-[10px] font-medium text-[#292f21]">
                          Parent-Routed Reminder
                        </span>
                        <span className="font-mono font-semibold text-[#1e1e1c]">₹1,500</span>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-black/[0.07] bg-[#f8faf7] px-3.5 py-2.5">
                      <div>
                        <span className="font-mono text-[10px] font-semibold text-[#485735]">
                          REC-2026-002
                        </span>
                        <p className="font-medium text-[#1e1e1c]">Partial Carry-Forward Example</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="rounded-full bg-[#eef2f7] px-2.5 py-0.5 text-[10px] font-medium text-[#3c506b]">
                          O + D − P − A
                        </span>
                        <span className="font-mono font-semibold text-[#1e1e1c]">Carried Auto</span>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Unified Footer Bar Inside Hero Showcase Window */}
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-black/[0.06] pt-3 text-[11px] text-[#585c58]">
                <span className="flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5 text-[#485735]" aria-hidden="true" />
                  Click sidebar tabs or trajectory bars to preview live SURE SAVINGS architecture.
                </span>
                <Link
                  href="/auth/login"
                  className="font-semibold text-[#292f21] underline underline-offset-4 hover:text-[#485735]"
                >
                  Sign in to Workspace →
                </Link>
              </div>
            </div>
          </div>
        </div>
      </Spatial3DCard>
    </div>
  );
}
