"use client";

import React, { useEffect, useState } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { formatInrPaise, parseDecimalRupeesToPaise } from "@/domain/money/money";
import { RiveStatePulseBadge } from "@/components/motion/RiveStatePulseBadge";
import { CsvImportPanel } from "@/components/income/CsvImportPanel";

interface IncomePayload {
  sources: Array<{
    id: string;
    source_name: string;
    income_frequency: string;
    expected_amount_paise: string | null;
    is_variable: boolean;
    started_on: string | null;
    notes: string | null;
  }>;
  entries: Array<{
    id: string;
    income_source_id: string;
    source_name: string;
    amount_paise: string;
    earning_date: string;
    provenance: string;
    notes: string | null;
  }>;
  expenses: Array<{
    id: string;
    expense_label: string;
    amount_paise: string;
    expense_frequency?: string;
    payment_date?: string | null;
    period_start: string;
    period_end: string;
    recurring: boolean;
    description?: string | null;
  }>;
  affordabilityProfile: {
    committed_obligations_paise: string;
    protected_cash_floor_paise: string;
    saving_rate_bps: number;
    period_days: number;
  };
  totals: {
    totalIncomePaise: string;
    expectedSourcesPaise?: string;
    totalExpensesPaise: string;
    availableBeforeOptionalSavingsPaise: string;
    availableSurplusPaise: string;
    savingCeilingPaise: string;
    affordableDailyPaise: string;
    hasIncomeInputs?: boolean;
    hasExpenseInputs?: boolean;
  };
}

interface AAPayload {
  adapterMode: string;
  boundaryNote: string;
  consents: Array<{
    id: string;
    provider_consent_reference: string;
    purpose_description: string;
    status: string;
    granted_at: string;
  }>;
  sessions: Array<{
    id: string;
    provider_session_reference: string;
    status: string;
    observed_data: Array<{
      bankMasked: string;
      observedBalancePaise: string;
      recentCreditPaise: string;
      asOfTimestamp: string;
      disclaimer: string;
    }>;
    fetched_at: string;
  }>;
}

const FREQUENCIES = [
  "DAILY",
  "WEEKLY",
  "MONTHLY",
  "QUARTERLY",
  "YEARLY",
  "IRREGULAR",
  "CUSTOM",
] as const;

export default function IncomeAndAffordabilityPage() {
  const [data, setData] = useState<IncomePayload | null>(null);
  const [aa, setAa] = useState<AAPayload | null>(null);

  const [sourceName, setSourceName] = useState("");
  const [freq, setFreq] = useState("MONTHLY");
  const [expAmt, setExpAmt] = useState("");
  const [isVariable, setIsVariable] = useState(true);
  const [sourceNotes, setSourceNotes] = useState("");
  const [editingSourceId, setEditingSourceId] = useState<string | null>(null);
  const [editSourceName, setEditSourceName] = useState("");
  const [editSourceAmt, setEditSourceAmt] = useState("");
  const [editSourceFreq, setEditSourceFreq] = useState("MONTHLY");

  const [entrySourceId, setEntrySourceId] = useState("");
  const [entryAmt, setEntryAmt] = useState("");
  const istToday = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  const [entryDate, setEntryDate] = useState(istToday);
  const [entryNotes, setEntryNotes] = useState("");

  const [expenseLabel, setExpenseLabel] = useState("");
  const [expenseAmt, setExpenseAmt] = useState("");
  const [expenseFreq, setExpenseFreq] = useState("MONTHLY");
  const [expenseDate, setExpenseDate] = useState("");
  const [expenseRecurring, setExpenseRecurring] = useState(true);
  const [expenseDesc, setExpenseDesc] = useState("");
  const [editingExpenseId, setEditingExpenseId] = useState<string | null>(null);
  const [editExpLabel, setEditExpLabel] = useState("");
  const [editExpAmt, setEditExpAmt] = useState("");

  const [floorRupees, setFloorRupees] = useState("");
  const [obligRupees, setObligRupees] = useState("");
  const [periodDays, setPeriodDays] = useState("30");
  const [msg, setMsg] = useState<string | null>(null);

  async function refresh() {
    const [iRes, aaRes] = await Promise.all([
      fetch("/api/v1/income", { cache: "no-store" }),
      fetch("/api/v1/integrations/aa", { cache: "no-store" }),
    ]);
    const iJson = await iRes.json();
    const aaJson = await aaRes.json();
    if (iJson.success) {
      setData(iJson.data);
      if (iJson.data.sources.length > 0 && !entrySourceId) {
        setEntrySourceId(iJson.data.sources[0].id);
      }
      setFloorRupees((Number(iJson.data.affordabilityProfile.protected_cash_floor_paise) / 100).toString());
      setObligRupees((Number(iJson.data.affordabilityProfile.committed_obligations_paise) / 100).toString());
      setPeriodDays(String(iJson.data.affordabilityProfile.period_days));
    }
    if (aaJson.success) setAa(aaJson.data);
  }

  useEffect(() => {
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function postIncome(payload: Record<string, unknown>, successMsg: string) {
    setMsg(null);
    const res = await fetch("/api/v1/income", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    if (!json.success) {
      setMsg(json.error?.message ?? "Operation failed.");
      return false;
    }
    setMsg(successMsg);
    await refresh();
    return true;
  }

  async function runAAConsent() {
    const res = await fetch("/api/v1/integrations/aa", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "INITIATE_CONSENT",
        purpose: "Affordability & variable income observation (Model A Sandbox)",
      }),
    });
    const json = await res.json();
    if (json.success && json.data?.id) {
      await fetch("/api/v1/integrations/aa", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "FETCH_OBSERVATIONS", consentId: json.data.id }),
      });
      setMsg("Setu AA Sandbox consent granted & latest bank observations fetched.");
      await refresh();
    }
  }

  async function revokeAAConsent(consentId: string) {
    await fetch("/api/v1/integrations/aa", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "REVOKE_CONSENT", consentId }),
    });
    setMsg("AA consent revoked. No future bank data retrieval permitted under this consent.");
    await refresh();
  }

  const hasIncome = data?.totals.hasIncomeInputs ?? false;

  return (
    <div className="space-y-8">
      <div>
        <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-[#686c68]">
          M-05 &amp; CUR-01 · PERSONAL INCOME, EXPENSES &amp; 70% SURPLUS RULE
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">
          Your Income, Protected Cash Floor &amp; Setu AA Sandbox
        </h1>
      </div>

      {msg && (
        <div role="status" className="rounded-2xl border border-[#485735]/30 bg-[#f4fdf6] px-4 py-3 text-xs font-medium text-[#292f21]">
          {msg}
        </div>
      )}

      {data && !hasIncome && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs text-amber-900">
          <strong>Provisional Affordability:</strong> Enter your own income sources, actual earnings, expenses, and cash floor below so the 70% rule can compute from your real records.
        </div>
      )}

      {/* Affordability Summary Cards */}
      {data && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="ss-card-hover rounded-[22px] border border-black/[0.08] bg-white p-5 shadow-[0_12px_28px_-12px_rgba(24,30,18,0.08)]">
            <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-[#686c68]">
              Period Recorded Income (I)
            </p>
            <p className="mt-1.5 font-mono text-2xl font-semibold text-[#1e1e1c] tabular-nums">
              {formatInrPaise(data.totals.totalIncomePaise)}
            </p>
          </div>
          <div className="ss-card-hover rounded-[22px] border border-black/[0.08] bg-white p-5 shadow-[0_12px_28px_-12px_rgba(24,30,18,0.08)]">
            <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-[#686c68]">
              Customer-Defined Expenses (E)
            </p>
            <p className="mt-1.5 font-mono text-2xl font-semibold text-[#1e1e1c] tabular-nums">
              {formatInrPaise(data.totals.totalExpensesPaise)}
            </p>
          </div>
          <div className="ss-botanical-card ss-card-hover rounded-[22px] p-5 text-white">
            <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-[#ededd2]/80">
              70% Saving Ceiling (Q)
            </p>
            <p className="mt-1.5 font-mono text-2xl font-semibold text-white tabular-nums">
              {hasIncome ? formatInrPaise(data.totals.savingCeilingPaise) : "₹0.00 (Provisional)"}
            </p>
          </div>
          <div className="ss-card-hover rounded-[22px] border border-[#485735]/20 bg-[#f4fdf6] p-5 shadow-[0_12px_28px_-12px_rgba(24,30,18,0.08)]">
            <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-[#292f21]">
              Affordable Daily Target
            </p>
            <p className="mt-1.5 font-mono text-2xl font-semibold text-[#292f21] tabular-nums">
              {hasIncome ? `${formatInrPaise(data.totals.affordableDailyPaise)}/day` : "Provisional"}
            </p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Income Source + Entry Form */}
        <div className="space-y-5 rounded-2xl border border-black/10 bg-white p-6 shadow-sm">
          <h2 className="text-base font-semibold">Your Income Sources &amp; Recorded Earnings</h2>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const ok = await postIncome(
                {
                  type: "SOURCE",
                  sourceName,
                  incomeFrequency: freq,
                  expectedAmountPaise: expAmt ? parseDecimalRupeesToPaise(expAmt).toString() : "0",
                  isVariable,
                  notes: sourceNotes || undefined,
                },
                "Income source created.",
              );
              if (ok) {
                setSourceName("");
                setExpAmt("");
                setSourceNotes("");
              }
            }}
            className="grid grid-cols-1 gap-2 sm:grid-cols-2"
          >
            <input
              required
              value={sourceName}
              onChange={(e) => setSourceName(e.target.value)}
              placeholder="Source name (e.g. Delivery Shifts, Clinic)"
              className="rounded-xl border border-black/15 px-3 py-2 text-xs"
            />
            <select
              value={freq}
              onChange={(e) => setFreq(e.target.value)}
              aria-label="Income frequency"
              className="rounded-xl border border-black/15 px-3 py-2 text-xs"
            >
              {FREQUENCIES.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
            <input
              type="number"
              min="0"
              step="0.01"
              value={expAmt}
              onChange={(e) => setExpAmt(e.target.value)}
              placeholder="Expected amount per period (₹)"
              className="rounded-xl border border-black/15 px-3 py-2 font-mono text-xs"
            />
            <div className="flex items-center justify-between gap-2 rounded-xl border border-black/10 px-3 py-2 text-xs">
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={isVariable}
                  onChange={(e) => setIsVariable(e.target.checked)}
                />
                <span>Variable income</span>
              </label>
              <button type="submit" className="rounded-full bg-[#1e1e1c] px-4 py-1.5 text-xs font-semibold text-white">
                Add Source
              </button>
            </div>
          </form>

          {/* Active Income Sources List with Edit & Archive */}
          <div className="space-y-2 border-t border-black/10 pt-4 text-xs">
            <p className="font-semibold text-[#1e1e1c]">Saved Sources ({data?.sources.length ?? 0})</p>
            {(data?.sources.length ?? 0) === 0 ? (
              <p className="rounded-xl border border-dashed border-black/15 bg-[#f8faf7] p-3 text-[#686c68]">
                You haven&apos;t added any income sources.
              </p>
            ) : (
              data?.sources.map((src) => (
                <div key={src.id} className="rounded-xl border border-black/10 bg-[#f8faf7] p-3">
                  {editingSourceId === src.id ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        value={editSourceName}
                        onChange={(e) => setEditSourceName(e.target.value)}
                        className="rounded-lg border border-black/15 bg-white px-2.5 py-1 text-xs"
                      />
                      <select
                        value={editSourceFreq}
                        onChange={(e) => setEditSourceFreq(e.target.value)}
                        className="rounded-lg border border-black/15 bg-white px-2 py-1 text-xs"
                      >
                        {FREQUENCIES.map((f) => (
                          <option key={f} value={f}>
                            {f}
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={editSourceAmt}
                        onChange={(e) => setEditSourceAmt(e.target.value)}
                        className="w-24 rounded-lg border border-black/15 bg-white px-2.5 py-1 font-mono text-xs"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          await postIncome(
                            {
                              type: "EDIT_SOURCE",
                              sourceId: src.id,
                              sourceName: editSourceName,
                              incomeFrequency: editSourceFreq,
                              expectedAmountPaise: editSourceAmt
                                ? parseDecimalRupeesToPaise(editSourceAmt).toString()
                                : null,
                            },
                            "Income source updated.",
                          );
                          setEditingSourceId(null);
                        }}
                        className="rounded-full bg-[#292f21] px-3 py-1 text-[11px] font-semibold text-white"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingSourceId(null)}
                        className="text-[11px] text-[#686c68] underline"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-semibold text-[#1e1e1c]">{src.source_name}</span>
                        <span className="ml-2 text-[#686c68]">
                          {src.income_frequency} · {src.is_variable ? "Variable" : "Fixed"}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <strong className="font-mono">
                          {formatInrPaise(src.expected_amount_paise ?? "0")}
                        </strong>
                        <button
                          type="button"
                          aria-label={`Edit ${src.source_name}`}
                          onClick={() => {
                            setEditingSourceId(src.id);
                            setEditSourceName(src.source_name);
                            setEditSourceFreq(src.income_frequency);
                            setEditSourceAmt(
                              src.expected_amount_paise
                                ? (Number(src.expected_amount_paise) / 100).toString()
                                : "",
                            );
                          }}
                          className="rounded-lg p-1 text-[#686c68] hover:bg-black/5 hover:text-[#1e1e1c]"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Archive ${src.source_name}`}
                          onClick={() =>
                            postIncome(
                              { type: "ARCHIVE_SOURCE", sourceId: src.id },
                              "Income source archived.",
                            )
                          }
                          className="rounded-lg p-1 text-[#686c68] hover:bg-red-50 hover:text-red-700"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!entrySourceId || !entryAmt) return;
              const ok = await postIncome(
                {
                  type: "ENTRY",
                  incomeSourceId: entrySourceId,
                  amountPaise: parseDecimalRupeesToPaise(entryAmt).toString(),
                  earningDate: entryDate,
                  notes: entryNotes || undefined,
                },
                "Self-reported income entry logged.",
              );
              if (ok) {
                setEntryAmt("");
                setEntryNotes("");
              }
            }}
            className="grid grid-cols-1 gap-2 border-t border-black/10 pt-4 sm:grid-cols-4"
          >
            <select
              value={entrySourceId}
              onChange={(e) => setEntrySourceId(e.target.value)}
              disabled={(data?.sources.length ?? 0) === 0}
              aria-label="Income source for earning entry"
              className="rounded-xl border border-black/15 px-3 py-2 text-xs disabled:opacity-50"
            >
              {(data?.sources.length ?? 0) === 0 ? (
                <option value="">Add an income source first</option>
              ) : (
                data?.sources.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.source_name}
                  </option>
                ))
              )}
            </select>
            <input
              type="number"
              min="1"
              step="0.01"
              required
              value={entryAmt}
              onChange={(e) => setEntryAmt(e.target.value)}
              placeholder="Amount earned (₹)"
              className="rounded-xl border border-black/15 px-3 py-2 font-mono text-xs"
            />
            <input
              type="date"
              value={entryDate}
              onChange={(e) => setEntryDate(e.target.value)}
              className="rounded-xl border border-black/15 px-3 py-2 text-xs"
            />
            <button
              type="submit"
              disabled={(data?.sources.length ?? 0) === 0}
              className="rounded-full bg-[#485735] px-4 py-2 text-xs font-semibold text-white disabled:opacity-45"
            >
              Record Earning
            </button>
          </form>

          <div className="max-h-52 overflow-auto border-t border-black/10 pt-3 text-xs">
            {(data?.entries.length ?? 0) === 0 ? (
              <p className="text-[#686c68]">No earnings entries recorded yet.</p>
            ) : (
              data?.entries.slice(0, 12).map((en) => (
                <div key={en.id} className="flex items-center justify-between border-b border-black/5 py-2">
                  <span>
                    {en.source_name} <span className="text-[#686c68]">({en.earning_date})</span>
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="rounded bg-[#f7f7f5] px-1.5 py-0.5 text-[10px]">{en.provenance}</span>
                    <strong className="font-mono">{formatInrPaise(en.amount_paise)}</strong>
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Protected Cash Floor & Customer-Defined Expenses */}
        <div className="space-y-5 rounded-2xl border border-black/10 bg-white p-6 shadow-sm">
          <h2 className="text-base font-semibold">Protected Cash Floor &amp; Your Expense Items</h2>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void postIncome(
                {
                  type: "AFFORDABILITY_PROFILE",
                  protectedCashFloorPaise: parseDecimalRupeesToPaise(floorRupees || "0").toString(),
                  committedObligationsPaise: parseDecimalRupeesToPaise(obligRupees || "0").toString(),
                  periodDays: Number(periodDays || "30"),
                },
                "Protected cash floor and 70% surplus parameters updated.",
              );
            }}
            className="grid grid-cols-1 gap-3 sm:grid-cols-3"
          >
            <div>
              <label className="block text-[11px] font-medium">Cash Floor (₹ C)</label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={floorRupees}
                onChange={(e) => setFloorRupees(e.target.value)}
                placeholder="Enter floor ₹"
                className="mt-1 w-full rounded-xl border border-black/15 px-3 py-2 font-mono text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium">Committed Obligations (₹ K)</label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={obligRupees}
                onChange={(e) => setObligRupees(e.target.value)}
                placeholder="Enter obligations ₹"
                className="mt-1 w-full rounded-xl border border-black/15 px-3 py-2 font-mono text-xs"
              />
            </div>
            <div className="flex items-end">
              <button type="submit" className="w-full rounded-full bg-[#292f21] px-4 py-2 text-xs font-semibold text-white">
                Save Floor
              </button>
            </div>
          </form>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!expenseAmt) return;
              const ok = await postIncome(
                {
                  type: "EXPENSE",
                  expenseLabel,
                  amountPaise: parseDecimalRupeesToPaise(expenseAmt).toString(),
                  expenseFrequency: expenseFreq,
                  paymentDate: expenseDate || undefined,
                  periodStart: istToday,
                  periodEnd: istToday,
                  recurring: expenseRecurring,
                  description: expenseDesc || undefined,
                },
                "Customer expense item saved.",
              );
              if (ok) {
                setExpenseLabel("");
                setExpenseAmt("");
                setExpenseDate("");
                setExpenseDesc("");
              }
            }}
            className="grid grid-cols-1 gap-2 border-t border-black/10 pt-4 sm:grid-cols-2"
          >
            <input
              required
              value={expenseLabel}
              onChange={(e) => setExpenseLabel(e.target.value)}
              placeholder="Expense name (customer-defined)"
              className="rounded-xl border border-black/15 px-3 py-2 text-xs"
            />
            <input
              type="number"
              min="0"
              step="0.01"
              required
              value={expenseAmt}
              onChange={(e) => setExpenseAmt(e.target.value)}
              placeholder="Amount (₹)"
              className="rounded-xl border border-black/15 px-3 py-2 font-mono text-xs"
            />
            <select
              value={expenseFreq}
              onChange={(e) => setExpenseFreq(e.target.value)}
              aria-label="Expense frequency"
              className="rounded-xl border border-black/15 px-3 py-2 text-xs"
            >
              {FREQUENCIES.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
            <input
              type="date"
              value={expenseDate}
              onChange={(e) => setExpenseDate(e.target.value)}
              aria-label="Expense payment date"
              className="rounded-xl border border-black/15 px-3 py-2 text-xs"
            />
            <input
              value={expenseDesc}
              onChange={(e) => setExpenseDesc(e.target.value)}
              placeholder="Optional description"
              className="rounded-xl border border-black/15 px-3 py-2 text-xs"
            />
            <div className="flex items-center justify-between gap-2">
              <label className="flex items-center gap-1.5 text-xs">
                <input
                  type="checkbox"
                  checked={expenseRecurring}
                  onChange={(e) => setExpenseRecurring(e.target.checked)}
                />
                <span>Recurring</span>
              </label>
              <button type="submit" className="rounded-full border border-black/15 px-4 py-2 text-xs font-semibold hover:bg-[#f7f7f5]">
                Add Expense
              </button>
            </div>
          </form>

          <div className="max-h-56 space-y-2 overflow-auto border-t border-black/10 pt-3 text-xs">
            {(data?.expenses.length ?? 0) === 0 ? (
              <p className="rounded-xl border border-dashed border-black/15 bg-[#f8faf7] p-3 text-[#686c68]">
                No expense items added yet.
              </p>
            ) : (
              data?.expenses.map((ex) => (
                <div key={ex.id} className="rounded-xl border border-black/10 bg-[#f8faf7] p-2.5">
                  {editingExpenseId === ex.id ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        value={editExpLabel}
                        onChange={(e) => setEditExpLabel(e.target.value)}
                        className="rounded-lg border border-black/15 bg-white px-2 py-1 text-xs"
                      />
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={editExpAmt}
                        onChange={(e) => setEditExpAmt(e.target.value)}
                        className="w-24 rounded-lg border border-black/15 bg-white px-2 py-1 font-mono text-xs"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          await postIncome(
                            {
                              type: "EDIT_EXPENSE",
                              expenseId: ex.id,
                              expenseLabel: editExpLabel,
                              amountPaise: parseDecimalRupeesToPaise(editExpAmt || "0").toString(),
                            },
                            "Expense updated.",
                          );
                          setEditingExpenseId(null);
                        }}
                        className="rounded-full bg-[#292f21] px-3 py-1 text-[11px] font-semibold text-white"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingExpenseId(null)}
                        className="text-[11px] text-[#686c68] underline"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <span className="font-medium text-[#1e1e1c]">{ex.expense_label}</span>
                        <span className="ml-2 text-[10px] text-[#686c68]">
                          {ex.expense_frequency ?? "MONTHLY"} {ex.recurring ? "· Recurring" : "· One-time"}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <strong className="font-mono">{formatInrPaise(ex.amount_paise)}</strong>
                        <button
                          type="button"
                          aria-label={`Edit ${ex.expense_label}`}
                          onClick={() => {
                            setEditingExpenseId(ex.id);
                            setEditExpLabel(ex.expense_label);
                            setEditExpAmt((Number(ex.amount_paise) / 100).toString());
                          }}
                          className="rounded-lg p-1 text-[#686c68] hover:bg-black/5 hover:text-[#1e1e1c]"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Archive ${ex.expense_label}`}
                          onClick={() =>
                            postIncome(
                              { type: "ARCHIVE_EXPENSE", expenseId: ex.id },
                              "Expense item archived.",
                            )
                          }
                          className="rounded-lg p-1 text-[#686c68] hover:bg-red-50 hover:text-red-700"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Local Browser-Only CSV Statement Import */}
      <CsvImportPanel
        defaultSourceId={data?.sources[0]?.id ?? ""}
        onImported={refresh}
      />

      {/* CUR-04: Setu Account Aggregator Sandbox Boundary */}
      <section className="rounded-2xl border border-black/10 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-semibold">Setu Account Aggregator (CUR-04 Sandbox)</h2>
              <RiveStatePulseBadge mode="SIMULATED" label={aa?.adapterMode ?? "SETU_SANDBOX"} />
            </div>
            <p className="mt-1 text-xs text-[#585c58]">{aa?.boundaryNote}</p>
          </div>
          <button
            type="button"
            onClick={runAAConsent}
            className="rounded-full bg-[#1e1e1c] px-4 py-2 text-xs font-semibold text-white hover:bg-[#292f21]"
          >
            Grant AA Sandbox Consent &amp; Fetch Observations
          </button>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-black/10 bg-[#f7f7f5] p-4 text-xs">
            <p className="font-semibold">Consent Artefacts</p>
            {(aa?.consents ?? []).length === 0 ? (
              <p className="mt-2 text-[#686c68]">No Account Aggregator consents granted yet.</p>
            ) : (
              (aa?.consents ?? []).map((c) => (
                <div key={c.id} className="mt-2 flex items-center justify-between rounded-lg bg-white p-2.5">
                  <div>
                    <p className="font-mono text-[11px]">{c.provider_consent_reference}</p>
                    <p className="text-[#585c58]">{c.status}</p>
                  </div>
                  {c.status === "GRANTED" && (
                    <button
                      type="button"
                      onClick={() => revokeAAConsent(c.id)}
                      className="rounded-full border border-red-200 px-3 py-1 text-[11px] font-medium text-red-700 hover:bg-red-50"
                    >
                      Revoke
                    </button>
                  )}
                </div>
              ))
            )}
          </div>

          <div className="rounded-xl border border-black/10 bg-[#f7f7f5] p-4 text-xs">
            <p className="font-semibold">Latest Observed Bank Data (Read-Only)</p>
            {(aa?.sessions ?? []).length === 0 ? (
              <p className="mt-2 text-[#686c68]">No sandbox bank observation sessions fetched yet.</p>
            ) : (
              (aa?.sessions ?? []).slice(0, 2).map((s) => (
                <div key={s.id} className="mt-2 rounded-lg bg-white p-3">
                  {s.observed_data?.map((o, idx) => (
                    <div key={idx}>
                      <p className="font-semibold">{o.bankMasked}</p>
                      <p className="mt-0.5 font-mono">
                        Observed Balance: {formatInrPaise(o.observedBalancePaise)} · Recent Credit:{" "}
                        {formatInrPaise(o.recentCreditPaise)}
                      </p>
                      <p className="mt-1 text-[10px] text-[#686c68]">
                        Fetched: {o.asOfTimestamp} · {o.disclaimer}
                      </p>
                    </div>
                  ))}
                </div>
              ))
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
