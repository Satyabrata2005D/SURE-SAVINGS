"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  CheckCircle2,
  Clock,
  Download,
  Lock,
  ShieldAlert,
  Trash2,
  Unlock,
} from "lucide-react";
import { formatInrPaise, parseDecimalRupeesToPaise } from "@/domain/money/money";
import { RiveStatePulseBadge } from "@/components/motion/RiveStatePulseBadge";
import { EmergencyShieldPanel } from "@/components/emergency/EmergencyShieldPanel";

interface EmergencyPocket {
  id: string;
  pocket_name: string;
  target_amount_paise: string | null;
  description: string | null;
  lock_period_days: number;
  maturity_date: string | null;
  locked_at: string | null;
  funded_paise: string;
  withdrawn_amount_paise: string;
  remaining_paise: string;
  is_matured: boolean;
  days_until_maturity: number;
  lock_status: "LOCKED" | "MATURED" | "WITHDRAWN";
}

interface EarlyWithdrawalReq {
  id: string;
  request_reference: string;
  emergency_pocket_id: string | null;
  pocket_name: string | null;
  maturity_date: string | null;
  requested_amount_paise: string;
  reason: string;
  status: string;
  rejection_reason: string | null;
  submitted_at: string;
  completed_at: string | null;
}

interface EmergencyData {
  istToday: string;
  pockets: EmergencyPocket[];
  availableEmergencyBalancePaise: string;
  summary: {
    totalBalancePaise: string;
    lockedBalancePaise: string;
    maturedBalancePaise: string;
    legacyUnassignedPaise: string;
    pendingAdminRequestsCount: number;
    approvedReadyCount: number;
  };
  history: Array<{
    id: string;
    journal_reference: string;
    journal_type: string;
    description: string;
    transaction_at: string;
    amount_paise: string;
  }>;
  withdrawals: EarlyWithdrawalReq[];
  earlyWithdrawalRequests: EarlyWithdrawalReq[];
}

function addDaysPreview(baseIso: string, days: number): string {
  const safeDays = Number.isFinite(days) && days > 0 ? Math.trunc(days) : 0;
  const ms = new Date(`${baseIso}T00:00:00Z`).getTime() + safeDays * 86_400_000;
  return new Date(ms).toISOString().slice(0, 10);
}

export default function EmergencyFundPage() {
  const istFallbackToday = useMemo(
    () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date()),
    [],
  );

  const [data, setData] = useState<EmergencyData | null>(null);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string; pdfUrl?: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // System 1: Deposit System (Purpose + Amount + Lock Time Period)
  const [depositAmount, setDepositAmount] = useState("");
  const [depositPurpose, setDepositPurpose] = useState("");
  const [lockDays, setLockDays] = useState("30");
  const [depositNote, setDepositNote] = useState("");

  // System 2: Withdrawal System ("AFTER_MATURITY" vs "BEFORE_MATURITY")
  const [withdrawMode, setWithdrawMode] = useState<"AFTER_MATURITY" | "BEFORE_MATURITY">(
    "AFTER_MATURITY",
  );
  const [selectedPocketId, setSelectedPocketId] = useState("");
  const [withdrawAmount, setWithdrawAmount] = useState("");
  const [withdrawReason, setWithdrawReason] = useState("");

  const [runway, setRunway] = useState<{
    monthsTenths: number;
    status: string;
    rationale: string;
    emergSharePct: number;
    goalSharePct: number;
    monthlyEssentialsPaise: string;
  } | null>(null);

  const refresh = useCallback(async () => {
    const [res, insRes] = await Promise.all([
      fetch("/api/v1/emergency", { cache: "no-store" }),
      fetch("/api/v1/planning/insights", { cache: "no-store" }),
    ]);
    const json = await res.json();
    if (json.success) {
      setData(json.data);
    }
    const insJson = await insRes.json();
    if (insJson.success && insJson.data?.dynamicRate) {
      setRunway({
        monthsTenths: insJson.data.dynamicRate.emergencyRunwayMonthsTenths,
        status: insJson.data.dynamicRate.runwayStatus,
        rationale: insJson.data.dynamicRate.rationale,
        emergSharePct: Math.round(Number(insJson.data.dynamicRate.emergencyAllocationShareBps) / 100),
        goalSharePct: Math.round(Number(insJson.data.dynamicRate.goalAllocationShareBps) / 100),
        monthlyEssentialsPaise: insJson.data.cashflow.monthlyEssentialExpensesPaise,
      });
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const activePockets = useMemo(
    () => (data?.pockets ?? []).filter((p) => BigInt(p.remaining_paise || "0") > 0n),
    [data],
  );
  const maturedPockets = useMemo(
    () => activePockets.filter((p) => p.is_matured),
    [activePockets],
  );
  const lockedPockets = useMemo(
    () => activePockets.filter((p) => !p.is_matured),
    [activePockets],
  );

  const modePockets = withdrawMode === "AFTER_MATURITY" ? maturedPockets : lockedPockets;

  useEffect(() => {
    if (modePockets.length === 0) {
      setSelectedPocketId("");
      return;
    }
    if (!modePockets.some((p) => p.id === selectedPocketId)) {
      setSelectedPocketId(modePockets[0].id);
    }
  }, [withdrawMode, modePockets, selectedPocketId]);

  const previewMaturityDate = addDaysPreview(
    data?.istToday || istFallbackToday,
    Number(lockDays) || 0,
  );

  async function handleDepositLocked(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    setBusy(true);
    try {
      const daysNum = Math.max(1, Math.min(3650, Number(lockDays) || 0));
      const amountPaise = parseDecimalRupeesToPaise(depositAmount).toString();
      const res = await fetch("/api/v1/emergency", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "DEPOSIT_LOCKED",
          pocketName: depositPurpose.trim(),
          amountPaise,
          lockPeriodDays: daysNum,
          description: depositNote.trim() || undefined,
        }),
      });
      const json = await res.json();
      if (!json.success) {
        setMsg({ kind: "err", text: json.error?.message ?? "Deposit failed." });
        return;
      }
      setDepositAmount("");
      setDepositPurpose("");
      setDepositNote("");
      setMsg({
        kind: "ok",
        text: `Locked ${formatInrPaise(amountPaise)} for "${json.data.pocket_name}" for ${daysNum} days (matures on ${json.data.maturity_date}). You cannot withdraw directly before maturity without Admin Portal approval.`,
        pdfUrl: `/api/v1/emergency/receipt-pdf?pocketId=${json.data.id}`,
      });
      await refresh();
    } catch (err) {
      setMsg({ kind: "err", text: err instanceof Error ? err.message : "Invalid deposit input." });
    } finally {
      setBusy(false);
    }
  }

  async function handleWithdrawSubmit(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    if (!selectedPocketId || !withdrawAmount) return;
    setBusy(true);
    try {
      const amountPaise = parseDecimalRupeesToPaise(withdrawAmount).toString();
      if (withdrawMode === "AFTER_MATURITY") {
        const res = await fetch("/api/v1/emergency", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "WITHDRAW_AFTER_MATURITY",
            pocketId: selectedPocketId,
            amountPaise,
            reason: withdrawReason.trim() || "Matured emergency withdrawal",
          }),
        });
        const json = await res.json();
        if (!json.success) {
          setMsg({ kind: "err", text: json.error?.message ?? "Withdrawal blocked." });
          return;
        }
        setWithdrawAmount("");
        setWithdrawReason("");
        setMsg({
          kind: "ok",
          text: `Withdrew ${formatInrPaise(amountPaise)} after maturity (Journal ${json.data.journalReference}).`,
          pdfUrl: `/api/v1/emergency/receipt-pdf?withdrawalId=${json.data.withdrawal.id}`,
        });
      } else {
        const res = await fetch("/api/v1/emergency", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "REQUEST_EARLY_WITHDRAWAL",
            pocketId: selectedPocketId,
            amountPaise,
            reason: withdrawReason.trim(),
          }),
        });
        const json = await res.json();
        if (!json.success) {
          setMsg({ kind: "err", text: json.error?.message ?? "Could not send request." });
          return;
        }
        setWithdrawAmount("");
        setWithdrawReason("");
        setMsg({
          kind: "ok",
          text: `Early withdrawal request ${json.data.request_reference} sent to the Admin Portal for verification & approval. Once approved, click "Withdraw Now" below.`,
          pdfUrl: `/api/v1/emergency/receipt-pdf?withdrawalId=${json.data.id}`,
        });
      }
      await refresh();
    } catch (err) {
      setMsg({ kind: "err", text: err instanceof Error ? err.message : "Invalid withdrawal input." });
    } finally {
      setBusy(false);
    }
  }

  async function handleExecuteApproved(req: EarlyWithdrawalReq) {
    setMsg(null);
    setBusy(true);
    try {
      const res = await fetch("/api/v1/emergency", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "EXECUTE_APPROVED_EARLY_WITHDRAWAL",
          withdrawalId: req.id,
        }),
      });
      const json = await res.json();
      if (!json.success) {
        setMsg({ kind: "err", text: json.error?.message ?? "Could not release funds." });
        return;
      }
      setMsg({
        kind: "ok",
        text: `Released ${formatInrPaise(req.requested_amount_paise)} (Admin approved ${req.request_reference} · Journal ${json.data.journalReference}).`,
        pdfUrl: `/api/v1/emergency/receipt-pdf?withdrawalId=${req.id}`,
      });
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleArchive(pocketId: string) {
    setMsg(null);
    const res = await fetch("/api/v1/emergency", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "ARCHIVE_POCKET", pocketId }),
    });
    const json = await res.json();
    if (!json.success) {
      setMsg({ kind: "err", text: json.error?.message ?? "Could not archive." });
      return;
    }
    setMsg({ kind: "ok", text: "Completed deposit archived from active view." });
    await refresh();
  }

  const summary = data?.summary;
  const legacyPaise = BigInt(summary?.legacyUnassignedPaise ?? "0");

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-[#686c68]">
            TIME-LOCKED EMERGENCY RESERVE · DEPOSIT &amp; WITHDRAWAL SYSTEM
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">
            Emergency Fund
          </h1>
          <p className="mt-1 text-xs text-[#585c58]">
            Deposit money with a purpose and lock period. Locked funds cannot be withdrawn until maturity — or before maturity only after Admin Portal verification &amp; approval.
          </p>
        </div>
        <a
          href="/api/v1/emergency/receipt-pdf"
          download
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-[#485735]/35 bg-[#f4fdf6] px-4 text-xs font-semibold text-[#292f21] hover:bg-[#e5f3df]"
        >
          <Download className="h-3.5 w-3.5" />
          <span>Download Full Payslip PDF</span>
        </a>
      </div>

      {msg && (
        <div
          role={msg.kind === "err" ? "alert" : "status"}
          className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs font-medium ${
            msg.kind === "err"
              ? "border-[#b43c3c]/30 bg-[#fff2f2] text-[#8b2828]"
              : "border-[#485735]/30 bg-[#f4fdf6] text-[#292f21]"
          }`}
        >
          <span>{msg.text}</span>
          {msg.pdfUrl && (
            <a
              href={msg.pdfUrl}
              download
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#1e1e1c] px-3.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#292f21]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Download Payslip PDF</span>
            </a>
          )}
        </div>
      )}

      {/* #6 Smart Emergency Shield — Whole-days covered ring + editable 30-day essentials */}
      <EmergencyShieldPanel refreshKey={activePockets.length} />

      {/* Top Balance Summary Bar */}
      <div className="ss-botanical-card ss-card-hover relative overflow-hidden rounded-[26px] p-6 text-white">
        <div
          aria-hidden="true"
          className="ss-specular-sheen absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/25 to-transparent opacity-0"
        />
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-medium text-[#ededd2]/85">
            Total Emergency Reserve Balance
          </span>
          <RiveStatePulseBadge
            mode={(summary?.lockedBalancePaise ?? "0") !== "0" ? "PROTECTED" : "ACTIVE"}
            label={
              (summary?.approvedReadyCount ?? 0) > 0
                ? `${summary?.approvedReadyCount} APPROVED FOR WITHDRAWAL`
                : (summary?.pendingAdminRequestsCount ?? 0) > 0
                  ? `${summary?.pendingAdminRequestsCount} PENDING ADMIN APPROVAL`
                  : "TIME-LOCK PROTECTED"
            }
          />
        </div>
        <p className="relative z-10 mt-2 font-mono text-3xl font-semibold text-white sm:text-4xl tabular-nums">
          {formatInrPaise(summary?.totalBalancePaise ?? data?.availableEmergencyBalancePaise ?? "0", true)}
        </p>
        <div className="relative z-10 mt-5 grid grid-cols-1 gap-3 border-t border-white/15 pt-4 sm:grid-cols-3 text-xs">
          <div className="rounded-xl bg-white/10 px-3.5 py-2.5">
            <span className="flex items-center gap-1.5 text-[10.5px] uppercase tracking-[0.1em] text-[#ededd2]/80">
              <Lock className="h-3 w-3" /> Locked (Before Maturity)
            </span>
            <p className="mt-1 font-mono text-base font-semibold text-white tabular-nums">
              {formatInrPaise(summary?.lockedBalancePaise ?? "0")}
            </p>
          </div>
          <div className="rounded-xl bg-white/10 px-3.5 py-2.5">
            <span className="flex items-center gap-1.5 text-[10.5px] uppercase tracking-[0.1em] text-[#d9e5b4]">
              <Unlock className="h-3 w-3" /> Matured (Ready to Withdraw)
            </span>
            <p className="mt-1 font-mono text-base font-semibold text-[#ededd2] tabular-nums">
              {formatInrPaise(summary?.maturedBalancePaise ?? "0")}
            </p>
          </div>
          <div className="rounded-xl bg-white/10 px-3.5 py-2.5">
            <span className="flex items-center gap-1.5 text-[10.5px] uppercase tracking-[0.1em] text-[#ededd2]/80">
              <ShieldAlert className="h-3 w-3" /> Admin Early Requests
            </span>
            <p className="mt-1 font-mono text-base font-semibold text-white tabular-nums">
              {summary?.pendingAdminRequestsCount ?? 0} pending · {summary?.approvedReadyCount ?? 0} approved
            </p>
          </div>
        </div>

        {legacyPaise > 0n && (
          <p className="relative z-10 mt-3 text-[11px] text-[#ededd2]/75">
            Note: {formatInrPaise(legacyPaise.toString())} is from earlier unallocated reserve entries in your ledger.
          </p>
        )}
        {runway && (
          <div className="relative z-10 mt-4 rounded-2xl border border-white/15 bg-black/20 p-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-medium text-[#ededd2]">
                Runway: <strong>{(runway.monthsTenths / 10).toFixed(1)} months</strong> of essential expenses (
                {formatInrPaise(runway.monthlyEssentialsPaise)}/mo)
              </span>
              <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-[10px] font-semibold">
                {runway.status} · Suggested Split: {runway.emergSharePct}% Emerg / {runway.goalSharePct}% Goals
              </span>
            </div>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-white/15">
              <div
                className="h-full rounded-full bg-[#c9df96]"
                style={{ width: `${Math.min(100, Math.round((runway.monthsTenths / 60) * 100))}%` }}
              />
            </div>
            <p className="mt-1.5 text-[11px] text-[#ededd2]/80">{runway.rationale}</p>
          </div>
        )}
      </div>

      {/* TWO CORE SYSTEMS: 1. DEPOSIT SYSTEM & 2. WITHDRAWAL SYSTEM */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* SYSTEM 1: DEPOSIT SYSTEM */}
        <section className="rounded-[24px] border border-black/10 bg-white p-6 shadow-sm">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#eef4e7] text-[#485735]">
              <ArrowDownToLine className="h-5 w-5" />
            </span>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#485735]">
                SYSTEM 1 · LOCKED DEPOSIT
              </p>
              <h2 className="text-lg font-semibold text-[#1e1e1c]">Deposit System</h2>
              <p className="text-xs text-[#585c58]">
                Enter amount, purpose, and lock time period. Once confirmed, money stays locked until maturity.
              </p>
            </div>
          </div>

          <form onSubmit={handleDepositLocked} className="mt-5 space-y-3.5 text-xs">
            <div>
              <label htmlFor="dep-amt" className="mb-1 block font-semibold text-[#1e1e1c]">
                Amount to Deposit (₹) *
              </label>
              <input
                id="dep-amt"
                type="number"
                min="1"
                step="0.01"
                required
                value={depositAmount}
                onChange={(e) => setDepositAmount(e.target.value)}
                placeholder="e.g. 2000"
                className="w-full rounded-xl border border-black/15 bg-[#fcfdfd] px-3 py-2.5 font-mono text-sm"
              />
            </div>

            <div>
              <label htmlFor="dep-purpose" className="mb-1 block font-semibold text-[#1e1e1c]">
                Purpose *
              </label>
              <input
                id="dep-purpose"
                required
                value={depositPurpose}
                onChange={(e) => setDepositPurpose(e.target.value)}
                placeholder="e.g. Medical Emergency, Bike Repair, Rainy Day"
                className="w-full rounded-xl border border-black/15 bg-[#fcfdfd] px-3 py-2.5 text-xs"
              />
            </div>

            <div>
              <label htmlFor="dep-days" className="mb-1 block font-semibold text-[#1e1e1c]">
                Lock Time Period (Days) *
              </label>
              <div className="mb-2 flex flex-wrap gap-1.5">
                {[0, 7, 30, 90, 180, 365].map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setLockDays(String(d))}
                    className={`rounded-full px-3 py-1 text-[11px] font-semibold transition ${
                      Number(lockDays) === d
                        ? "bg-[#292f21] text-white"
                        : "border border-black/15 bg-[#f7f7f5] text-[#292f21] hover:bg-[#eef4e7]"
                    }`}
                  >
                    {d === 0 ? "Instant (No lock)" : d === 365 ? "1 Year (365d)" : `${d} days`}
                  </button>
                ))}
              </div>
              <input
                id="dep-days"
                type="number"
                min="0"
                max="3650"
                required
                value={lockDays}
                onChange={(e) => setLockDays(e.target.value)}
                placeholder="Number of days (0 = instant)"
                className="w-full rounded-xl border border-black/15 bg-[#fcfdfd] px-3 py-2 font-mono text-xs"
              />
              <p className="mt-1.5 flex items-center gap-1.5 rounded-lg bg-[#f4fdf6] px-3 py-1.5 text-[11px] text-[#292f21]">
                <Lock className="h-3 w-3 text-[#485735]" />
                <span>
                  {Number(lockDays) === 0 ? (
                    <strong>Instant-access reserve — counted in Smart Emergency Shield &amp; Income Gap.</strong>
                  ) : (
                    <>Locked until maturity date: <strong className="font-mono">{previewMaturityDate}</strong></>
                  )}
                </span>
              </p>
            </div>

            <div>
              <label htmlFor="dep-note" className="mb-1 block font-medium text-[#585c58]">
                Optional Note
              </label>
              <input
                id="dep-note"
                value={depositNote}
                onChange={(e) => setDepositNote(e.target.value)}
                placeholder="Short reminder or note"
                className="w-full rounded-xl border border-black/15 bg-[#fcfdfd] px-3 py-2 text-xs"
              />
            </div>

            <button
              type="submit"
              disabled={busy}
              className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#485735] px-5 py-3 text-xs font-semibold text-white transition hover:bg-[#292f21] disabled:opacity-55"
            >
              <Lock className="h-3.5 w-3.5" />
              <span>
                {depositAmount
                  ? `Lock & Deposit ₹${depositAmount} for ${lockDays || 0} days`
                  : "Lock & Deposit Money"}
              </span>
            </button>
          </form>
        </section>

        {/* SYSTEM 2: WITHDRAWAL SYSTEM (After Maturity vs Before Maturity) */}
        <section className="rounded-[24px] border border-black/10 bg-white p-6 shadow-sm">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#f2f1e9] text-[#292f21]">
              <ArrowUpFromLine className="h-5 w-5" />
            </span>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#485735]">
                SYSTEM 2 · MATURITY &amp; ADMIN APPROVAL
              </p>
              <h2 className="text-lg font-semibold text-[#1e1e1c]">Withdrawal System</h2>
              <p className="text-xs text-[#585c58]">
                Choose whether your deposit has reached maturity or needs early Admin Portal approval.
              </p>
            </div>
          </div>

          {/* Two Mode Tabs */}
          <div className="mt-5 grid grid-cols-2 gap-2 rounded-2xl border border-black/10 bg-[#f7f7f5] p-1.5 text-xs">
            <button
              type="button"
              onClick={() => {
                setWithdrawMode("AFTER_MATURITY");
                setWithdrawAmount("");
                setWithdrawReason("");
              }}
              className={`flex items-center justify-center gap-1.5 rounded-xl px-3 py-2.5 font-semibold transition ${
                withdrawMode === "AFTER_MATURITY"
                  ? "bg-[#292f21] text-white shadow-sm"
                  : "text-[#585c58] hover:text-[#1e1e1c]"
              }`}
            >
              <Unlock className="h-3.5 w-3.5" />
              <span>After Maturity ({maturedPockets.length})</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setWithdrawMode("BEFORE_MATURITY");
                setWithdrawAmount("");
                setWithdrawReason("");
              }}
              className={`flex items-center justify-center gap-1.5 rounded-xl px-3 py-2.5 font-semibold transition ${
                withdrawMode === "BEFORE_MATURITY"
                  ? "bg-[#8b2828] text-white shadow-sm"
                  : "text-[#585c58] hover:text-[#1e1e1c]"
              }`}
            >
              <ShieldAlert className="h-3.5 w-3.5" />
              <span>Before Maturity ({lockedPockets.length})</span>
            </button>
          </div>

          <div
            className={`mt-3 rounded-xl border px-3.5 py-2.5 text-[11px] ${
              withdrawMode === "AFTER_MATURITY"
                ? "border-[#485735]/25 bg-[#f4fdf6] text-[#292f21]"
                : "border-[#b43c3c]/25 bg-[#fff5f5] text-[#7a2424]"
            }`}
          >
            {withdrawMode === "AFTER_MATURITY"
              ? "When your lock time period is complete, select the matured deposit below and withdraw directly."
              : "This deposit has NOT matured yet. Submit a request below — it goes straight to the Admin Portal. After an admin verifies and approves it, you can withdraw here."}
          </div>

          <form onSubmit={handleWithdrawSubmit} className="mt-4 space-y-3.5 text-xs">
            <div>
              <label htmlFor="wd-pocket" className="mb-1 block font-semibold text-[#1e1e1c]">
                {withdrawMode === "AFTER_MATURITY"
                  ? "Select Matured Deposit *"
                  : "Select Locked Deposit *"}
              </label>
              <select
                id="wd-pocket"
                value={selectedPocketId}
                onChange={(e) => setSelectedPocketId(e.target.value)}
                disabled={modePockets.length === 0}
                className="w-full rounded-xl border border-black/15 bg-[#fcfdfd] px-3 py-2.5 text-xs disabled:opacity-60"
              >
                {modePockets.length === 0 ? (
                  <option value="">
                    {withdrawMode === "AFTER_MATURITY"
                      ? "No matured deposits ready yet"
                      : "No locked deposits available"}
                  </option>
                ) : (
                  modePockets.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.pocket_name} — {formatInrPaise(p.remaining_paise)} left
                      {p.maturity_date ? ` (Maturity: ${p.maturity_date})` : ""}
                    </option>
                  ))
                )}
              </select>
            </div>

            <div>
              <label htmlFor="wd-amt" className="mb-1 block font-semibold text-[#1e1e1c]">
                Withdrawal Amount (₹) *
              </label>
              <input
                id="wd-amt"
                type="number"
                min="1"
                step="0.01"
                required
                disabled={modePockets.length === 0}
                value={withdrawAmount}
                onChange={(e) => setWithdrawAmount(e.target.value)}
                placeholder="Enter withdrawal amount (₹)"
                className="w-full rounded-xl border border-black/15 bg-[#fcfdfd] px-3 py-2.5 font-mono text-sm disabled:opacity-60"
              />
            </div>

            <div>
              <label htmlFor="wd-reason" className="mb-1 block font-semibold text-[#1e1e1c]">
                {withdrawMode === "AFTER_MATURITY"
                  ? "Reason / Note (Optional)"
                  : "Reason for Early Withdrawal (Sent to Admin) *"}
              </label>
              <input
                id="wd-reason"
                required={withdrawMode === "BEFORE_MATURITY"}
                disabled={modePockets.length === 0}
                value={withdrawReason}
                onChange={(e) => setWithdrawReason(e.target.value)}
                placeholder={
                  withdrawMode === "AFTER_MATURITY"
                    ? "e.g. Maturity completed"
                    : "Explain why you need to withdraw before maturity"
                }
                className="w-full rounded-xl border border-black/15 bg-[#fcfdfd] px-3 py-2.5 text-xs disabled:opacity-60"
              />
            </div>

            <button
              type="submit"
              disabled={busy || modePockets.length === 0}
              className={`inline-flex w-full items-center justify-center gap-2 rounded-full px-5 py-3 text-xs font-semibold text-white transition disabled:opacity-45 ${
                withdrawMode === "AFTER_MATURITY"
                  ? "bg-[#292f21] hover:bg-black"
                  : "bg-[#8b2828] hover:bg-[#6e1f1f]"
              }`}
            >
              {withdrawMode === "AFTER_MATURITY" ? (
                <>
                  <Unlock className="h-3.5 w-3.5" />
                  <span>
                    {withdrawAmount
                      ? `Withdraw ₹${withdrawAmount} After Maturity`
                      : "Withdraw After Maturity"}
                  </span>
                </>
              ) : (
                <>
                  <ShieldAlert className="h-3.5 w-3.5" />
                  <span>Send Request to Admin Portal</span>
                </>
              )}
            </button>
          </form>
        </section>
      </div>

      {/* ADMIN EARLY WITHDRAWAL REQUESTS (Shows Approved -> Withdraw Now button!) */}
      {(data?.earlyWithdrawalRequests.length ?? 0) > 0 && (
        <section className="rounded-[24px] border border-black/10 bg-white p-6 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-[#1e1e1c]">
              Before-Maturity Withdrawal Requests (Admin Portal Status)
            </h2>
            <span className="text-[11px] text-[#585c58]">
              Once verified &amp; approved by Admin, click &ldquo;Withdraw Now&rdquo;
            </span>
          </div>
          <div className="space-y-3">
            {data?.earlyWithdrawalRequests.map((req) => (
              <div
                key={req.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-black/10 bg-[#f8faf7] p-4 text-xs"
              >
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-semibold text-[#1e1e1c]">
                      {req.request_reference}
                    </span>
                    <span className="font-semibold text-[#485735]">
                      {req.pocket_name ?? "Emergency Deposit"}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                        req.status === "APPROVED"
                          ? "bg-[#e9f5eb] text-[#295d22]"
                          : req.status === "COMPLETED"
                            ? "bg-[#292f21] text-white"
                            : req.status === "REJECTED"
                              ? "bg-[#fdecec] text-[#8b2828]"
                              : "bg-[#ededd2] text-[#292f21]"
                      }`}
                    >
                      {req.status === "UNDER_REVIEW" ? "WAITING FOR ADMIN APPROVAL" : req.status}
                    </span>
                  </div>
                  <p className="text-[#585c58]">
                    Amount: <strong className="font-mono text-[#1e1e1c]">{formatInrPaise(req.requested_amount_paise)}</strong> · Reason: {req.reason}
                    {req.maturity_date ? ` · Maturity: ${req.maturity_date}` : ""}
                  </p>
                  {req.status === "REJECTED" && req.rejection_reason && (
                    <p className="text-[#8b2828]">Admin note: {req.rejection_reason}</p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {req.status === "APPROVED" && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleExecuteApproved(req)}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#292f21] px-4 py-2 text-xs font-semibold text-white hover:bg-black disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5 text-[#a9b77f]" />
                      <span>Withdraw {formatInrPaise(req.requested_amount_paise)} Now</span>
                    </button>
                  )}
                  <a
                    href={`/api/v1/emergency/receipt-pdf?withdrawalId=${req.id}`}
                    download
                    className="inline-flex items-center gap-1 rounded-full border border-black/15 bg-white px-3 py-1.5 text-[11px] font-semibold text-[#1e1e1c] hover:bg-[#eef4e7]"
                  >
                    <Download className="h-3 w-3" />
                    <span>Payslip PDF</span>
                  </a>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Your Locked & Matured Emergency Deposits */}
      <section className="rounded-[24px] border border-black/10 bg-white p-6 shadow-sm">
        <h2 className="text-base font-semibold text-[#1e1e1c]">
          Your Emergency Deposits ({data?.pockets.length ?? 0})
        </h2>
        {!data ? (
          <p className="mt-3 text-xs text-[#686c68]">Loading emergency deposits…</p>
        ) : data.pockets.length === 0 ? (
          <p className="mt-3 rounded-xl border border-dashed border-black/15 bg-[#f8faf7] p-5 text-xs text-[#585c58]">
            No locked emergency deposits yet. Use the Deposit System above to enter an amount, purpose, and lock period.
          </p>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
            {data.pockets.map((p) => {
              const remainingBig = BigInt(p.remaining_paise || "0");
              return (
                <div
                  key={p.id}
                  className={`rounded-2xl border p-4 text-xs ${
                    p.lock_status === "LOCKED"
                      ? "border-[#b8a57a]/40 bg-[#fdfbf5]"
                      : p.lock_status === "MATURED"
                        ? "border-[#485735]/35 bg-[#f4fdf6]"
                        : "border-black/10 bg-[#f7f7f5] opacity-80"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-semibold text-[#1e1e1c]">{p.pocket_name}</p>
                        {p.lock_status === "LOCKED" && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#ededd2] px-2.5 py-0.5 text-[10px] font-semibold text-[#292f21]">
                            <Clock className="h-3 w-3" />
                            LOCKED · {p.days_until_maturity}d left
                          </span>
                        )}
                        {p.lock_status === "MATURED" && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#292f21] px-2.5 py-0.5 text-[10px] font-semibold text-[#ededd2]">
                            <Unlock className="h-3 w-3" />
                            MATURED · Ready
                          </span>
                        )}
                        {p.lock_status === "WITHDRAWN" && (
                          <span className="rounded-full bg-black/10 px-2.5 py-0.5 text-[10px] font-semibold text-[#585c58]">
                            WITHDRAWN
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-[11px] text-[#585c58]">
                        {p.lock_period_days > 0 && p.maturity_date
                          ? `Lock period: ${p.lock_period_days} days · Maturity date: ${p.maturity_date}`
                          : "No time lock (legacy deposit)"}
                      </p>
                      {p.description && (
                        <p className="mt-0.5 text-[11px] text-[#686c68]">{p.description}</p>
                      )}
                    </div>

                    {remainingBig === 0n && (
                      <button
                        type="button"
                        aria-label={`Archive ${p.pocket_name}`}
                        onClick={() => void handleArchive(p.id)}
                        className="rounded-lg p-1 text-[#686c68] hover:bg-red-50 hover:text-red-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="mt-3 grid grid-cols-3 gap-2 border-t border-black/10 pt-2.5 font-mono">
                    <div>
                      <span className="block font-sans text-[10px] text-[#686c68]">Deposited</span>
                      <strong className="text-[#1e1e1c]">{formatInrPaise(p.funded_paise)}</strong>
                    </div>
                    <div>
                      <span className="block font-sans text-[10px] text-[#686c68]">Withdrawn</span>
                      <strong className="text-[#585c58]">
                        {formatInrPaise(p.withdrawn_amount_paise)}
                      </strong>
                    </div>
                    <div>
                      <span className="block font-sans text-[10px] text-[#686c68]">Remaining</span>
                      <strong className="text-[#485735]">{formatInrPaise(p.remaining_paise)}</strong>
                    </div>
                  </div>
                  <div className="mt-3 flex justify-end border-t border-black/10 pt-2.5">
                    <a
                      href={`/api/v1/emergency/receipt-pdf?pocketId=${p.id}`}
                      download
                      className="inline-flex items-center gap-1 rounded-full border border-black/15 bg-white px-3 py-1 text-[11px] font-semibold text-[#1e1e1c] hover:bg-[#eef4e7]"
                    >
                      <Download className="h-3 w-3" />
                      <span>Download Deposit Payslip PDF</span>
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* All Withdrawals & Payslips History */}
      {(data?.withdrawals?.length ?? 0) > 0 && (
        <section className="rounded-[24px] border border-black/10 bg-white p-6 shadow-sm">
          <h2 className="text-base font-semibold text-[#1e1e1c]">
            Withdrawal Payslips History ({data?.withdrawals.length ?? 0})
          </h2>
          <div className="mt-4 space-y-2 text-xs">
            {data?.withdrawals.map((w) => (
              <div
                key={w.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-black/10 bg-[#f8faf7] px-4 py-2.5"
              >
                <div>
                  <span className="font-mono font-semibold text-[#1e1e1c]">{w.request_reference}</span>
                  <span className="ml-2 font-medium text-[#485735]">
                    {w.pocket_name ?? "Emergency Deposit"}
                  </span>
                  <span className="ml-2 text-[#585c58]">
                    {formatInrPaise(w.requested_amount_paise)} · {w.reason} ({w.status})
                  </span>
                </div>
                <a
                  href={`/api/v1/emergency/receipt-pdf?withdrawalId=${w.id}`}
                  download
                  className="inline-flex items-center gap-1 rounded-full border border-black/15 bg-white px-3 py-1 text-[11px] font-semibold text-[#1e1e1c] hover:bg-[#eef4e7]"
                >
                  <Download className="h-3 w-3" />
                  <span>Download PDF</span>
                </a>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Ledger Activity */}
      <section className="rounded-[24px] border border-black/10 bg-white p-6 shadow-sm">
        <h2 className="text-base font-semibold">Emergency Reserve Ledger Activity</h2>
        <div className="mt-4 space-y-2 text-xs">
          {(data?.history.length ?? 0) === 0 ? (
            <p className="text-[#686c68]">No emergency reserve transactions posted yet.</p>
          ) : (
            data?.history.map((h) => (
              <div
                key={h.id}
                className="flex flex-wrap items-center justify-between border-b border-black/5 py-2"
              >
                <div>
                  <span className="font-mono font-semibold text-[#485735]">
                    {h.journal_reference}
                  </span>
                  <span className="ml-2 text-[#585c58]">{h.description}</span>
                </div>
                <span className="font-mono font-semibold">{formatInrPaise(h.amount_paise)}</span>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
