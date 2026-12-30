"use client";

import React, { useCallback, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronUp, Lock, Sparkles } from "lucide-react";
import { RiveStatePulseBadge } from "@/components/motion/RiveStatePulseBadge";
import { formatInrPaise } from "@/domain/money/money";

const PortalHeroHabitat3D = dynamic(
  () => import("@/components/three/PortalHeroHabitat3D").then((m) => m.PortalHeroHabitat3D),
  { ssr: false },
);

interface NumericalClaim {
  value: string;
  sourceReference: string;
  provenance: string;
}

interface AiInteractionRow {
  id: string;
  provider_name: string;
  model_identifier: string;
  provenance_summary: NumericalClaim[] | null;
  output_validation_status: string;
  created_at: string;
}

interface SuggestionComparison {
  hasEarlierSnapshot: boolean;
  previousDailyPaise: string | null;
  currentDailyPaise: string;
  dailyDifferencePaise: string | null;
  horizonDays: number;
  headline: string;
  drivers: Array<{
    key: string;
    label: string;
    detail: string;
    deltaDailyImpactPaise: string;
  }>;
  practicalOption: string;
  tradeOff: string;
  missingDataQuestion: string | null;
  mathSteps: string[];
}

const SAMPLE_PROMPTS = [
  "How am I doing?",
  "What if I earn less this week?",
  "Why did my savings change?",
];

export default function ReadOnlyAiExplainerPage() {
  const [question, setQuestion] = useState(SAMPLE_PROMPTS[2]);
  const [comparison, setComparison] = useState<SuggestionComparison | null>(null);
  const [showMath, setShowMath] = useState(false);
  const [latestAnswer, setLatestAnswer] = useState<{
    explanation: string;
    numericalClaims: NumericalClaim[];
    unsupportedClaimsDetected: boolean;
    requiresUserReview: boolean;
    mode: string;
  } | null>(null);
  const [history, setHistory] = useState<AiInteractionRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadHistory = useCallback(async () => {
    const res = await fetch("/api/v1/ai/explanations", { cache: "no-store" });
    const json = await res.json();
    if (json.success) {
      setHistory(json.data.interactions);
      setComparison(json.data.suggestionComparison ?? null);
    }
  }, []);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  async function askQuestion(e?: React.FormEvent, overrideQ?: string) {
    if (e) e.preventDefault();
    const q = (overrideQ ?? question).trim();
    if (!q) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/v1/ai/explanations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: q }),
      });
      const json = await res.json();
      if (!json.success) {
        setErrorMsg(json.error?.message || "Unable to generate read-only explanation.");
      } else {
        setLatestAnswer(json.data);
        if (json.data.suggestionComparison) setComparison(json.data.suggestionComparison);
        await loadHistory();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <section className="ss-glass-light ss-card-hover relative overflow-hidden rounded-[28px] p-6 sm:p-7 lg:col-span-8">
          <div
            aria-hidden="true"
            className="ss-specular-sheen absolute inset-0 bg-gradient-to-r from-transparent via-white/30 to-transparent opacity-0"
          />
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="text-[11px] uppercase tracking-[0.2em] text-[#585c58]">
                M-25 &amp; Security Boundary · Zero Ledger Write Access
              </div>
              <h1 className="mt-1.5 text-3xl font-light tracking-[-0.03em] text-[#1e1e1c]">
                Read-Only Financial Explanation Coach
              </h1>
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#2e322e]">
                Backed by our strict read-only Gemini explanation gateway. Every figure displayed is
                post-verified against PostgreSQL integer-paise facts. It can never alter balances,
                approve withdrawals, or issue regulated investment advice.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <RiveStatePulseBadge mode="PROTECTED" label="Read-Only Sandbox" />
            </div>
          </div>
        </section>

        <div className="lg:col-span-4">
          <PortalHeroHabitat3D
            progressRatio={0.92}
            accentMode="obsidian"
            label="Read-Only AI Core"
            sublabel="PostgreSQL Fact Guard"
            className="h-full"
          />
        </div>
      </div>

      {/* #1 Soft-Lavender Comparison Card: Yesterday vs Today + Show the maths */}
      {comparison && (
        <section className="rounded-[26px] border border-violet-300/60 bg-gradient-to-br from-[#f5f3ff] via-white to-[#ede9fe] p-5 shadow-sm space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-violet-800">
                Why did my savings suggestion change today? · {comparison.horizonDays}-day horizon
              </p>
              <div className="mt-2 flex flex-wrap items-baseline gap-4 font-mono">
                <div>
                  <span className="block font-sans text-[10.5px] text-violet-900">Earlier</span>
                  <strong className="text-xl text-[#1e1e1c]">
                    {comparison.previousDailyPaise !== null ? `${formatInrPaise(comparison.previousDailyPaise)}/d` : "Unknown"}
                  </strong>
                </div>
                <span className="text-violet-700 font-bold">→</span>
                <div>
                  <span className="block font-sans text-[10.5px] text-violet-900">Today</span>
                  <strong className="text-xl text-violet-950">{formatInrPaise(comparison.currentDailyPaise)}/d</strong>
                </div>
                {comparison.dailyDifferencePaise !== null && (
                  <span className="rounded-full bg-white border border-violet-300 px-3 py-0.5 text-xs font-semibold text-violet-950">
                    {BigInt(comparison.dailyDifferencePaise) >= 0n ? "+" : ""}
                    {formatInrPaise(comparison.dailyDifferencePaise)}/day
                  </span>
                )}
              </div>
              <p className="mt-2 text-xs text-[#2e322e]">{comparison.headline}</p>
            </div>
            <button
              type="button"
              onClick={() => setShowMath((v) => !v)}
              className="inline-flex min-h-[40px] items-center gap-1 rounded-full border border-violet-400/60 bg-white px-4 text-xs font-semibold text-violet-950"
            >
              {showMath ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              Show the maths
            </button>
          </div>

          {showMath && (
            <div className="rounded-2xl border border-violet-200 bg-white p-4 text-xs space-y-2">
              {comparison.mathSteps.map((step, i) => (
                <p key={i} className="font-mono text-[11px] text-[#1e1e1c]">{step}</p>
              ))}
              {comparison.drivers.length > 0 && (
                <ul className="list-disc pl-5 space-y-1 text-[#2e322e] pt-1">
                  {comparison.drivers.map((d) => (
                    <li key={d.key}>
                      <strong>{d.label}:</strong> {d.detail}
                    </li>
                  ))}
                </ul>
              )}
              <p className="pt-1 text-violet-950">
                <strong>Practical option:</strong> {comparison.practicalOption} <strong>Trade-off:</strong> {comparison.tradeOff}
              </p>
              {comparison.missingDataQuestion && (
                <p className="font-semibold text-amber-900">Question: {comparison.missingDataQuestion}</p>
              )}
            </div>
          )}
        </section>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="lg:col-span-7 rounded-[24px] bg-white border border-[rgba(30,30,28,0.09)] p-6 shadow-[var(--ss-shadow-card)] space-y-5">
          <form onSubmit={(e) => void askQuestion(e)} className="space-y-4">
            <label htmlFor="ai-question" className="block text-xs font-medium text-[#1e1e1c]">
              Ask about your savings plan, daily targets, emergency floor, or ledger status
            </label>
            <textarea
              id="ai-question"
              rows={3}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              className="w-full rounded-2xl border border-[rgba(30,30,28,0.18)] p-3.5 text-sm text-[#1e1e1c]"
            />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-1.5">
                {SAMPLE_PROMPTS.map((sample) => (
                  <button
                    key={sample}
                    type="button"
                    onClick={() => {
                      setQuestion(sample);
                    }}
                    className="min-h-[38px] rounded-full px-3.5 py-1 text-xs border border-violet-300 bg-violet-50 text-violet-950 hover:bg-violet-100 transition-colors"
                  >
                    {sample}
                  </button>
                ))}
              </div>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#292f21] px-5 py-2 text-xs font-medium text-white hover:bg-[#485735] disabled:opacity-60"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {busy ? "Verifying Facts..." : "Explain Safely"}
              </button>
            </div>
          </form>

          {errorMsg && (
            <div role="alert" className="rounded-2xl border border-[#b43c3c]/30 bg-[#fff2f2] p-4 text-sm text-[#8b2828]">
              {errorMsg}
            </div>
          )}

          {latestAnswer && (
            <div className="rounded-2xl border border-[#485735]/25 bg-[#f4fdf6] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#292f21]">
                  <CheckCircle2 className="h-4 w-4 text-[#485735]" />
                  Grounded Explanation ({latestAnswer.mode})
                </span>
                {latestAnswer.unsupportedClaimsDetected && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#fff5e4] px-2.5 py-0.5 text-[11px] text-[#6a4d22]">
                    <AlertTriangle className="h-3 w-3" />
                    Unverified number flagged for review
                  </span>
                )}
              </div>

              <p className="text-sm leading-relaxed text-[#1e1e1c] whitespace-pre-line">
                {latestAnswer.explanation}
              </p>

              {latestAnswer.numericalClaims.length > 0 && (
                <div>
                  <div className="text-[11px] uppercase tracking-[0.14em] text-[#686c68] mb-2">
                    Verified Numerical Citations (PostgreSQL Source)
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {latestAnswer.numericalClaims.map((claim, i) => (
                      <span
                        key={`${claim.sourceReference}-${i}`}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-white border border-[rgba(30,30,28,0.12)] px-3 py-1.5 text-xs"
                      >
                        <Lock className="h-3 w-3 text-[#485735]" />
                        <strong className="tabular-nums text-[#1e1e1c]">{claim.value}</strong>
                        <span className="text-[#686c68]">← {claim.sourceReference}</span>
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {latestAnswer.requiresUserReview && (
                <p className="text-[11px] text-[#686c68] border-t border-[rgba(30,30,28,0.08)] pt-2">
                  Mandatory Review Notice: AI explanations do not execute transactions or verify deposits.
                </p>
              )}
            </div>
          )}
        </section>

        <section className="lg:col-span-5 rounded-[24px] bg-white border border-[rgba(30,30,28,0.09)] p-6 shadow-[var(--ss-shadow-card)]">
          <h2 className="text-lg font-normal text-[#1e1e1c] mb-4">Recent Explanation Audit History</h2>
          <div className="space-y-3 max-h-[500px] overflow-y-auto pr-1">
            {history.length === 0 ? (
              <p className="text-sm text-[#585c58]">Ask a question on the left to record a provenance-checked explanation.</p>
            ) : (
              history.map((item) => (
                <div
                  key={item.id}
                  className="rounded-2xl border border-[rgba(30,30,28,0.08)] bg-[#f7f7f5] p-3.5 text-xs space-y-1.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-[#1e1e1c]">
                      {item.provider_name} · <span className="font-mono font-normal text-[#585c58]">{item.model_identifier}</span>
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                        item.output_validation_status === "REJECTED"
                          ? "bg-[#fdecec] text-[#8b2828]"
                          : "bg-[#e9f5eb] text-[#292f21]"
                      }`}
                    >
                      {item.output_validation_status}
                    </span>
                  </div>
                  {Array.isArray(item.provenance_summary) && item.provenance_summary.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 text-[10px] text-[#585c58]">
                      {item.provenance_summary.slice(0, 4).map((claim, idx) => (
                        <span key={idx} className="rounded bg-white px-2 py-0.5 border border-black/10 tabular-nums">
                          {claim.value}
                        </span>
                      ))}
                    </div>
                  )}
                  <div className="text-[11px] text-[#686c68]">
                    {new Date(item.created_at).toLocaleString("en-IN")}
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
