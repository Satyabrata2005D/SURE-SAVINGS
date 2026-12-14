"use client";

import React, { useEffect, useRef } from "react";
import {
  Clock,
  HeartPulse,
  Layers,
  Lock,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { formatInrPaise } from "@/domain/money/money";
import { useLocale } from "@/components/providers/LocaleProvider";
import { RiveStatePulseBadge, type StatePulseMode } from "@/components/motion/RiveStatePulseBadge";
import { Spatial3DCard } from "@/components/motion/Spatial3DCard";

export interface SixBalanceData {
  plannedAllocationPaise: string;
  selfReportedSavingsPaise: string;
  pendingDepositPaise: string;
  verifiedDepositedBalancePaise: string;
  availableEmergencyBalancePaise: string;
  lockedCommitmentBalancePaise: string;
}

/**
 * Section 3.2 / 7.5: Mandatory Six-Balance Taxonomy.
 * High-contrast solid white cards with architectural border rims, subtle specular sweep on hover,
 * and strict provenance separation (INV-05: self-reported never mixes into verified custody).
 */
export function SixBalanceTaxonomyGrid({
  balances,
  environment = "STAGING",
  columns = 3,
}: {
  balances: SixBalanceData;
  environment?: string;
  columns?: 2 | 3;
}) {
  const { t } = useLocale();
  const verifiedBadge =
    environment === "PRODUCTION" ? t.common.verifiedTag : `${t.common.simulatedTag} · ${t.common.verifiedTag}`;

  const items: Array<{
    key: string;
    label: string;
    desc: string;
    paise: string;
    mode: StatePulseMode;
    tag: string;
    accentColor: string;
    iconBg: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      key: "planned",
      label: t.balances.plannedAllocation,
      desc: t.balances.plannedAllocationDesc,
      paise: balances.plannedAllocationPaise,
      mode: "ACTIVE",
      tag: "PLANNING ONLY",
      accentColor: "#a9b77f",
      iconBg: "bg-[#f3f6ec] text-[#485735]",
      icon: Layers,
    },
    {
      key: "self",
      label: t.balances.selfReportedSavings,
      desc: t.balances.selfReportedSavingsDesc,
      paise: balances.selfReportedSavingsPaise,
      mode: "SELF_REPORTED",
      tag: t.common.selfReportedTag,
      accentColor: "#8c9cb7",
      iconBg: "bg-[#eff3f9] text-[#354c6b]",
      icon: Sparkles,
    },
    {
      key: "pending",
      label: t.balances.pendingDeposit,
      desc: t.balances.pendingDepositDesc,
      paise: balances.pendingDepositPaise,
      mode: "SIMULATED",
      tag: "AWAITING FINALITY",
      accentColor: "#c5ac87",
      iconBg: "bg-[#fbf6ee] text-[#6d5434]",
      icon: Clock,
    },
    {
      key: "verified",
      label: t.balances.verifiedDeposit,
      desc: t.balances.verifiedDepositDesc,
      paise: balances.verifiedDepositedBalancePaise,
      mode: environment === "PRODUCTION" ? "VERIFIED" : "SIMULATED",
      tag: verifiedBadge,
      accentColor: "#485735",
      iconBg: "bg-[#edf6ef] text-[#292f21]",
      icon: ShieldCheck,
    },
    {
      key: "emergency",
      label: t.balances.availableEmergency,
      desc: t.balances.availableEmergencyDesc,
      paise: balances.availableEmergencyBalancePaise,
      mode: "ACTIVE",
      tag: "INSTANT RESERVE",
      accentColor: "#75864d",
      iconBg: "bg-[#f4fdf6] text-[#2f5d24]",
      icon: HeartPulse,
    },
    {
      key: "locked",
      label: t.balances.lockedCommitment,
      desc: t.balances.lockedCommitmentDesc,
      paise: balances.lockedCommitmentBalancePaise,
      mode: "PROTECTED",
      tag: "PROTECTED LOCK",
      accentColor: "#292f21",
      iconBg: "bg-[#ededd2] text-[#292f21]",
      icon: Lock,
    },
  ];

  return (
    <div className={`grid grid-cols-1 gap-4 sm:grid-cols-2 ${columns === 2 ? "lg:grid-cols-2" : "lg:grid-cols-3"}`}>
      {items.map((item) => {
        const Icon = item.icon;
        return (
          <Spatial3DCard
            key={item.key}
            maxTiltDeg={3.5}
            glowColor="rgba(169, 183, 127, 0.2)"
            className="rounded-[22px]"
          >
            <article className="ss-card-hover group relative flex h-full flex-col justify-between overflow-hidden rounded-[22px] border border-black/[0.08] bg-white/95 p-5 shadow-[0_14px_34px_-12px_rgba(24,30,18,0.09)] backdrop-blur-xl transition duration-300">
            {/* Subtle specular light sweep matching Reference Scene 2/3 */}
            <div
              aria-hidden="true"
              className="ss-specular-sheen absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/55 to-transparent opacity-0"
            />
            {/* Top accent hairline bar */}
            <div
              aria-hidden="true"
              className="absolute inset-x-0 top-0 h-[3px]"
              style={{ background: item.accentColor }}
            />

            <div className="relative z-10 flex flex-wrap items-start justify-between gap-2 pt-1">
              <div className="flex min-w-0 items-center gap-2.5">
                <span
                  className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${item.iconBg}`}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
                <h3 className="text-sm font-semibold text-[#1e1e1c] leading-snug">{item.label}</h3>
              </div>
              <RiveStatePulseBadge mode={item.mode} label={item.tag} />
            </div>

            <p className="relative z-10 mt-4 font-mono text-2xl font-semibold tracking-tight text-[#1e1e1c] tabular-nums">
              {formatInrPaise(item.paise, true)}
            </p>
            <p className="relative z-10 mt-2 text-xs leading-relaxed text-[#585c58]">{item.desc}</p>
            </article>
          </Spatial3DCard>
        );
      })}
    </div>
  );
}

/**
 * Accessible Native <dialog> Modal (Modern Web Guidance compliant:
 * uses showModal(), overscroll-behavior: contain, returnValue reset).
 */
export function ConfirmModalDialog({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = React.useId();

  useEffect(() => {
    const dlg = ref.current;
    if (!dlg) return;
    if (open && !dlg.open) {
      dlg.showModal();
    } else if (!open && dlg.open) {
      dlg.close();
    }
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={() => {
        if (ref.current) ref.current.returnValue = "";
        onClose();
      }}
      className="w-[min(92vw,540px)] rounded-[28px] border border-white/60 bg-white/95 p-6 text-[#1e1e1c] shadow-[0_32px_80px_-16px_rgba(18,22,16,0.32)] backdrop-blur-xl"
    >
      <div className="flex items-center justify-between gap-4 border-b border-black/10 pb-3">
        <h2 id={titleId} className="text-lg font-semibold tracking-tight">
          {title}
        </h2>
        <button
          type="button"
          onClick={() => ref.current?.close()}
          className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-full border border-black/10 text-xs font-medium hover:bg-[#f7f7f5]"
          aria-label="Close dialog"
        >
          ✕
        </button>
      </div>
      <div className="mt-4">{children}</div>
    </dialog>
  );
}
