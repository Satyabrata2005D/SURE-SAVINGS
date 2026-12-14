"use client";

import React, { useEffect, useState } from "react";
import { Sparkles } from "lucide-react";

const NARRATIVE_SENTENCES = [
  "Protected cash floor safeguards groceries and rent before any savings rule runs.",
  "Every self-reported rupee stays visually separated from verified escrow ledger deposits.",
  "70% surplus pacing recalculates dynamically as irregular earnings arrive.",
  "Protected commitments require cooling-off time, OTP, and dual administrative sign-off.",
  "Receivables carry forward transparently without altering real cash balances.",
  "Setu Account Aggregator read-only telemetry observes cash flow without custody transfer.",
];

const STREAM_CHIPS = [
  { tag: "INV-01", text: "Protected cash floor guards household essentials first" },
  { tag: "INV-04", text: "Balanced integer-paise PostgreSQL double-entry journals" },
  { tag: "CUR-01", text: "70% surplus daily target recalculates after missed saves" },
  { tag: "ADV-05", text: "Protected commitments require 24h cool-off and dual admin approval" },
  { tag: "ADV-12", text: "Receivables carry forward safely with guardian-routed reminders" },
  { tag: "CUR-05", text: "Available seamlessly in English, বাংলা, and हिन्दी" },
];

export function FloatingSentenceCallout({
  sentence,
  eyebrow,
  align = "left",
  theme = "light",
  className = "",
  delaySec = 0,
}: {
  sentence: string;
  eyebrow: string;
  align?: "left" | "right";
  theme?: "light" | "dark";
  className?: string;
  delaySec?: number;
}) {
  const isDark = theme === "dark";
  return (
    <div
      className={`ss-float-card pointer-events-auto rounded-2xl px-4 py-3 text-left transition-transform duration-300 hover:-translate-y-1 ${isDark
        ? "border border-white/20 bg-[#141a0f]/78 text-white shadow-[0_24px_56px_-12px_rgba(0,0,0,0.65)] backdrop-blur-2xl"
        : "ss-glass-prism text-[#1e1e1c]"
        } ${className}`}
      style={{ animationDelay: `${delaySec}s` }}
    >
      <div className={`flex items-center gap-2 ${align === "right" ? "justify-between" : ""}`}>
        <span
          className={`inline-flex h-2 w-2 rounded-full ${isDark
            ? "bg-[#b6ce6c] shadow-[0_0_10px_rgba(182,206,108,0.95)]"
            : "bg-[#65793a] shadow-[0_0_8px_rgba(101,121,58,0.85)]"
            }`}
        />
        <span
          className={`text-[10px] font-semibold uppercase tracking-[0.14em] ${isDark ? "text-[#d9e5b4]" : "text-[#485735]"
            }`}
        >
          {eyebrow}
        </span>
      </div>
      <p
        className={`mt-1.5 text-xs font-medium leading-snug ${isDark ? "text-white/95" : "text-[#1e1e1c]"
          }`}
      >
        {sentence}
      </p>
    </div>
  );
}

/**
 * Dual-Track Floating Sentence Experience:
 * 1) Active editorial narrative switcher cycling calmly with 3D blur-to-focus reveal
 * 2) Continuous GPU-composited floating sentence glass ribbon below (pauses on hover)
 */
export function FloatingNarrativeRibbon() {
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (mq?.matches) return;
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % NARRATIVE_SENTENCES.length);
    }, 3600);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <div className="overflow-hidden border-y border-black/[0.07] bg-gradient-to-b from-[#f6f8f4] via-[#fcfdfd] to-[#f4f7f2] py-5">
      <div className="mx-auto flex max-w-[1220px] flex-col gap-3 px-4 sm:flex-row sm:items-center sm:justify-between sm:px-8">
        <div className="flex shrink-0 items-center gap-2.5">
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#292f21] text-[#ededd2] shadow-sm">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
          <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#485735]">
            Live Architecture Narrative
          </span>
        </div>

        <div className="relative min-h-[34px] flex-1 overflow-hidden sm:px-4">
          {NARRATIVE_SENTENCES.map((sentence, idx) => {
            const isActive = idx === activeIndex;
            return (
              <p
                key={sentence}
                aria-hidden={!isActive}
                className={`text-xs font-medium tracking-[-0.01em] text-[#1e1e1c] transition-all duration-300 ease-out sm:text-sm ${isActive
                  ? "relative translate-y-0 scale-100 opacity-100"
                  : "pointer-events-none absolute inset-x-0 top-0 translate-y-2 opacity-0 sm:px-4"
                  }`}
              >
                {sentence}
              </p>
            );
          })}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {NARRATIVE_SENTENCES.map((_, idx) => (
            <button
              key={idx}
              type="button"
              aria-label={`Show sentence ${idx + 1}`}
              onClick={() => setActiveIndex(idx)}
              className={`h-1.5 rounded-full transition-all duration-300 ${idx === activeIndex ? "w-6 bg-[#485735]" : "w-1.5 bg-[#cfd3cf] hover:bg-[#8fa278]"
                }`}
            />
          ))}
        </div>
      </div>

      {/* Continuous Floating Sentence Capsule Stream */}
      <div className="relative mt-4 overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 z-10 w-16 bg-gradient-to-r from-[#f8faf7] to-transparent"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 z-10 w-16 bg-gradient-to-l from-[#f6f8f4] to-transparent"
        />
        <div className="ss-marquee-track flex w-max gap-3 px-4 py-1">
          {[...STREAM_CHIPS, ...STREAM_CHIPS].map((chip, idx) => (
            <div
              key={`${chip.tag}-${idx}`}
              className="inline-flex shrink-0 items-center gap-2.5 rounded-full border border-black/[0.08] bg-white/90 px-4 py-1.5 text-xs text-[#1e1e1c] shadow-[0_6px_20px_-6px_rgba(32,42,24,0.12)] backdrop-blur-md"
            >
              <span className="inline-flex h-3 w-1 rounded-full bg-[#485735] animate-pulse" />
              <span className="rounded-full bg-[#ededd2] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#292f21]">
                {chip.tag}
              </span>
              <span className="font-medium whitespace-nowrap">{chip.text}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
