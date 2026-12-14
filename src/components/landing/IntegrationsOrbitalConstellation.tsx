"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Cpu, Database, Globe2, KeyRound, ShieldCheck, Wallet } from "lucide-react";
import { FloatingSentenceReveal } from "@/components/motion/FloatingSentenceReveal";
import { Spatial3DCard } from "@/components/motion/Spatial3DCard";
import { NatureCapsule3D } from "@/components/three/NatureCapsule3D";
import { ViewportCanvasMount } from "@/components/three/ViewportCanvasMount";

interface SatelliteAdapter {
  id: string;
  label: string;
  sub: string;
  yOffset: string;
  status: string;
  boundaryTitle: string;
  detail: string;
  href: string;
  cta: string;
  icon: React.ElementType;
}

const ADAPTER_NODES: SatelliteAdapter[] = [
  {
    id: "setu-aa",
    label: "Setu AA",
    sub: "Sandbox",
    yOffset: "lg:translate-y-7",
    status: "READ-ONLY TELEMETRY",
    boundaryTitle: "Account Aggregator FI Observation Adapter",
    detail:
      "Consumes consent-scoped bank inflow telemetry in Model A without holding custody or initiating any debits.",
    href: "/app/income",
    cta: "Inspect Income & AA",
    icon: Wallet,
  },
  {
    id: "gemini-ai",
    label: "Gemini AI",
    sub: "Read-Only",
    yOffset: "lg:translate-y-2",
    status: "ZERO WRITE PRIVILEGE",
    boundaryTitle: "Explainability Coach Sandbox Gateway",
    detail:
      "Explains 70% surplus rules, missed-day recovery options, and bill schedules using read-only snapshots—never touches ledger tables.",
    href: "/app/ai",
    cta: "Open Gemini Coach",
    icon: Cpu,
  },
  {
    id: "postgres",
    label: "PostgreSQL",
    sub: "Double-Entry",
    yOffset: "lg:-translate-y-2",
    status: "INV-04 ENFORCED",
    boundaryTitle: "Immutable Integer-Paise Journal Core",
    detail:
      "Database triggers verify Σ Debits = Σ Credits across 6 strictly separated buckets before any posting commits.",
    href: "/app/reports",
    cta: "Verify Ledger Reports",
    icon: Database,
  },
  {
    id: "token-kyc",
    label: "Token KYC",
    sub: "No Raw ID",
    yOffset: "lg:-translate-y-2",
    status: "DPDP 2023 COMPLIANT",
    boundaryTitle: "Tokenized Identity & Consent Boundary",
    detail:
      "Stores salted cryptographic references instead of raw national ID images, preserving instant user revocation.",
    href: "/app/privacy",
    cta: "Inspect Privacy Controls",
    icon: KeyRound,
  },
  {
    id: "multilingual",
    label: "Multilingual",
    sub: "EN / বাং / हि",
    yOffset: "lg:translate-y-2",
    status: "CUR-05 NATIVE UI",
    boundaryTitle: "English, Bengali & Hindi Determinism",
    detail:
      "Renders localized guidance without altering tabular rupee precision, formula math, or audit trail codes.",
    href: "/auth/login",
    cta: "Sign in to Workspace",
    icon: Globe2,
  },
  {
    id: "model-b",
    label: "Model B",
    sub: "Partner Port",
    yOffset: "lg:translate-y-7",
    status: "REGULATORY GATE",
    boundaryTitle: "Licensed Escrow Partner Boundary",
    detail:
      "Clean adapter interface separating Model A tracking & sandbox custody from partner-regulated payout rails.",
    href: "/admin",
    cta: "Review Admin Governance",
    icon: ShieldCheck,
  },
];

export function IntegrationsOrbitalConstellation() {
  const [selectedId, setSelectedId] = useState<string>("postgres");
  const active = ADAPTER_NODES.find((n) => n.id === selectedId) ?? ADAPTER_NODES[2];
  const ActiveIcon = active.icon;

  return (
    <section className="relative overflow-hidden bg-gradient-to-b from-white via-[#f3f6f1] to-[#d9ddd9] py-24 sm:py-32">
      {/* Ambient Orbital Ring Backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-1/2 h-[660px] w-[1120px] -translate-x-1/2 -translate-y-1/2 opacity-65"
      >
        <svg viewBox="0 0 1120 660" className="h-full w-full">
          <defs>
            <linearGradient id="ssOrbitStroke" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#8fa653" stopOpacity="0.06" />
              <stop offset="50%" stopColor="#485735" stopOpacity="0.34" />
              <stop offset="100%" stopColor="#8fa653" stopOpacity="0.06" />
            </linearGradient>
          </defs>
          <ellipse
            cx="560"
            cy="330"
            rx="470"
            ry="155"
            fill="none"
            stroke="url(#ssOrbitStroke)"
            strokeWidth="1.2"
            strokeDasharray="6 10"
            className="ss-orbit-pulse"
          />
          <ellipse
            cx="560"
            cy="330"
            rx="340"
            ry="112"
            fill="none"
            stroke="url(#ssOrbitStroke)"
            strokeWidth="1.2"
            strokeDasharray="4 8"
            className="ss-orbit-pulse"
            style={{ animationDirection: "reverse", animationDuration: "8s" }}
          />
          <circle cx="560" cy="330" r="240" fill="none" stroke="rgba(72,87,53,0.08)" strokeWidth="1" className="ss-orbit-rotate" strokeDasharray="3 18" />
        </svg>
      </div>

      <div className="relative z-10 mx-auto max-w-[1220px] px-4 text-center sm:px-8">
        <span className="inline-flex items-center gap-2 rounded-full border border-[#485735]/20 bg-white/85 px-3.5 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#485735] shadow-xs backdrop-blur-md">
          <span className="h-1.5 w-1.5 rounded-full bg-[#6d8a3a] animate-ping" />
          MODEL A → MODEL B PORT ARCHITECTURE
        </span>

        <FloatingSentenceReveal
          as="h2"
          className="mx-auto mt-4 max-w-2xl text-3xl font-normal tracking-[-0.025em] text-[#1e1e1c] sm:text-[44px]"
          clauses={[
            { text: "Seamlessly connected across", muted: true },
            { text: "sandbox & regulated adapters" },
          ]}
        />

        {/* Interactive Orbital Nodes + Central 3D NatureCapsule */}
        <div className="mt-14 flex flex-wrap items-center justify-center gap-4 sm:gap-5">
          {ADAPTER_NODES.slice(0, 3).map((item, idx) => (
            <OrbitSatelliteButton
              key={item.id}
              item={item}
              selected={item.id === active.id}
              delaySec={idx * 0.45}
              amp={idx % 2 === 0 ? "-5px" : "4px"}
              onSelect={() => setSelectedId(item.id)}
            />
          ))}

          <div className="relative mx-2 flex items-center justify-center">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -inset-3 rounded-full bg-radial from-[#9ab069]/35 via-transparent to-transparent blur-xl"
            />
            <ViewportCanvasMount className="relative inline-block">
              <NatureCapsule3D
                variant="moss"
                label="CORE — SURE SAVINGS"
                className="h-[68px] min-w-[228px] px-7 shadow-[0_24px_56px_-12px_rgba(25,36,16,0.45)]"
              />
            </ViewportCanvasMount>
          </div>

          {ADAPTER_NODES.slice(3).map((item, idx) => (
            <OrbitSatelliteButton
              key={item.id}
              item={item}
              selected={item.id === active.id}
              delaySec={1.1 + idx * 0.45}
              amp={idx % 2 === 0 ? "4px" : "-5px"}
              onSelect={() => setSelectedId(item.id)}
            />
          ))}
        </div>

        {/* Interactive Frosted 3D Boundary Card Inspecting Selected Satellite */}
        <Spatial3DCard
          maxTiltDeg={3}
          glowColor="rgba(169, 183, 127, 0.28)"
          className="mx-auto mt-12 max-w-3xl overflow-hidden rounded-[24px] border border-white/80 bg-white/78 p-5 text-left shadow-[0_24px_60px_-16px_rgba(24,33,18,0.18)] backdrop-blur-2xl sm:p-6"
        >
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div className="flex items-start gap-3.5">
              <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#25311d] text-[#dce8b8] shadow-sm">
                <ActiveIcon className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-[#eef4e3] px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#394b24]">
                    {active.status}
                  </span>
                  <span className="text-xs text-[#686c68]">{active.label}</span>
                </div>
                <h3 className="mt-1 text-base font-semibold text-[#1e1e1c]">
                  {active.boundaryTitle}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-[#525652]">{active.detail}</p>
              </div>
            </div>

            <Link
              href={active.href}
              className="inline-flex shrink-0 items-center gap-2 rounded-full bg-[#1e2618] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#354626]"
            >
              <span>{active.cta}</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </Spatial3DCard>

        <div className="mt-10 flex flex-wrap items-center justify-center gap-3 text-xs text-[#4f544f]">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/75 px-3 py-1 font-medium text-[#1e1e1c] shadow-xs">
            <CheckCircle2 className="h-3.5 w-3.5 text-[#485735]" aria-hidden="true" />
            27 Functional Modules
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/75 px-3 py-1 font-medium text-[#1e1e1c] shadow-xs">
            <CheckCircle2 className="h-3.5 w-3.5 text-[#485735]" aria-hidden="true" />
            5 Preserved Prototypes
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/75 px-3 py-1 font-medium text-[#1e1e1c] shadow-xs">
            <CheckCircle2 className="h-3.5 w-3.5 text-[#485735]" aria-hidden="true" />
            12 Phased Capabilities
          </span>
        </div>
      </div>
    </section>
  );
}

function OrbitSatelliteButton({
  item,
  selected,
  delaySec,
  amp,
  onSelect,
}: {
  item: SatelliteAdapter;
  selected: boolean;
  delaySec: number;
  amp: string;
  onSelect: () => void;
}) {
  const Icon = item.icon;
  return (
    <div className={item.yOffset}>
      <button
        type="button"
        onClick={onSelect}
        onMouseEnter={onSelect}
        className="group relative h-24 w-24 rounded-full focus-visible:outline-none"
      >
        <span
          className={`ss-hero-word-float pointer-events-none flex h-24 w-24 flex-col items-center justify-center rounded-full border p-2 text-center transition-colors duration-300 ${
            selected
              ? "scale-105 border-[#485735] bg-[#1e2618] text-white shadow-[0_18px_38px_-10px_rgba(32,48,20,0.45)]"
              : "border-black/10 bg-white/92 text-[#1e1e1c] shadow-md backdrop-blur-md group-hover:border-[#485735]/45 group-hover:bg-white"
          }`}
          style={
            {
              animationDelay: `${delaySec}s`,
              "--ss-float-amp": amp,
              "--ss-float-dur": "5.2s",
              "--ss-float-rot": "0deg",
            } as React.CSSProperties
          }
        >
          <Icon
            className={`mb-1 h-4 w-4 ${selected ? "text-[#b6ce6c]" : "text-[#485735]"}`}
            aria-hidden="true"
          />
          <span className="text-[11px] font-semibold leading-tight">{item.label}</span>
          <span className={`mt-0.5 text-[9px] ${selected ? "text-[#dce8b8]" : "text-[#686c68]"}`}>
            {item.sub}
          </span>
        </span>
      </button>
    </div>
  );
}
