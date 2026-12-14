"use client";

import React, { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { ArrowRight, Sparkles } from "lucide-react";
import { FloatingSentenceReveal } from "@/components/motion/FloatingSentenceReveal";
import { FloatingSentenceCallout } from "@/components/motion/FloatingNarrativeStream";
import { ViewportCanvasMount } from "@/components/three/ViewportCanvasMount";

const SpatialCinemaVaultCanvas = dynamic(
  () =>
    import("@/components/three/SpatialCinemaVaultCanvas").then(
      (m) => m.SpatialCinemaVaultCanvas,
    ),
  { ssr: false },
);

const SANCTUARY_CATEGORIES = [
  {
    id: "income-floor",
    step: "01",
    badge: "CATEGORY 01",
    name: "Income & Cash Floor",
    subtag: "CUR-01 Protection",
    headline: "Essentials always reserve before a single saving rupee leaves.",
    formula: "Disposable Surplus = Max(0, Income − Essentials − Protected Cash Floor)",
    ctaHref: "/app/income",
    ctaLabel: "Explore Income & Floor",
    floats: [
      {
        eyebrow: "HOUSEHOLD GUARANTEE",
        sentence: "Groceries, rent, and medicine cash stay walled inside your protected floor.",
      },
      {
        eyebrow: "ZERO HIDDEN DEBITS",
        sentence: "Model A tracks patterns safely without touching real bank custody.",
      },
      {
        eyebrow: "DAILY ADAPTATION",
        sentence: "Low-earning gig days drop safe daily requirements smoothly to zero risk.",
      },
    ],
  },
  {
    id: "goals-categories",
    step: "02",
    badge: "CATEGORY 02",
    name: "Goals & Subcategories",
    subtag: "Dynamic Priority Tree",
    headline: "Your daily saving pace recalculates dynamically across your categories.",
    formula: "Affordable Ceiling = Disposable Surplus × 0.70  ·  Target T = Remaining ÷ Days",
    ctaHref: "/app/goals",
    ctaLabel: "Explore Dynamic Goals",
    floats: [
      {
        eyebrow: "REALITY CHECK (ADV-03)",
        sentence: "Impossible schedules trigger automatic duration extensions cleanly.",
      },
      {
        eyebrow: "PRIORITY FILLING (ADV-02)",
        sentence: "Urgent family bills fill before optional wishlist subcategories.",
      },
      {
        eyebrow: "RECURSIVE LEAF CHECK",
        sentence: "Parent goal allocations validate automatically across child envelopes.",
      },
    ],
  },
  {
    id: "emergency-locks",
    step: "03",
    badge: "CATEGORY 03",
    name: "Emergency & Protected Locks",
    subtag: "24h Cool-Off + Dual Admin",
    headline: "Dual administrative gates guard long-horizon goals without blocking emergencies.",
    formula: "24h Cooling-Off + Customer OTP + 2 Distinct Admin Approvers + 3-Day SLA",
    ctaHref: "/app/commitments",
    ctaLabel: "Inspect Emergency & Locks",
    floats: [
      {
        eyebrow: "THINK BEFORE UNLOCK (ADV-05)",
        sentence: "Unlock preview shows future daily target impact before confirmation.",
      },
      {
        eyebrow: "MEDICAL FAST-TRACK",
        sentence: "Emergency health reserves stay immediately accessible with full audit trail.",
      },
      {
        eyebrow: "SEVEN-SEAT GOVERNANCE",
        sentence: "PostgreSQL caps admin approvals strictly to seven isolated operational seats.",
      },
    ],
  },
  {
    id: "receivables",
    step: "04",
    badge: "CATEGORY 04",
    name: "Money to Receive",
    subtag: "REC-* Carry-Forward",
    headline: "Every tuition fee, tenant due, or repayment carries forward transparently.",
    formula: "Outstanding Balance = Opening + Due − Paid − Adjusted (REC-* Series)",
    ctaHref: "/app/receivables",
    ctaLabel: "Open Money to Receive",
    floats: [
      {
        eyebrow: "YES / NO / PARTIAL",
        sentence: "Partial receipts update remaining balances with deterministic integer math.",
      },
      {
        eyebrow: "GUARDIAN SAFE (ADV-12)",
        sentence: "Student dues route reminders cleanly to parents instead of minors.",
      },
      {
        eyebrow: "AUDIT READY EXPORT",
        sentence: "Export every receivable ledger cleanly in PDF, XLSX, or CSV.",
      },
    ],
  },
];

export function SpatialCinemaVaultSection() {
  const [activeIdx, setActiveIdx] = useState(0);

  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (mq?.matches) return;
    const timer = window.setInterval(() => {
      setActiveIdx((prev) => (prev + 1) % SANCTUARY_CATEGORIES.length);
    }, 6000);
    return () => window.clearInterval(timer);
  }, []);

  const current = SANCTUARY_CATEGORIES[activeIdx] ?? SANCTUARY_CATEGORIES[0];

  return (
    <section
      aria-label="Interactive 3D Wealth Architecture Vault"
      className="relative overflow-hidden bg-gradient-to-b from-[#0f150c] via-[#172112] to-[#0b1008] py-24 text-white sm:py-32"
    >
      {/* Full-Bleed Real-Time Interactive 3D Frosted Crystal Monolith + Orbital Rings Sanctuary */}
      <ViewportCanvasMount className="pointer-events-none absolute inset-0 z-0">
        <SpatialCinemaVaultCanvas activeChapter={activeIdx} />
      </ViewportCanvasMount>

      <div className="relative z-10 mx-auto max-w-[1260px] px-4 sm:px-8">
        <div className="flex flex-col items-center text-center">
          <span className="inline-flex items-center gap-2 rounded-full border border-[#a9b77f]/35 bg-[#1e2916]/80 px-3.5 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-[#d9e5b4] backdrop-blur-xl">
            <Sparkles className="h-3.5 w-3.5 text-[#b6ce6c]" aria-hidden="true" />
            INTERACTIVE 3D ARCHITECTURAL SANCTUARY · {current.name.toUpperCase()}
          </span>

          <FloatingSentenceReveal
            key={`cinema-title-${activeIdx}`}
            as="h2"
            immediate
            className="mt-4 max-w-3xl text-3xl font-normal leading-[1.14] tracking-[-0.025em] text-white sm:text-[46px]"
            clauses={[{ text: current.headline }]}
          />
          <p className="mt-3 rounded-full border border-white/15 bg-black/35 px-4 py-1 font-mono text-[11px] text-[#c7d69a] backdrop-blur-md">
            {current.formula}
          </p>
        </div>

        {/* Preserved Left / Center / Right Proportions Flanking the Restored Crystal & Gyroscope Sanctuary */}
        <div className="relative mt-10 grid min-h-[380px] grid-cols-1 items-center gap-5 lg:grid-cols-[290px_1fr_290px]">
          {/* Left Floating Sentence Column */}
          <div key={`left-${activeIdx}`} className="flex flex-col gap-4">
            <FloatingSentenceCallout
              theme="dark"
              eyebrow={current.floats[0].eyebrow}
              sentence={current.floats[0].sentence}
              delaySec={0}
            />
            <FloatingSentenceCallout
              theme="dark"
              eyebrow={current.floats[1].eyebrow}
              sentence={current.floats[1].sentence}
              delaySec={1.1}
            />
          </div>

          {/* Open Center Stage framing the Crystal Monolith & Smooth Core Pearl */}
          <div className="flex min-h-[260px] flex-col items-center justify-end pb-2 lg:min-h-[360px]">
            <Link
              href={current.ctaHref}
              className="inline-flex items-center gap-2 rounded-full border border-[#d4e2a8]/45 bg-[#ededd2] px-5 py-2.5 text-xs font-semibold text-[#182112] shadow-[0_14px_40px_rgba(0,0,0,0.45)] backdrop-blur-md transition hover:scale-[1.03] hover:bg-white"
            >
              <span>{current.ctaLabel}</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          {/* Right Floating Sentence Column */}
          <div key={`right-${activeIdx}`} className="flex flex-col gap-4">
            <FloatingSentenceCallout
              theme="dark"
              eyebrow={current.floats[2].eyebrow}
              sentence={current.floats[2].sentence}
              align="right"
              delaySec={0.6}
            />
            <div className="rounded-2xl border border-white/15 bg-[#12180e]/74 p-4 backdrop-blur-2xl shadow-[0_18px_40px_-12px_rgba(0,0,0,0.45)]">
              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#a9b77f]">
                Ledger Category Boundary
              </p>
              <p className="mt-1 text-xs leading-relaxed text-white/85">
                PostgreSQL integer-paise invariants verify every step asynchronously across isolated buckets.
              </p>
            </div>
          </div>
        </div>

        {/* Preserved 4-Column Divided Bottom Ratio Upgraded into Premium SURE SAVINGS Category Cards */}
        <div className="mt-10 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {SANCTUARY_CATEGORIES.map((cat, idx) => {
            const active = idx === activeIdx;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setActiveIdx(idx)}
                className={`group relative overflow-hidden rounded-2xl border p-4 text-left transition-all duration-300 ${
                  active
                    ? "border-[#b6ce6c]/75 bg-gradient-to-br from-white/[0.16] via-[#2b3b1e]/70 to-[#141d0f]/85 text-white shadow-[0_20px_48px_-12px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.28)] backdrop-blur-2xl"
                    : "border-white/15 bg-gradient-to-br from-white/[0.06] to-black/25 text-white/75 backdrop-blur-xl hover:border-white/30 hover:bg-white/[0.1] hover:text-white"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] tracking-[0.15em] text-[#c7dc82]">
                    {cat.badge}
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[9px] font-medium ${
                      active
                        ? "bg-[#b6ce6c]/25 text-[#ededd2]"
                        : "bg-white/10 text-white/60"
                    }`}
                  >
                    {cat.subtag}
                  </span>
                </div>
                <p className="mt-2 text-sm font-semibold tracking-tight">{cat.name}</p>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
