"use client";

import React, { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { ArrowRight, Check, Info, ShieldCheck, Sparkles, Lock, Layers, Calendar } from "lucide-react";
import { StickyEditorialNavbar } from "@/components/motion/StickyEditorialNavbar";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { FloatingSentenceReveal } from "@/components/motion/FloatingSentenceReveal";
import { HeroFloatingHeadline } from "@/components/motion/HeroFloatingHeadline";
import {
  FloatingNarrativeRibbon,
  FloatingSentenceCallout,
} from "@/components/motion/FloatingNarrativeStream";
import {
  HeroInteractiveLedgerCard,
  type HeroPersonaFixture,
} from "@/components/landing/HeroInteractiveLedgerCard";
import { SpatialCinemaVaultSection } from "@/components/landing/SpatialCinemaVaultSection";
import { IntegrationsOrbitalConstellation } from "@/components/landing/IntegrationsOrbitalConstellation";
import { Spatial3DCard } from "@/components/motion/Spatial3DCard";
import { InteractiveSandboxSection } from "@/components/landing/InteractiveSandboxSection";
import { EcosystemNetworkDiagram } from "@/components/charts/EcosystemNetworkDiagram";
import { SignalBandChart } from "@/components/charts/SignalBandChart";
import { ViewportCanvasMount } from "@/components/three/ViewportCanvasMount";
import { HeroMossCliffsFallback } from "@/components/three/HeroMossCliffsCanvas";
import { DriftwoodSignalFallback } from "@/components/three/DriftwoodSignalCanvas";
import { LagoonHorizonFallback } from "@/components/three/LagoonHorizonCanvas";
import { NatureCapsule3D } from "@/components/three/NatureCapsule3D";
import { useLocale } from "@/components/providers/LocaleProvider";

if (typeof window !== "undefined") {
  gsap.registerPlugin(ScrollTrigger);
}

const HeroMossCliffsCanvas = dynamic(
  () => import("@/components/three/HeroMossCliffsCanvas").then((m) => m.HeroMossCliffsCanvas),
  { ssr: false, loading: () => <HeroMossCliffsFallback /> },
);

const DriftwoodSignalCanvas = dynamic(
  () => import("@/components/three/DriftwoodSignalCanvas").then((m) => m.DriftwoodSignalCanvas),
  { ssr: false, loading: () => <DriftwoodSignalFallback /> },
);

const LagoonHorizonCanvas = dynamic(
  () => import("@/components/three/LagoonHorizonCanvas").then((m) => m.LagoonHorizonCanvas),
  { ssr: false, loading: () => <LagoonHorizonFallback /> },
);

interface PublicPreviewData {
  demoAllowed?: boolean;
  isDemonstrationFixture: boolean;
  disclosure: string;
  personaName?: string;
  customerCode?: string;
  sixBalances?: {
    verifiedDepositedBalancePaise: string;
    selfReportedSavingsPaise: string;
    availableEmergencyBalancePaise: string;
    lockedCommitmentBalancePaise: string;
  };
  featuredGoal?: {
    goalName: string;
    targetAmountPaise: string;
    remainingDays: number;
    requiredDailyPaise: string;
    affordableDailyPaise: string;
    feasibility: string;
  } | null;
  receivablesOutstandingPaise?: string;
}

function buildHeroPersonas(preview: PublicPreviewData | null): HeroPersonaFixture[] {
  return [
    {
      name: preview?.personaName ?? "Arjun Sen",
      code: preview?.customerCode ?? "SS-0000000003",
      tag: "Family Planner",
      verifiedPaise: preview?.sixBalances?.verifiedDepositedBalancePaise ?? "900000",
      selfReportedPaise: preview?.sixBalances?.selfReportedSavingsPaise ?? "585000",
      emergencyPaise: preview?.sixBalances?.availableEmergencyBalancePaise ?? "120000",
      lockedPaise: preview?.sixBalances?.lockedCommitmentBalancePaise ?? "330000",
      receivablesPaise: preview?.receivablesOutstandingPaise ?? "150000",
      dailyTargetPaise: preview?.featuredGoal?.requiredDailyPaise ?? "53421",
      monthlyIncome: 40000,
      monthlyCeiling: 7700,
      goalName: preview?.featuredGoal?.goalName ?? "Monthly Family Priority Plan (₹25,000)",
      goalTarget: 25000,
      categories: [
        { label: "Healthcare", amount: 8000, pct: 32, color: "#292f21" },
        { label: "Household & Bills", amount: 12000, pct: 48, color: "#7c9347" },
        { label: "Reserve Cushion", amount: 5000, pct: 20, color: "#9fb1ca" },
      ],
    },
    {
      name: "Rohan Das",
      code: "SS-0000000001",
      tag: "Delivery Partner",
      verifiedPaise: "45000",
      selfReportedPaise: "24000",
      emergencyPaise: "15000",
      lockedPaise: "20000",
      receivablesPaise: "0",
      dailyTargetPaise: "3500",
      monthlyIncome: 12000,
      monthlyCeiling: 1050,
      goalName: "Essential Bike & Rent Plan (₹900)",
      goalTarget: 900,
      categories: [
        { label: "Bike Service", amount: 450, pct: 50, color: "#292f21" },
        { label: "Utilities", amount: 300, pct: 33, color: "#7c9347" },
        { label: "Backup Buffer", amount: 150, pct: 17, color: "#9fb1ca" },
      ],
    },
    {
      name: "Ananya Roy",
      code: "SS-0000000002",
      tag: "Part-Time Gig",
      verifiedPaise: "72000",
      selfReportedPaise: "36000",
      emergencyPaise: "24000",
      lockedPaise: "30000",
      receivablesPaise: "40000",
      dailyTargetPaise: "4667",
      monthlyIncome: 14200,
      monthlyCeiling: 1540,
      goalName: "Monthly Cushion Target (₹1,200)",
      goalTarget: 1200,
      categories: [
        { label: "Health & Transit", amount: 600, pct: 50, color: "#292f21" },
        { label: "Household Share", amount: 400, pct: 33, color: "#7c9347" },
        { label: "Emergency Buffer", amount: 200, pct: 17, color: "#9fb1ca" },
      ],
    },
  ];
}

interface HealthData {
  environment: string;
  custodyMode: string;
  databaseEngine: string;
  auditChain: { valid: boolean; checkedCount: number };
  activeAdminSeats: number;
  maxAdminSeats: number;
}

const SIGNAL_CHART_POINTS = [
  { label: "D-14", value: 44 },
  { label: "D-12", value: 49 },
  { label: "D-10", value: 46 },
  { label: "D-08", value: 62 },
  { label: "D-06", value: 76 },
  { label: "D-04", value: 87 },
  { label: "D-02", value: 82 },
  { label: "Today", value: 91 },
];

export function CinematicHomepage({
  initialPreview,
  initialHealth,
}: {
  initialPreview: PublicPreviewData | null;
  initialHealth: HealthData | null;
}) {
  const demoAllowed =
    initialPreview?.demoAllowed !== false && initialHealth?.environment !== "PRODUCTION";
  const heroPersonas = React.useMemo(
    () => (demoAllowed ? buildHeroPersonas(initialPreview) : []),
    [demoAllowed, initialPreview],
  );
  const { t } = useLocale();
  const [heroScroll, setHeroScroll] = useState(0);
  const [driftScroll, setDriftScroll] = useState(0.48);
  const heroRef = useRef<HTMLElement>(null);
  const scene2Ref = useRef<HTMLElement>(null);
  const scene3Ref = useRef<HTMLElement>(null);
  const scene6Ref = useRef<HTMLElement>(null);

  useEffect(() => {
    const prefersReduced =
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;
    if (prefersReduced) return;

    const ctx = gsap.context(() => {
      gsap.fromTo(
        "[data-hero-dashboard]",
        { y: 38, rotateX: 6, scale: 0.97, opacity: 0.25, transformPerspective: 1400 },
        {
          y: 0,
          rotateX: 0,
          scale: 1,
          opacity: 1,
          duration: 1.0,
          ease: "power3.out",
          clearProps: "transform",
        },
      );
      gsap.fromTo(
        "[data-hero-bar]",
        { scaleY: 0.1, opacity: 0.25 },
        {
          scaleY: 1,
          opacity: 1,
          duration: 0.65,
          stagger: 0.024,
          ease: "power2.out",
          transformOrigin: "bottom center",
        },
      );

      if (heroRef.current) {
        ScrollTrigger.create({
          trigger: heroRef.current,
          start: "top top",
          end: "bottom top",
          onUpdate: (self) => setHeroScroll(self.progress),
        });
      }

      if (scene2Ref.current) {
        gsap.fromTo(
          "[data-scene2-card]",
          { y: 44, rotateX: 9, scale: 0.96, opacity: 0.12, transformPerspective: 1200 },
          {
            y: 0,
            rotateX: 0,
            scale: 1,
            opacity: 1,
            duration: 0.85,
            stagger: 0.15,
            ease: "power3.out",
            clearProps: "transform",
            scrollTrigger: {
              trigger: scene2Ref.current,
              start: "top 78%",
              once: true,
            },
          },
        );
      }

      gsap.fromTo(
        "[data-invariant-card]",
        { y: 34, opacity: 0.15, scale: 0.97 },
        {
          y: 0,
          opacity: 1,
          scale: 1,
          duration: 0.75,
          stagger: 0.12,
          ease: "power3.out",
          clearProps: "transform",
          scrollTrigger: {
            trigger: "#ecosystem",
            start: "top 68%",
            once: true,
          },
        },
      );

      if (scene3Ref.current) {
        ScrollTrigger.create({
          trigger: scene3Ref.current,
          start: "top bottom",
          end: "bottom top",
          onUpdate: (self) => setDriftScroll(self.progress),
        });
        gsap.fromTo(
          "[data-scene3-badge]",
          { y: 24, opacity: 0 },
          {
            y: 0,
            opacity: 1,
            duration: 0.8,
            stagger: 0.16,
            ease: "power3.out",
            clearProps: "transform",
            scrollTrigger: {
              trigger: scene3Ref.current,
              start: "top 72%",
              once: true,
            },
          },
        );
      }

      if (scene6Ref.current) {
        gsap.fromTo(
          "[data-compare-col]",
          { y: 40, opacity: 0.16, scale: 0.97 },
          {
            y: 0,
            opacity: 1,
            scale: 1,
            duration: 0.85,
            stagger: 0.14,
            ease: "power3.out",
            clearProps: "transform",
            scrollTrigger: {
              trigger: scene6Ref.current,
              start: "top 78%",
              once: true,
            },
          },
        );
      }

      gsap.fromTo(
        "[data-telemetry-card]",
        { y: 28, opacity: 0.15 },
        {
          y: 0,
          opacity: 1,
          duration: 0.7,
          stagger: 0.1,
          ease: "power3.out",
          clearProps: "transform",
          scrollTrigger: {
            trigger: "[data-telemetry-grid]",
            start: "top 84%",
            once: true,
          },
        },
      );
    });

    return () => ctx.revert();
  }, []);

  return (
    <div className="relative bg-[#fcfdfd] text-[#1e1e1c]">
      <StickyEditorialNavbar />

      <main id="main-content">
        {/* ================================================================
            SCENE 1 — CINEMATIC HERO (Reference frame_008)
        ================================================================ */}
        <section
          id="overview"
          ref={heroRef}
          className="relative flex min-h-[820px] flex-col items-center justify-between overflow-hidden pt-[76px] sm:pt-[82px]"
          style={{
            background: "var(--ss-luminous-sky)",
          }}
        >
          {/* Balanced Editorial Floating Callouts in Open Upper Margins Beside Headline (1280px+) */}
          <div className="pointer-events-none absolute inset-x-0 top-[92px] z-20 mx-auto hidden max-w-[1460px] justify-between px-6 xl:flex xl:px-10">
            <FloatingSentenceCallout
              eyebrow="Income Floor"
              sentence="Essentials and cash floor lock before daily targets compute."
              className="w-[228px]"
              delaySec={0}
            />
            <FloatingSentenceCallout
              eyebrow="Ledger Provenance"
              sentence="Self-reported tracking stays separate from custody balance."
              align="right"
              className="w-[228px]"
              delaySec={1.4}
            />
          </div>

          {/* 4-Plane Stereoscopic Floating Hero Typographic Centerpiece */}
          <HeroFloatingHeadline
            eyebrow={t.hero.eyebrow}
            headlineLine1={t.hero.headlineLine1}
            headlineLine2={t.hero.headlineLine2}
            subtitle={t.hero.subtitle}
            demoBadge={t.hero.demoBadge}
          />

          {/* Full-Featured Structured User Input Workspace with 3D Aura */}
          <div data-hero-dashboard className="relative z-20 w-full will-change-transform">
            <HeroInteractiveLedgerCard personas={heroPersonas} demoAllowed={demoAllowed} />
          </div>

          {/* Photorealistic 3D Horizon & Refractive Crystal Fin Architecture */}
          <ViewportCanvasMount eager className="pointer-events-none absolute inset-0 z-0">
            <HeroMossCliffsCanvas scrollProgress={heroScroll} />
          </ViewportCanvasMount>

          {/* Soft Obsidian-Forest Atmospheric Floor Vignette & Scroll Cue */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-16 bg-gradient-to-t from-[#161b12]/78 via-[#161b12]/30 to-transparent"
          />
          <a
            href="#clarity-pillars"
            className="relative z-30 mb-2.5 inline-flex items-center gap-2 rounded-full border border-white/25 bg-[#1a2016]/75 px-4 py-1 text-xs font-medium text-white backdrop-blur-md transition hover:bg-[#292f21]"
          >
            <Sparkles className="h-3.5 w-3.5 text-[#b6ca78]" aria-hidden="true" />
            <span>{t.hero.scrollCue}</span>
          </a>
        </section>

        {/* FLOATING STYLE SENTENCE STREAM TRANSITION */}
        <FloatingNarrativeRibbon />

        {/* ================================================================
            SCENE 2 — CLARITY & CONTROL: 3 PURE BOKEH + CRYSTAL GLASS CARDS (frame_017)
        ================================================================ */}
        <section
          id="clarity-pillars"
          ref={scene2Ref}
          className="border-t border-black/[0.08] bg-white py-24 sm:py-32"
        >
          <div className="mx-auto max-w-[1220px] px-4 sm:px-8">
            <span className="inline-block rounded-md border border-black/10 px-2.5 py-1 text-[11px] font-medium uppercase tracking-[0.12em] text-[#686c68]">
              SAVINGS INTELLIGENCE
            </span>
            <hr className="my-5 border-black/[0.08]" />

            <div className="grid grid-cols-1 items-end gap-6 lg:grid-cols-[1.4fr_0.9fr]">
              <FloatingSentenceReveal
                as="h2"
                className="text-3xl font-normal leading-[1.12] tracking-[-0.025em] sm:text-[46px]"
                clauses={[
                  { text: "Clarity and control for", muted: false },
                  { text: "every goal you define.", accent: true },
                ]}
              />
              <FloatingSentenceReveal
                as="p"
                floatLoop={false}
                staggerSec={0.08}
                className="text-sm leading-relaxed text-[#5c615c]"
                clauses={[
                  {
                    text: "You decide the goals, family categories, income streams, and payers.",
                  },
                  {
                    text: "SURE SAVINGS supplies integer-paise math, protected locks, and verifiable ledgers.",
                    muted: true,
                  },
                ]}
              />
            </div>

            {/* 3 Numbered Feature Pillars — Baseline-Aligned Full-Bleed Smoked Crystal Bokeh Cards */}
            <div className="mt-14 grid grid-cols-1 items-stretch gap-7 md:grid-cols-3">
              {/* [ 1 ] Arctic Slate Sapphire Bokeh + Smoked Frosted Crystal Card */}
              <div data-scene2-card className="h-full">
                <Spatial3DCard
                  maxTiltDeg={4.5}
                  glowColor="rgba(140, 156, 183, 0.34)"
                  className="flex h-full flex-col justify-between rounded-[26px]"
                >
                  <div className="flex flex-1 flex-col">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-[#485735]">[ 1 ]</span>
                      <span className="rounded-full bg-[#eef3f9] px-2.5 py-0.5 font-mono text-[10px] font-medium text-[#3b5276]">
                        REC-01 TREE
                      </span>
                    </div>
                    <h3 className="mt-2.5 text-lg font-medium text-[#1e1e1c]">
                      Dynamic recursive categories
                    </h3>
                    <p className="mt-2 text-xs leading-relaxed text-[#5c615c]">
                      Zero hardcoded templates. Build arbitrary family or bill subcategories with bottom-up allocation validation and SQL cycle protection.
                    </p>
                  </div>

                  <div className="relative mt-6 h-[346px] overflow-hidden rounded-[26px] border border-[#2e3e59]/20 p-4 shadow-[0_24px_56px_-16px_rgba(24,38,62,0.28)]">
                    {/* Full-bleed atmospheric blue-slate bokeh backplate (0% white spillover) */}
                    <div
                      aria-hidden="true"
                      className="absolute inset-0"
                      style={{
                        background:
                          "radial-gradient(circle at 75% 18%, #dce7f7 0%, #7d96bb 34%, #314463 72%, #172235 100%)",
                      }}
                    >
                      <div className="ss-bokeh-drift absolute -left-8 -top-8 h-44 w-44 rounded-full bg-white/35 blur-2xl" />
                      <div
                        className="ss-bokeh-drift absolute bottom-2 right-2 h-40 w-40 rounded-full bg-[#8fb0df]/40 blur-2xl"
                        style={{ animationDelay: "1.5s" }}
                      />
                    </div>

                    {/* Frosted smoked slate refractive glass ledger inset cleanly within frame */}
                    <div
                      className="ss-card-hover relative z-10 flex h-full flex-col justify-between overflow-hidden rounded-[18px] border border-white/25 p-5 text-white shadow-[0_18px_42px_-12px_rgba(10,18,32,0.55),inset_0_1px_0_rgba(255,255,255,0.28)]"
                      style={{
                        background:
                          "linear-gradient(155deg, rgba(30,45,72,0.68) 0%, rgba(15,24,40,0.86) 100%)",
                        backdropFilter: "blur(24px) saturate(140%)",
                        WebkitBackdropFilter: "blur(24px) saturate(140%)",
                      }}
                    >
                      <div
                        aria-hidden="true"
                        className="ss-specular-sheen absolute inset-0 bg-gradient-to-r from-transparent via-white/25 to-transparent opacity-0"
                      />
                      <div className="flex items-center justify-between text-xs font-medium">
                        <span className="text-[#dce7f7]">Goal Allocation Tree</span>
                        <span className="rounded-full border border-white/15 bg-white/10 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-white">
                          ₹25,000
                        </span>
                      </div>

                      <div className="grid grid-cols-3 gap-2">
                        <div className="rounded-xl border border-white/12 bg-white/[0.07] p-2.5">
                          <p className="text-[10px] text-white/70">Healthcare</p>
                          <p className="mt-0.5 font-mono text-sm font-semibold text-white">₹8,000</p>
                          <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-white/15">
                            <div className="h-full w-[32%] rounded-full bg-[#9ec1ef]" />
                          </div>
                        </div>
                        <div className="rounded-xl border border-white/12 bg-white/[0.07] p-2.5">
                          <p className="text-[10px] text-white/70">Household</p>
                          <p className="mt-0.5 font-mono text-sm font-semibold text-white">₹12,000</p>
                          <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-white/15">
                            <div className="h-full w-[48%] rounded-full bg-[#b7cf7a]" />
                          </div>
                        </div>
                        <div className="rounded-xl border border-white/12 bg-white/[0.07] p-2.5">
                          <p className="text-[10px] text-white/70">Reserves</p>
                          <p className="mt-0.5 font-mono text-sm font-semibold text-white">₹5,000</p>
                          <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-white/15">
                            <div className="h-full w-[20%] rounded-full bg-[#ededd2]" />
                          </div>
                        </div>
                      </div>

                      <div className="space-y-2 border-t border-white/15 pt-3 text-[11px]">
                        <div className="flex justify-between text-white/90">
                          <span>Self · Spouse · Parents</span>
                          <span className="font-mono text-[#c5dbf7]">4 leaves</span>
                        </div>
                        <div className="flex items-center justify-between text-white/90">
                          <span>Rent &amp; Electricity Bills</span>
                          <Link
                            href="/app/goals"
                            className="inline-flex items-center gap-1 font-mono font-medium text-[#dce8b8] hover:text-white"
                          >
                            <span>Due-linked</span>
                            <ArrowRight className="h-3 w-3" aria-hidden="true" />
                          </Link>
                        </div>
                      </div>
                    </div>
                  </div>
                </Spatial3DCard>
              </div>

              {/* [ 2 ] Botanical Canopy Bokeh + Smoked Emerald Frosted Card */}
              <div data-scene2-card className="h-full">
                <Spatial3DCard
                  maxTiltDeg={4.5}
                  glowColor="rgba(169, 183, 127, 0.36)"
                  className="flex h-full flex-col justify-between rounded-[26px]"
                >
                  <div className="flex flex-1 flex-col">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-[#485735]">[ 2 ]</span>
                      <span className="rounded-full bg-[#eef4e3] px-2.5 py-0.5 font-mono text-[10px] font-medium text-[#3b4f21]">
                        CUR-01 · 70% RULE
                      </span>
                    </div>
                    <h3 className="mt-2.5 text-lg font-medium text-[#1e1e1c]">
                      70% surplus daily pacing
                    </h3>
                    <p className="mt-2 text-xs leading-relaxed text-[#5c615c]">
                      Reconciles mathematical target R ÷ D against your protected cash floor and 70% surplus rule—without silently hiding shortfalls.
                    </p>
                  </div>

                  <div className="relative mt-6 h-[346px] overflow-hidden rounded-[26px] border border-[#293a1a]/25 p-4 shadow-[0_24px_56px_-16px_rgba(20,30,14,0.3)]">
                    <div
                      aria-hidden="true"
                      className="absolute inset-0"
                      style={{
                        backgroundImage:
                          "radial-gradient(circle at 70% 20%, rgba(186,208,117,0.72) 0%, rgba(65,86,34,0.86) 46%, rgba(16,22,12,0.98) 100%), url('/textures/studio/moss-capsule.jpg')",
                        backgroundSize: "cover",
                        backgroundPosition: "center",
                      }}
                    >
                      <div className="ss-bokeh-drift absolute -left-6 top-6 h-40 w-40 rounded-full bg-[#dceaa4]/40 blur-2xl" />
                      <div
                        className="ss-bokeh-drift absolute bottom-2 right-6 h-36 w-36 rounded-full bg-[#8ea64d]/45 blur-2xl"
                        style={{ animationDelay: "2s" }}
                      />
                    </div>

                    <div
                      className="ss-card-hover relative z-10 flex h-full flex-col justify-between overflow-hidden rounded-[18px] border border-white/25 p-5 text-white shadow-[0_18px_42px_-12px_rgba(12,18,8,0.58),inset_0_1px_0_rgba(255,255,255,0.28)]"
                      style={{
                        background:
                          "linear-gradient(155deg, rgba(28,39,20,0.68) 0%, rgba(14,20,10,0.88) 100%)",
                        backdropFilter: "blur(24px) saturate(140%)",
                        WebkitBackdropFilter: "blur(24px) saturate(140%)",
                      }}
                    >
                      <div
                        aria-hidden="true"
                        className="ss-specular-sheen absolute inset-0 bg-gradient-to-r from-transparent via-white/25 to-transparent opacity-0"
                      />
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-[#dce8c4]">Affordability Engine</span>
                        <span className="rounded-full border border-white/15 bg-white/10 px-2.5 py-0.5 font-mono text-[10px] text-[#dce8b8]">
                          7,000 bps
                        </span>
                      </div>

                      <div>
                        <div className="flex items-baseline justify-between">
                          <p className="font-mono text-4xl font-semibold tracking-tight text-white">
                            70.0%
                            <span className="ml-2 text-base font-medium text-[#b5cf6d]">↗</span>
                          </p>
                          <span className="rounded-full bg-[#6d8442]/30 px-2.5 py-0.5 text-[10px] font-medium text-[#dce8b8]">
                            Floor Safe
                          </span>
                        </div>
                        <p className="mt-2 text-xs font-medium text-white">Illustrative Formula Example (70% Rule)</p>
                        <p className="mt-0.5 text-[11px] leading-snug text-white/80">
                          ₹12,000 income − ₹9,500 costs − ₹1,000 floor = ₹1,050 ceiling.
                        </p>
                        <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-white/15">
                          <div className="h-full w-[70%] rounded-full bg-gradient-to-r from-[#8fa653] to-[#dce8b8]" />
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-2 border-t border-white/15 pt-3 text-[11px]">
                        <div>
                          <p className="text-white/70">Required</p>
                          <p className="font-mono font-semibold text-white">₹30/d</p>
                        </div>
                        <div>
                          <p className="text-white/70">Affordable</p>
                          <p className="font-mono font-semibold text-[#b5cf6d]">₹35/d</p>
                        </div>
                        <div className="text-right">
                          <p className="text-white/70">Status</p>
                          <Link
                            href="/#interactive-sandbox"
                            className="inline-flex items-center justify-end gap-1 font-semibold text-[#dce8b8] hover:text-white"
                          >
                            <span>FEASIBLE</span>
                            <ArrowRight className="h-3 w-3" aria-hidden="true" />
                          </Link>
                        </div>
                      </div>
                    </div>
                  </div>
                </Spatial3DCard>
              </div>

              {/* [ 3 ] Warm Bronze-Travertine Bokeh + Smoked Umber Crystal Card */}
              <div data-scene2-card className="h-full">
                <Spatial3DCard
                  maxTiltDeg={4.5}
                  glowColor="rgba(197, 172, 135, 0.34)"
                  className="flex h-full flex-col justify-between rounded-[26px]"
                >
                  <div className="flex flex-1 flex-col">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-[#485735]">[ 3 ]</span>
                      <span className="rounded-full bg-[#f5f0e7] px-2.5 py-0.5 font-mono text-[10px] font-medium text-[#66543c]">
                        ADV-12 LEDGER
                      </span>
                    </div>
                    <h3 className="mt-2.5 text-lg font-medium text-[#1e1e1c]">
                      Money to Receive ledger
                    </h3>
                    <p className="mt-2 text-xs leading-relaxed text-[#5c615c]">
                      Track tuition students, tenants, or repayments with YES/NO/PARTIAL actions, carry-forward balances, and guardian-safe reminders.
                    </p>
                  </div>

                  <div className="relative mt-6 h-[346px] overflow-hidden rounded-[26px] border border-[#5c4b36]/25 p-4 shadow-[0_24px_56px_-16px_rgba(46,36,24,0.28)]">
                    <div
                      aria-hidden="true"
                      className="absolute inset-0"
                      style={{
                        background:
                          "radial-gradient(circle at 26% 18%, #ecdcc2 0%, #b19672 38%, #5e4b35 76%, #2b2116 100%)",
                      }}
                    >
                      <div className="ss-bokeh-drift absolute -right-8 -top-4 h-44 w-44 rounded-full bg-white/35 blur-2xl" />
                      <div
                        className="ss-bokeh-drift absolute bottom-4 left-4 h-36 w-36 rounded-full bg-[#dfc6a1]/45 blur-2xl"
                        style={{ animationDelay: "1.2s" }}
                      />
                    </div>

                    <div
                      className="ss-card-hover relative z-10 flex h-full flex-col justify-between overflow-hidden rounded-[18px] border border-white/25 p-5 text-white shadow-[0_18px_42px_-12px_rgba(24,18,12,0.56),inset_0_1px_0_rgba(255,255,255,0.28)]"
                      style={{
                        background:
                          "linear-gradient(155deg, rgba(58,46,31,0.7) 0%, rgba(28,21,14,0.88) 100%)",
                        backdropFilter: "blur(24px) saturate(135%)",
                        WebkitBackdropFilter: "blur(24px) saturate(135%)",
                      }}
                    >
                      <div
                        aria-hidden="true"
                        className="ss-specular-sheen absolute inset-0 bg-gradient-to-r from-transparent via-white/25 to-transparent opacity-0"
                      />
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-[#f2e5d0]">Receivables Carry-Forward</span>
                        <span className="rounded-full border border-white/15 bg-white/10 px-2.5 py-0.5 font-mono text-[10px] text-[#ededd2]">
                          REC-*
                        </span>
                      </div>

                      <div>
                        <p className="font-mono text-3xl font-semibold tracking-tight text-white tabular-nums">
                          O + D − P − A
                        </p>
                        <p className="mt-1.5 text-[11px] text-white/80">
                          Idempotent schedules · Partial receipt isolation
                        </p>
                        <div className="mt-3 flex flex-wrap gap-1.5 font-mono text-[10px]">
                          <span className="rounded-md border border-white/15 bg-white/10 px-2 py-0.5 text-[#b5cf6d]">
                            YES · Paid
                          </span>
                          <span className="rounded-md border border-white/15 bg-white/10 px-2 py-0.5 text-[#f2dfbe]">
                            PARTIAL
                          </span>
                          <span className="rounded-md border border-white/15 bg-white/10 px-2 py-0.5 text-white/75">
                            NO · Carry
                          </span>
                        </div>
                      </div>

                      <div className="space-y-2 border-t border-white/15 pt-3 text-[11px]">
                        <div className="flex justify-between text-white/90">
                          <span>Unpaid Month 1 → Month 2</span>
                          <span className="font-mono text-[#ededd2]">₹900 → ₹1,800</span>
                        </div>
                        <div className="flex items-center justify-between text-white/90">
                          <span>Minor / Student Reminders</span>
                          <Link
                            href="/app/receivables"
                            className="inline-flex items-center gap-1 font-medium text-[#ededd2] hover:text-white"
                          >
                            <span>Parent Routed</span>
                            <ArrowRight className="h-3 w-3" aria-hidden="true" />
                          </Link>
                        </div>
                      </div>
                    </div>
                  </div>
                </Spatial3DCard>
              </div>
            </div>
          </div>
        </section>

        {/* FLAGSHIP DARK CINEMA 3D CRYSTAL SANCTUARY & FLOATING SENTENCES */}
        <SpatialCinemaVaultSection />

        {/* INTERACTIVE REAL-TIME 70% SURPLUS SANDBOX + DOUBLE-ENTRY INSPECTOR */}
        <InteractiveSandboxSection />

        {/* ================================================================
            SCENE 3 — KINETIC BOTANICAL 3D RIBBON & SIGNAL CARD
        ================================================================ */}
        <section
          ref={scene3Ref}
          className="relative overflow-hidden py-28 sm:py-36"
          style={{
            background: "radial-gradient(circle at 50% 45%, #f6f7f6 0%, #ecedec 100%)",
          }}
        >
          <ViewportCanvasMount className="pointer-events-none absolute inset-0 z-0">
            <DriftwoodSignalCanvas scrollProgress={driftScroll} />
          </ViewportCanvasMount>

          <div className="relative z-10 mx-auto flex max-w-[1100px] flex-col items-center px-4 sm:px-8">
            <div className="relative w-full max-w-[390px]">
              {/* Top-left floating translucent white badge (frame_028) */}
              <div data-scene3-badge className="ss-float-card relative z-20 -mb-12 -ml-4 w-[240px] sm:-ml-14">
                <Spatial3DCard
                  maxTiltDeg={5}
                  className="ss-glass-light rounded-2xl p-4"
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <p className="font-mono text-2xl font-semibold tracking-tight text-[#1e1e1c] tabular-nums">
                        +₹1,050
                      </p>
                      <p className="text-[11px] text-[#585c58]">70% affordable monthly ceiling</p>
                    </div>
                    <Info className="h-4 w-4 text-[#686c68]" aria-hidden="true" />
                  </div>
                  <Link
                    href="/app/goals"
                    className="mt-3 flex min-h-[36px] items-center justify-between rounded-full bg-[#020202] px-4 text-xs font-medium text-white transition hover:bg-[#292f21]"
                  >
                    <span>Open Goals</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </Spatial3DCard>
              </div>

              {/* Center Tall Botanical Forest-Green Card */}
              <Spatial3DCard
                maxTiltDeg={3.5}
                glowColor="rgba(169, 183, 127, 0.25)"
                className="ss-botanical-card relative z-10 overflow-hidden rounded-[22px] p-6 pt-16 text-white"
              >
                <div className="flex items-center justify-between text-xs text-white/90">
                  <span className="inline-flex items-center gap-2 font-medium">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#a9b77f]" />
                    Buffer &amp; Commitment Signal
                  </span>
                  <Info className="h-4 w-4 text-white/60" aria-hidden="true" />
                </div>

                <div className="mt-4">
                  <SignalBandChart points={SIGNAL_CHART_POINTS} calloutLabel="87% Safe" />
                </div>

                <ul className="mt-5 space-y-2.5 border-t border-white/15 pb-8 pt-4 text-xs text-white/90">
                  <li className="flex items-center gap-2.5">
                    <Check className="h-3.5 w-3.5 text-[#a9b77f]" aria-hidden="true" />
                    <span>Emergency fund stays immediately accessible</span>
                  </li>
                  <li className="flex items-center gap-2.5">
                    <Check className="h-3.5 w-3.5 text-[#a9b77f]" aria-hidden="true" />
                    <span>Protected lock enforces 24h cooling-off</span>
                  </li>
                  <li className="flex items-center gap-2.5">
                    <Check className="h-3.5 w-3.5 text-[#a9b77f]" aria-hidden="true" />
                    <span>Bill-date release reserved atomically</span>
                  </li>
                </ul>
              </Spatial3DCard>

              {/* Bottom-right floating Unlock / Risk Alert Badge */}
              <div
                data-scene3-badge
                className="ss-float-card relative z-20 -mr-4 -mt-4 ml-auto w-[235px] sm:-mr-14"
                style={{ animationDelay: "1.45s" }}
              >
                <Spatial3DCard
                  maxTiltDeg={5}
                  className="overflow-hidden rounded-2xl border border-black/15 shadow-2xl"
                >
                  <div className="bg-[#25321e]/90 px-4 py-2 text-xs font-medium text-white backdrop-blur-md">
                    Think-Before-Unlock Guard
                  </div>
                  <div className="bg-white px-4 py-3 text-xs leading-snug text-[#1e1e1c]">
                    Early unlock previews daily target impact, requires dual admin approval &amp; OTP, and fast-tracks medical emergencies.
                  </div>
                </Spatial3DCard>
              </div>
            </div>
          </div>
        </section>

        {/* ================================================================
            SCENE 4 — ARCHITECTURE NETWORK (Clean White + Mint Wash)
        ================================================================ */}
        <section id="ecosystem" className="bg-white py-24 sm:py-32">
          <div className="mx-auto max-w-[1220px] px-4 sm:px-8">
            <FloatingSentenceReveal
              as="h2"
              className="text-3xl font-normal leading-[1.12] tracking-[-0.025em] sm:text-[46px]"
              clauses={[
                { text: "One system.", muted: true },
                { text: "Clear boundaries across every rupee.", muted: false },
              ]}
            />

            <Spatial3DCard maxTiltDeg={2} className="mt-10 rounded-3xl">
              <EcosystemNetworkDiagram />
            </Spatial3DCard>

            <div className="mt-14 grid grid-cols-1 gap-8 border-t border-black/10 pt-10 lg:grid-cols-[0.9fr_1.4fr]">
              <div>
                <span className="inline-block rounded-md border border-black/10 px-2.5 py-1 text-[10px] font-medium uppercase tracking-[0.12em] text-[#585c58]">
                  CORE INVARIANTS
                </span>
                <h3 className="mt-3 text-2xl font-normal uppercase tracking-tight text-[#1e1e1c]">
                  Built to prevent false financial states
                </h3>
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div data-invariant-card>
                  <Spatial3DCard
                    maxTiltDeg={4}
                    className="ss-card-hover flex h-full flex-col justify-between rounded-2xl border border-black/[0.08] bg-gradient-to-br from-[#fafcf9] to-[#f1f5ee] p-5 shadow-sm"
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[#25311d] text-[#dce8b8]">
                          <Layers className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <span className="rounded-full bg-[#e6eee0] px-2.5 py-0.5 font-mono text-[9.5px] font-semibold text-[#3a4d25]">
                          Σ Debits = Σ Credits
                        </span>
                      </div>
                      <h4 className="mt-3.5 text-sm font-semibold text-[#1e1e1c]">
                        Double-Entry Ledger
                      </h4>
                      <p className="mt-1.5 text-xs leading-relaxed text-[#585c58]">
                        PostgreSQL triggers enforce Σ Debits = Σ Credits in integer paise. Posted journals are immutable forever.
                      </p>
                    </div>
                  </Spatial3DCard>
                </div>

                <div data-invariant-card>
                  <Spatial3DCard
                    maxTiltDeg={4}
                    className="ss-card-hover flex h-full flex-col justify-between rounded-2xl border border-black/[0.08] bg-gradient-to-br from-[#fafcf9] to-[#f1f5ee] p-5 shadow-sm"
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[#25311d] text-[#dce8b8]">
                          <Calendar className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <span className="rounded-full bg-[#e6eee0] px-2.5 py-0.5 font-mono text-[9.5px] font-semibold text-[#3a4d25]">
                          6 Isolated Buckets
                        </span>
                      </div>
                      <h4 className="mt-3.5 text-sm font-semibold text-[#1e1e1c]">
                        Provenance Separation
                      </h4>
                      <p className="mt-1.5 text-xs leading-relaxed text-[#585c58]">
                        Self-reported calendar saves and Setu AA observations never masquerade as partner-verified deposits.
                      </p>
                    </div>
                  </Spatial3DCard>
                </div>

                <div data-invariant-card>
                  <Spatial3DCard
                    maxTiltDeg={4}
                    className="ss-card-hover flex h-full flex-col justify-between rounded-2xl border border-black/[0.08] bg-gradient-to-br from-[#fafcf9] to-[#f1f5ee] p-5 shadow-sm"
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[#25311d] text-[#dce8b8]">
                          <Lock className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <span className="rounded-full bg-[#e6eee0] px-2.5 py-0.5 font-mono text-[9.5px] font-semibold text-[#3a4d25]">
                          Max 7 Seats
                        </span>
                      </div>
                      <h4 className="mt-3.5 text-sm font-semibold text-[#1e1e1c]">
                        Dual-Approval &amp; 7 Seats
                      </h4>
                      <p className="mt-1.5 text-xs leading-relaxed text-[#585c58]">
                        Isolated Admin Portal enforces a database-locked 7-seat maximum, MFA, and two distinct approvers.
                      </p>
                    </div>
                  </Spatial3DCard>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ================================================================
            SCENE 5 — INTERACTIVE ORBITAL CONSTELLATION & 3D NATURE CAPSULE
        ================================================================ */}
        <IntegrationsOrbitalConstellation />

        {/* ================================================================
            SCENE 6 — COMPARISON MATRIX OVER RIVER BOULDERS (frame_059)
        ================================================================ */}
        <section
          ref={scene6Ref}
          className="relative overflow-hidden bg-gradient-to-b from-[#d8dbd8] via-[#cecfce] to-[#c4c8c4] pb-24 pt-20 text-[#1e1e1c] sm:pb-32"
        >
          <ViewportCanvasMount className="pointer-events-none absolute inset-x-0 bottom-0 h-[420px]">
            <LagoonHorizonCanvas mode="comparison" className="h-full w-full opacity-95" />
          </ViewportCanvasMount>

          <div className="relative z-10 mx-auto max-w-[1040px] px-4 sm:px-8">
            <div className="text-center">
              <span className="inline-block rounded-md border border-[#292f21]/15 bg-white/75 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#292f21] backdrop-blur-md">
                WHY SURE SAVINGS
              </span>
              <FloatingSentenceReveal
                as="h2"
                className="mt-4 text-3xl font-normal tracking-[-0.025em] text-[#1e1e1c] sm:text-[44px]"
                clauses={[
                  { text: "Engineered for real-life variable income." },
                  { text: "Not rigid spreadsheets.", muted: true },
                ]}
              />
            </div>

            <div className="mt-12 grid grid-cols-1 items-stretch gap-3 text-white md:grid-cols-[1.5fr_0.9fr_0.9fr]">
              <div data-compare-col>
                <Spatial3DCard
                  maxTiltDeg={3}
                  className="h-full rounded-2xl border border-white/25 bg-[#20261d]/86 p-6 shadow-2xl backdrop-blur-xl"
                >
                  <p className="text-xs font-medium uppercase tracking-wider text-white/75">
                    Core Safeguards
                  </p>
                  <ul className="mt-5 divide-y divide-white/15 text-sm">
                    <li className="py-3.5">Customer-defined recursive categories</li>
                    <li className="py-3.5">Integer-paise double-entry ledger</li>
                    <li className="py-3.5">Six separate balance buckets</li>
                    <li className="py-3.5">Dual-approval protected unlock &amp; 3-day SLA</li>
                    <li className="py-3.5">Receivables carry-forward &amp; guardian routing</li>
                  </ul>
                </Spatial3DCard>
              </div>

              <div data-compare-col data-compare-featured className="relative -my-3">
                <Spatial3DCard
                  maxTiltDeg={4}
                  glowColor="rgba(169, 183, 127, 0.35)"
                  className="flex h-full flex-col justify-between rounded-2xl bg-[#ededd2] p-6 text-[#1e1e1c] shadow-2xl"
                >
                  <div>
                    <p className="flex items-center gap-2 text-sm font-semibold">
                      <img
                        src="/brand/sure-savings-logo.png"
                        alt="SURE SAVINGS — Smart Income Buffer"
                        width={22}
                        height={22}
                        className="h-[22px] w-[22px] shrink-0 object-contain"
                      />
                      <span>SURE SAVINGS</span>
                    </p>
                    <ul className="mt-5 divide-y divide-black/10 text-sm font-medium">
                      <li className="flex items-center justify-center py-3.5">
                        <Check className="h-4 w-4 text-[#292f21]" aria-label="Included" />
                      </li>
                      <li className="flex items-center justify-center py-3.5">
                        <Check className="h-4 w-4 text-[#292f21]" aria-label="Included" />
                      </li>
                      <li className="flex items-center justify-center py-3.5">
                        <Check className="h-4 w-4 text-[#292f21]" aria-label="Included" />
                      </li>
                      <li className="flex items-center justify-center py-3.5">
                        <Check className="h-4 w-4 text-[#292f21]" aria-label="Included" />
                      </li>
                      <li className="flex items-center justify-center py-3.5">
                        <Check className="h-4 w-4 text-[#292f21]" aria-label="Included" />
                      </li>
                    </ul>
                  </div>
                  <p className="mt-4 text-center text-xs font-semibold text-[#485735]">
                    Zero hidden locks · Transparent provenance
                  </p>
                </Spatial3DCard>
              </div>

              <div data-compare-col>
                <Spatial3DCard
                  maxTiltDeg={3}
                  className="h-full rounded-2xl border border-white/25 bg-[#262a23]/84 p-6 text-center text-white/90 shadow-2xl backdrop-blur-xl"
                >
                  <p className="text-xs font-medium uppercase tracking-wider">Generic Apps</p>
                  <ul className="mt-5 divide-y divide-white/15 text-xs">
                    <li className="py-4">Fixed categories</li>
                    <li className="py-4">Mutable float state</li>
                    <li className="py-4">Blended totals</li>
                    <li className="py-4">Arbitrary friction</li>
                    <li className="py-4">Manual spreadsheets</li>
                  </ul>
                </Spatial3DCard>
              </div>
            </div>
          </div>
        </section>

        {/* ================================================================
            SCENE 7 — KINETIC INLINE-CAPSULE CTA & LIVE SYSTEM TELEMETRY (frame_069)
        ================================================================ */}
        <section className="relative overflow-hidden bg-gradient-to-b from-[#f4f6f5] via-[#f0f3ee] to-[#eaece9] py-24 sm:py-32">
          {/* Ambient Orbital Halo Rings & Volumetric Aurora Glow */}
          <div
            aria-hidden="true"
            className="ss-bokeh-drift pointer-events-none absolute left-1/2 top-24 h-[460px] w-[780px] -translate-x-1/2 rounded-full opacity-55 blur-3xl"
            style={{
              background:
                "radial-gradient(ellipse at 50% 45%, rgba(169,183,127,0.28) 0%, rgba(215,227,188,0.22) 48%, transparent 75%)",
            }}
          />

          <div className="relative z-10 mx-auto max-w-[1180px] px-4 text-center sm:px-8">
            <span className="inline-flex items-center gap-2 rounded-full border border-[#485735]/18 bg-white/80 px-3.5 py-1 text-[10.5px] font-semibold uppercase tracking-[0.15em] text-[#485735] shadow-xs backdrop-blur-md">
              <span className="h-1.5 w-1.5 rounded-full bg-[#6d8a3a]" />
              READY FOR YOUR PERSONAL WORKSPACE
            </span>
            <h2 className="mx-auto mt-5 max-w-4xl text-3xl font-normal leading-[1.28] tracking-[-0.03em] text-[#1e1e1c] sm:text-[52px]">
              <span
                className="ss-hero-word-float inline-block text-[#7e857f]"
                style={
                  {
                    "--ss-float-amp": "-4px",
                    "--ss-float-dur": "5.2s",
                    "--ss-float-rot": "-0.25deg",
                  } as React.CSSProperties
                }
              >
                Build clarity
              </span>{" "}
              <ViewportCanvasMount className="mx-1 inline-block align-middle">
                <NatureCapsule3D
                  variant="moss"
                  className="h-[38px] w-[100px] shadow-xl sm:h-[48px] sm:w-[132px]"
                />
              </ViewportCanvasMount>{" "}
              <span
                className="ss-hero-word-float inline-block text-[#7e857f]"
                style={
                  {
                    animationDelay: "0.45s",
                    "--ss-float-amp": "4px",
                    "--ss-float-dur": "5.6s",
                    "--ss-float-rot": "0.25deg",
                  } as React.CSSProperties
                }
              >
                into every rupee.
              </span>
              <br />
              <span
                className="ss-hero-word-float inline-block"
                style={
                  {
                    animationDelay: "0.9s",
                    "--ss-float-amp": "-4.5px",
                    "--ss-float-dur": "5.4s",
                    "--ss-float-rot": "-0.2deg",
                  } as React.CSSProperties
                }
              >
                Save at a calmer pace
              </span>{" "}
              <ViewportCanvasMount className="mx-1 inline-block align-middle">
                <NatureCapsule3D
                  variant="stone"
                  className="h-[38px] w-[100px] shadow-xl sm:h-[48px] sm:w-[132px]"
                />
              </ViewportCanvasMount>
            </h2>

            <p className="mx-auto mt-5 max-w-xl text-sm leading-relaxed text-[#525652]">
              Create your own income buffer, add custom categories and goals, record daily progress, and manage emergency reserves and receivables purely from your own data.
            </p>

            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <Link
                href="/auth/login"
                className="inline-flex min-h-[46px] items-center rounded-full border border-black/15 bg-white px-6 text-xs font-semibold text-[#1e1e1c] shadow-sm transition hover:-translate-y-0.5 hover:bg-[#ededd2]"
              >
                Sign in (Existing Customer)
              </Link>
              <Link
                href="/auth/register"
                className="group relative inline-flex min-h-[46px] items-center gap-2.5 overflow-hidden rounded-full bg-gradient-to-r from-[#171d13] via-[#27341d] to-[#394d26] pl-2 pr-6 text-xs font-semibold text-white shadow-[0_16px_36px_-10px_rgba(24,33,18,0.42)] transition-all hover:-translate-y-0.5"
              >
                <span
                  aria-hidden="true"
                  className="ss-hero-glint pointer-events-none absolute inset-y-0 left-0 w-16 bg-gradient-to-r from-transparent via-white/25 to-transparent opacity-0"
                />
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#ededd2] text-[#1e1e1c] transition-transform duration-300 group-hover:translate-x-0.5">
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
                <span>Sign up (New Registration)</span>
              </Link>
            </div>

            <div data-telemetry-grid className="mt-20 border-t border-dashed border-black/15 pt-8 text-left">
              <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#585c58]">
                LIVE SYSTEM INTEGRITY TELEMETRY
              </p>
              <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div data-telemetry-card>
                  <Spatial3DCard
                    maxTiltDeg={4}
                    className="ss-card-hover flex h-full flex-col gap-2 rounded-2xl border border-black/[0.08] bg-white/86 p-4 shadow-sm backdrop-blur-md"
                  >
                    <div className="flex items-center justify-between">
                      <ShieldCheck className="h-4 w-4 text-[#485735]" aria-hidden="true" />
                      <span className="h-2 w-2 rounded-full bg-[#6d8a3a]" />
                    </div>
                    <p className="text-sm font-semibold text-[#1e1e1c]">Double-Entry Database</p>
                    <p className="text-xs text-[#585c58]">
                      {initialHealth?.databaseEngine ?? "PostgreSQL"} · Integer paise active
                    </p>
                  </Spatial3DCard>
                </div>

                <div data-telemetry-card>
                  <Spatial3DCard
                    maxTiltDeg={4}
                    className="ss-card-hover flex h-full flex-col gap-2 rounded-2xl border border-black/[0.08] bg-white/86 p-4 shadow-sm backdrop-blur-md"
                  >
                    <div className="flex items-center justify-between">
                      <Sparkles className="h-4 w-4 text-[#485735]" aria-hidden="true" />
                      <span className="h-2 w-2 rounded-full bg-[#6d8a3a]" />
                    </div>
                    <p className="text-sm font-semibold text-[#1e1e1c]">Operating Boundary</p>
                    <p className="text-xs text-[#585c58]">
                      {initialHealth?.environment ?? "STAGING"} · {initialHealth?.custodyMode ?? "SIMULATED"} custody
                    </p>
                  </Spatial3DCard>
                </div>

                <div data-telemetry-card>
                  <Spatial3DCard
                    maxTiltDeg={4}
                    className="ss-card-hover flex h-full flex-col gap-2 rounded-2xl border border-black/[0.08] bg-white/86 p-4 shadow-sm backdrop-blur-md"
                  >
                    <div className="flex items-center justify-between">
                      <Lock className="h-4 w-4 text-[#485735]" aria-hidden="true" />
                      <span className="h-2 w-2 rounded-full bg-[#6d8a3a]" />
                    </div>
                    <p className="text-sm font-semibold text-[#1e1e1c]">Admin Seat Governance</p>
                    <p className="text-xs text-[#585c58]">
                      {initialHealth?.activeAdminSeats ?? 4} / {initialHealth?.maxAdminSeats ?? 7} seats occupied
                    </p>
                  </Spatial3DCard>
                </div>

                <div data-telemetry-card>
                  <Spatial3DCard
                    maxTiltDeg={4}
                    className="ss-card-hover flex h-full flex-col gap-2 rounded-2xl border border-black/[0.08] bg-white/86 p-4 shadow-sm backdrop-blur-md"
                  >
                    <div className="flex items-center justify-between">
                      <Check className="h-4 w-4 text-[#485735]" aria-hidden="true" />
                      <span className="h-2 w-2 rounded-full bg-[#6d8a3a]" />
                    </div>
                    <p className="text-sm font-semibold text-[#1e1e1c]">Audit Hash Chain</p>
                    <p className="text-xs text-[#585c58]">
                      {initialHealth?.auditChain.valid ? "SHA-256 Verified" : "Check Required"} ({initialHealth?.auditChain.checkedCount ?? 1} events)
                    </p>
                  </Spatial3DCard>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* ================================================================
          SCENE 8 — EDITORIAL CONTACT & MIRROR LAGOON HORIZON FOOTER (frame_073)
      ================================================================ */}
      <footer className="relative overflow-hidden border-t border-black/10 bg-[#f4f4f4] pt-16">
        <div className="mx-auto grid max-w-[1220px] grid-cols-1 gap-10 px-4 pb-16 sm:px-8 md:grid-cols-3">
          <div>
            <BrandLogo href="/" size="compact" className="mb-4" />
            <FloatingSentenceReveal
              as="h2"
              className="text-3xl font-normal tracking-tight text-[#1e1e1c]"
              clauses={[{ text: "Transparent by architecture." }]}
            />
            <p className="mt-3 text-xs leading-relaxed text-[#585c58]">
              Model A tracking &amp; sandbox disclosure: simulated events do not represent real bank custody or regulated deposit accounts.
            </p>
          </div>

          <div className="border-l border-black/10 pl-6">
            <h3 className="text-sm font-semibold text-[#1e1e1c]">Customer Settings &amp; Support</h3>
            <p className="mt-1 text-xs text-[#585c58]">
              Tokenized KYC, multilingual preferences (EN / BN / HI), notifications, and direct support.
            </p>
            <Link
              href="/app/settings"
              className="mt-6 inline-flex items-center gap-2 text-xs font-semibold text-[#1e1e1c] hover:text-[#485735]"
            >
              <span>Settings &amp; KYC</span>
              <span className="inline-flex h-5 w-5 items-center justify-center rounded bg-[#485735] text-white">
                <ArrowRight className="h-3 w-3" aria-hidden="true" />
              </span>
            </Link>
          </div>

          <div className="border-l border-black/10 pl-6">
            <h3 className="text-sm font-semibold text-[#1e1e1c]">Admin Governance</h3>
            <p className="mt-1 text-xs text-[#585c58]">
              Isolated administrative portal with 7-seat limit, MFA, KYC review, and dual approvals.
            </p>
            <Link
              href="/admin"
              className="mt-6 inline-flex items-center gap-2 text-xs font-semibold text-[#1e1e1c] hover:text-[#485735]"
            >
              <span>Open Admin Portal</span>
              <span className="inline-flex h-5 w-5 items-center justify-center rounded bg-[#485735] text-white">
                <ArrowRight className="h-3 w-3" aria-hidden="true" />
              </span>
            </Link>
          </div>
        </div>

        <ViewportCanvasMount className="h-[210px] w-full">
          <LagoonHorizonCanvas mode="footer" className="h-full w-full" />
        </ViewportCanvasMount>
      </footer>
    </div>
  );
}
