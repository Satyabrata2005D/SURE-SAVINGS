"use client";

import React, { useCallback, useEffect, useState } from "react";
import { AlertTriangle, ShieldCheck } from "lucide-react";
import { formatInrPaise, parseDecimalRupeesToPaise } from "@/domain/money/money";
import { AssumptionsFooter, ErrorBanner } from "@/components/common/StateViews";

interface ShieldPayload {
  config: {
    coverageMonthsTenths: number;
    alertThresholdDays: number;
    alertActive: boolean;
    budgetRows: {
      housingPaise: string;
      groceriesPaise: string;
      utilitiesPaise: string;
      transportPaise: string;
      medicinesPaise: string;
      otherPaise: string;
    };
  };
  shield: {
    status: "MISSING_ESSENTIALS" | "READY";
    monthlyEssentialsPaise: string;
    dailyEssentialsPaise: string;
    coverageMonthsTenths: number;
    targetReservePaise: string;
    accessibleReservePaise: string;
    lockedReserveDisclosedPaise: string;
    gapPaise: string;
    wholeDaysCovered: number;
    progressPercent: number;
    alertThresholdDays: number;
    alertActive: boolean;
    assumptions: string[];
  };
}

const ROWS: Array<{ key: keyof ShieldPayload["config"]["budgetRows"]; label: string }> = [
  { key: "housingPaise", label: "Housing / Rent" },
  { key: "groceriesPaise", label: "Groceries & Food" },
  { key: "utilitiesPaise", label: "Utilities (Electricity, Water, Gas)" },
  { key: "transportPaise", label: "Transport / Fuel" },
  { key: "medicinesPaise", label: "Medicines & Health" },
  { key: "otherPaise", label: "Other Essentials" },
];

export function EmergencyShieldPanel({ refreshKey = 0 }: { refreshKey?: number }) {
  const [data, setData] = useState<ShieldPayload | null>(null);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [months, setMonths] = useState("2");
  const [thresholdDays, setThresholdDays] = useState("15");
  const [draft, setDraft] = useState<Record<string, string>>({
    housingPaise: "0",
    groceriesPaise: "0",
    utilitiesPaise: "0",
    transportPaise: "0",
    medicinesPaise: "0",
    otherPaise: "0",
  });

  const load = useCallback(async () => {
    setError(null);
    const res = await fetch("/api/v1/emergency/shield", { cache: "no-store" });
    const json = await res.json();
    if (!json.success) {
      setError(json.error?.message || "Could not load Emergency Shield.");
      return;
    }
    setData(json.data);
    setMonths(String(json.data.config.coverageMonthsTenths / 10));
    setThresholdDays(String(json.data.config.alertThresholdDays));
    const nextDraft: Record<string, string> = {};
    for (const r of ROWS) {
      nextDraft[r.key] = String(Number(BigInt(json.data.config.budgetRows[r.key] || "0") / 100n));
    }
    setDraft(nextDraft);
  }, []);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  async function saveEssentials(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    try {
      const budgetRows: Record<string, string> = {};
      for (const r of ROWS) {
        budgetRows[r.key] = parseDecimalRupeesToPaise(draft[r.key] || "0").toString();
      }
      const res = await fetch("/api/v1/emergency/shield", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          coverageMonthsTenths: Math.max(5, Math.min(120, Math.round((Number(months) || 2) * 10))),
          alertThresholdDays: Math.max(1, Math.min(365, Number(thresholdDays) || 15)),
          sourceMode: "MANUAL_BUDGET",
          selectedMonths: [],
          budgetRows,
        }),
      });
      const json = await res.json();
      if (!json.success) setError(json.error?.message || "Could not save essentials.");
      else {
        setData(json.data);
        setEditing(false);
        setFeedback("Monthly essentials updated and Emergency Shield recalculated.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid amount entered.");
    }
  }

  if (!data) return null;
  const s = data.shield;
  const radius = 56;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (circumference * Math.min(100, s.progressPercent)) / 100;

  return (
    <section className="rounded-[26px] border border-emerald-700/20 bg-white p-6 shadow-sm space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-emerald-800">
            Smart Emergency Shield · 30-Day Disclosed Estimate
          </p>
          <h2 className="text-lg font-semibold text-[#1e1e1c]">How many days of essentials can my reserve cover?</h2>
        </div>
        <button
          type="button"
          onClick={() => setEditing((v) => !v)}
          className="min-h-[44px] rounded-full border border-emerald-700/30 bg-emerald-50 px-4 text-xs font-semibold text-emerald-950"
        >
          {editing ? "Close editor" : "Review essentials"}
        </button>
      </div>

      {error && <ErrorBanner message={error} />}
      {feedback && <p role="status" className="rounded-xl bg-emerald-50 px-3 py-2 text-xs text-emerald-900">{feedback}</p>}

      {s.status === "MISSING_ESSENTIALS" ? (
        <div className="rounded-2xl border border-dashed border-amber-400 bg-amber-50 p-5 text-xs space-y-3">
          <p className="font-semibold text-amber-950">
            Essential monthly expenses are missing or ₹0 — enter your monthly budget before viewing a coverage estimate.
          </p>
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="min-h-[44px] rounded-full bg-[#292f21] px-5 font-semibold text-white"
          >
            Enter monthly budget
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 items-center gap-6 md:grid-cols-[160px_1fr]">
          {/* Accessible Green Progress Ring */}
          <div className="relative mx-auto flex h-36 w-36 items-center justify-center" role="img" aria-label={`${s.wholeDaysCovered} days covered (${s.progressPercent}% of target)`}>
            <svg className="h-36 w-36 -rotate-90" viewBox="0 0 140 140">
              <circle cx="70" cy="70" r={radius} stroke="#e5e7eb" strokeWidth="12" fill="none" />
              <circle
                cx="70"
                cy="70"
                r={radius}
                stroke={s.alertActive ? "#d97706" : "#15803d"}
                strokeWidth="12"
                strokeLinecap="round"
                fill="none"
                strokeDasharray={circumference}
                strokeDashoffset={offset}
              />
            </svg>
            <div className="absolute text-center">
              <div className="font-mono text-2xl font-bold text-[#1e1e1c]">{s.wholeDaysCovered}</div>
              <div className="text-[10.5px] font-medium text-[#585c58]">days covered</div>
            </div>
          </div>

          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-xl bg-emerald-50 p-3">
                <p className="text-emerald-900">Accessible reserve</p>
                <p className="mt-0.5 font-mono text-lg font-semibold text-emerald-950">{formatInrPaise(s.accessibleReservePaise)}</p>
              </div>
              <div className="rounded-xl bg-[#f7f8f5] p-3">
                <p className="text-[#585c58]">Target ({s.coverageMonthsTenths / 10} mo)</p>
                <p className="mt-0.5 font-mono text-lg font-semibold">{formatInrPaise(s.targetReservePaise)}</p>
              </div>
              <div className="rounded-xl bg-amber-50 p-3">
                <p className="text-amber-900">Gap to target</p>
                <p className="mt-0.5 font-mono text-lg font-semibold text-amber-950">{formatInrPaise(s.gapPaise)}</p>
              </div>
            </div>
            <p className="text-[#585c58]">
              Monthly essentials: <strong className="font-mono">{formatInrPaise(s.monthlyEssentialsPaise)}</strong> ({formatInrPaise(s.dailyEssentialsPaise)}/day on a 30-day month)
              {BigInt(s.lockedReserveDisclosedPaise) > 0n && (
                <span> · Locked deposits excluded: <strong className="font-mono">{formatInrPaise(s.lockedReserveDisclosedPaise)}</strong></span>
              )}
            </p>
            {s.alertActive ? (
              <p className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 font-semibold text-amber-950">
                <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                Low coverage alert: below your {s.alertThresholdDays}-day threshold
              </p>
            ) : (
              <p className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 font-semibold text-emerald-950">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                Coverage meets your {s.alertThresholdDays}-day threshold
              </p>
            )}
          </div>
        </div>
      )}

      {editing && (
        <form onSubmit={saveEssentials} className="grid grid-cols-1 gap-3 rounded-2xl border border-black/10 bg-[#f9faf7] p-4 text-xs sm:grid-cols-2 lg:grid-cols-3">
          {ROWS.map((r) => (
            <label key={r.key}>
              <span className="font-medium text-[#1e1e1c]">{r.label} (₹/mo)</span>
              <input
                type="number"
                min="0"
                step="1"
                value={draft[r.key] ?? "0"}
                onChange={(e) => setDraft((prev) => ({ ...prev, [r.key]: e.target.value }))}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-black/15 bg-white px-3 font-mono"
              />
            </label>
          ))}
          <label>
            <span className="font-medium text-[#1e1e1c]">Coverage target (months)</span>
            <input type="number" step="0.5" min="0.5" max="12" value={months} onChange={(e) => setMonths(e.target.value)} className="mt-1 min-h-[44px] w-full rounded-xl border border-black/15 bg-white px-3 font-mono" />
          </label>
          <label>
            <span className="font-medium text-[#1e1e1c]">Low-coverage alert (days)</span>
            <input type="number" min="1" max="365" value={thresholdDays} onChange={(e) => setThresholdDays(e.target.value)} className="mt-1 min-h-[44px] w-full rounded-xl border border-black/15 bg-white px-3 font-mono" />
          </label>
          <div className="flex items-end">
            <button type="submit" className="min-h-[44px] w-full rounded-full bg-[#15803d] font-semibold text-white">
              Save &amp; calculate shield
            </button>
          </div>
        </form>
      )}

      <AssumptionsFooter assumptions={s.assumptions} />
    </section>
  );
}
