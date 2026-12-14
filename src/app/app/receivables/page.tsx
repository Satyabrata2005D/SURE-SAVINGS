"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Download,
  ExternalLink,
  Filter,
  MessageSquare,
  Plus,
  QrCode,
  Search,
  ShieldAlert,
  Sparkles,
  Trash2,
  XCircle,
} from "lucide-react";
import { ConfirmModalDialog } from "@/components/design-system/CorePrimitives";
import { formatInrPaise, parseDecimalRupeesToPaise } from "@/domain/money/money";

interface InstallmentRow {
  id: string;
  receivable_account_id: string;
  due_date: string;
  opening_outstanding_paise: string;
  scheduled_amount_paise: string;
  total_due_paise: string;
  amount_paid_cache_paise: string;
  approved_adjustment_cache_paise: string;
  outstanding_amount_paise: string;
  status: string;
}

interface ReceivableAccountRow {
  id: string;
  receivable_code: string;
  payer_name: string;
  payment_purpose: string;
  is_minor_or_student: boolean;
  guardian_name: string | null;
  phoneMasked: string;
  payer_email: string | null;
  frequency: string | null;
  expected_amount_paise: string | null;
  next_due_date: string | null;
  archived_at: string | null;
  carryForwardNextPaise?: string;
  latestInstallment: InstallmentRow | null;
}

interface ReminderRow {
  id: string;
  recipient_type: string;
  recipient_name: string;
  recipient_reference_masked: string;
  message_preview: string;
  delivery_status: string;
  sent_at: string | null;
}

interface GoalOption {
  id: string;
  goalName: string;
}

const FREQUENCIES = [
  { value: "ONE_TIME", label: "One time" },
  { value: "DAILY", label: "Daily" },
  { value: "WEEKLY", label: "Weekly" },
  { value: "MONTHLY", label: "Monthly" },
  { value: "QUARTERLY", label: "Quarterly" },
  { value: "YEARLY", label: "Yearly" },
] as const;

export default function ReceivablesPage() {
  const todayIso = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());

  const [q, setQ] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [freqFilter, setFreqFilter] = useState("");
  const [sortBy, setSortBy] = useState<"CODE" | "NAME" | "DUE">("CODE");

  const [summary, setSummary] = useState({
    activePayersCount: 0,
    paidCount: 0,
    unpaidCount: 0,
    totalDuePaise: "0",
    totalPaidPaise: "0",
    totalOutstandingPaise: "0",
  });
  const [receivables, setReceivables] = useState<ReceivableAccountRow[]>([]);
  const [reminders, setReminders] = useState<ReminderRow[]>([]);
  const [feedback, setFeedback] = useState<{ kind: "ok" | "err"; msg: string } | null>(null);

  // ADV-09 Collect & Save banner after marking YES
  const [collectOffer, setCollectOffer] = useState<{
    payerName: string;
    amountPaise: string;
    goalId: string;
    categoryId: string;
  } | null>(null);
  const [goalsList, setGoalsList] = useState<GoalOption[]>([]);

  // Partial payment dialog
  const [partialTarget, setPartialTarget] = useState<ReceivableAccountRow | null>(null);
  const [partialRupees, setPartialRupees] = useState("");

  // ADV-10 UPI Payment Link preview dialog
  const [upiPreviewRow, setUpiPreviewRow] = useState<ReceivableAccountRow | null>(null);

  // Add Payer Form (COL-01, COL-02, ADV-12)
  const [payerName, setPayerName] = useState("");
  const [payerPhone, setPayerPhone] = useState("");
  const [payerEmail, setPayerEmail] = useState("");
  const [purpose, setPurpose] = useState("");
  const [amountRupees, setAmountRupees] = useState("");
  const [frequency, setFrequency] = useState<
    "ONE_TIME" | "DAILY" | "WEEKLY" | "MONTHLY" | "QUARTERLY" | "YEARLY"
  >("MONTHLY");
  const [startDate, setStartDate] = useState(todayIso);
  const [isMinor, setIsMinor] = useState(false);
  const [guardianName, setGuardianName] = useState("");
  const [guardianPhone, setGuardianPhone] = useState("");

  const loadData = useCallback(async () => {
    const params = new URLSearchParams();
    if (q.trim()) params.set("q", q.trim());
    if (statusFilter) params.set("status", statusFilter);
    if (freqFilter) params.set("frequency", freqFilter);

    const [recRes, goalsRes] = await Promise.all([
      fetch(`/api/v1/receivables?${params.toString()}`, { cache: "no-store" }).then((r) => r.json()),
      fetch("/api/v1/goals", { cache: "no-store" }).then((r) => r.json()),
    ]);
    if (recRes.success) {
      setSummary(recRes.data.summary);
      setReceivables(recRes.data.receivables);
      setReminders(recRes.data.reminders);
    }
    if (goalsRes.success) {
      setGoalsList(goalsRes.data.goals);
    }
  }, [q, statusFilter, freqFilter]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleCreatePayer(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    const res = await fetch("/api/v1/receivables", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "CREATE_RECEIVABLE",
        payerName,
        payerPhone: isMinor ? undefined : payerPhone || undefined,
        payerEmail: payerEmail || undefined,
        paymentPurpose: purpose,
        isMinorOrStudent: isMinor,
        guardianName: isMinor ? guardianName || undefined : undefined,
        guardianPhone: isMinor ? guardianPhone || undefined : undefined,
        expectedAmountPaise: parseDecimalRupeesToPaise(amountRupees).toString(),
        frequency,
        startDate,
      }),
    }).then((r) => r.json());

    if (!res.success) {
      setFeedback({ kind: "err", msg: res.error?.message || "Could not create receivable." });
      return;
    }
    setFeedback({
      kind: "ok",
      msg: `Added ${res.data.receivableCode} (${payerName}) under ${frequency}.`,
    });
    setPayerName("");
    setPayerPhone("");
    setPayerEmail("");
    setGuardianName("");
    setGuardianPhone("");
    await loadData();
  }

  async function markYesReceived(row: ReceivableAccountRow, paiseOverride?: string) {
    if (!row.latestInstallment) return;
    setFeedback(null);
    const paidPaise = paiseOverride || row.latestInstallment.outstanding_amount_paise;
    const res = await fetch("/api/v1/receivables", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "RECORD_PAYMENT",
        installmentId: row.latestInstallment.id,
        amountPaise: paidPaise,
        paymentDate: todayIso,
      }),
    }).then((r) => r.json());

    if (!res.success) {
      setFeedback({ kind: "err", msg: res.error?.message || "Failed to record payment." });
      return;
    }

    setFeedback({
      kind: "ok",
      msg: `Recorded YES (${formatInrPaise(paidPaise)}) received from ${row.payer_name} on ${todayIso} (${row.receivable_code}). Ready for Excel export (COL-04).`,
    });

    // Offer ADV-09 Collect & Save into active Goal if one exists
    if (goalsList[0]) {
      const gDet = await fetch(`/api/v1/goals/${goalsList[0].id}`, { cache: "no-store" }).then((r) => r.json());
      const catId = gDet.success ? gDet.data.categories[0]?.id ?? "" : "";
      if (catId) {
        setCollectOffer({
          payerName: row.payer_name,
          amountPaise: paidPaise,
          goalId: goalsList[0].id,
          categoryId: catId,
        });
      }
    }
    await loadData();
  }

  async function markNoUnpaidAndSendSms(row: ReceivableAccountRow) {
    if (!row.latestInstallment) return;
    setFeedback(null);
    const res = await fetch("/api/v1/receivables", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "MARK_UNPAID",
        installmentId: row.latestInstallment.id,
      }),
    }).then((r) => r.json());

    if (!res.success) {
      setFeedback({ kind: "err", msg: res.error?.message || "Failed to mark unpaid." });
      return;
    }

    setFeedback({
      kind: "ok",
      msg: `Marked NO (Unpaid) for ${row.payer_name}. Pending SMS routed to ${
        res.data?.autoReminder?.recipient_type === "PARENT_OR_GUARDIAN"
          ? "Parent/Guardian (ADV-12)"
          : res.data?.autoReminder?.recipient_reference_masked ?? "registered phone"
      }. Carry-forward preview updated (COL-05 / COL-06).`,
    });
    await loadData();
  }

  async function applyCollectAndSaveHalf() {
    if (!collectOffer) return;
    const halfPaise = (BigInt(collectOffer.amountPaise) / 2n).toString();
    const res = await fetch(`/api/v1/goals/${collectOffer.goalId}/calendar`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": `adv09-${Date.now()}`,
      },
      body: JSON.stringify({
        categoryId: collectOffer.categoryId,
        entryDate: todayIso,
        amountPaise: halfPaise === "0" ? collectOffer.amountPaise : halfPaise,
        notes: `ADV-09 Collect & Save from ${collectOffer.payerName}`,
      }),
    }).then((r) => r.json());
    if (res.success) {
      setFeedback({
        kind: "ok",
        msg: `ADV-09: Allocated ${formatInrPaise(
          halfPaise === "0" ? collectOffer.amountPaise : halfPaise,
        )} from ${collectOffer.payerName}'s collection toward your Goal Calendar.`,
      });
      setCollectOffer(null);
    }
  }

  async function handleRemovePayer(row: ReceivableAccountRow) {
    const res = await fetch("/api/v1/receivables", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "DELETE_RECEIVABLE",
        receivableAccountId: row.id,
      }),
    }).then((r) => r.json());
    if (res.success) {
      setFeedback({
        kind: "ok",
        msg: `Removed ${row.payer_name} (${row.receivable_code}) from active Money to Collect list (COL-08; historical audit preserved).`,
      });
      await loadData();
    }
  }

  async function handleExportSheet(format: "XLSX" | "CSV" | "PDF") {
    setFeedback(null);
    const res = await fetch("/api/v1/reports/exports", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ format, section: "RECEIVABLES" }),
    }).then((r) => r.json());
    if (!res.success) {
      setFeedback({ kind: "err", msg: "Could not export sheet." });
      return;
    }
    setFeedback({
      kind: "ok",
      msg: `Generated ${res.data.file_name} (${format}). Downloading now…`,
    });
    window.open(res.data.downloadUrl, "_blank");
  }

  const activeRows = receivables
    .filter((r) => !r.archived_at)
    .sort((a, b) => {
      if (sortBy === "NAME") return a.payer_name.localeCompare(b.payer_name);
      if (sortBy === "DUE") {
        const oa = BigInt(a.latestInstallment?.outstanding_amount_paise ?? "0");
        const ob = BigInt(b.latestInstallment?.outstanding_amount_paise ?? "0");
        return oa === ob ? 0 : oa > ob ? -1 : 1;
      }
      return a.receivable_code.localeCompare(b.receivable_code);
    });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#485735]">
            SECTION 8 · COL-01 TO COL-10 &amp; ADV-09 / ADV-10 / ADV-12
          </p>
        <h1 className="mt-1 text-2xl font-normal tracking-[-0.02em] text-[#181b16] sm:text-3xl">
          Money to Collect — Money to Receive Ledger
        </h1>
          <p className="mt-1 text-xs text-[#585c58]">
            Track tuition students, tenants, and personal repayments. Use Yes (received + Excel log) or No (auto SMS + unpaid carry-forward).
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void handleExportSheet("XLSX")}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-full bg-[#292f21] px-4 text-xs font-semibold text-white hover:bg-black"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Export Excel Sheet (.xlsx)</span>
          </button>
          <button
            type="button"
            onClick={() => void handleExportSheet("CSV")}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-black/15 bg-white px-4 text-xs font-medium text-[#1e1e1c] hover:bg-[#ededd2]"
          >
            CSV
          </button>
        </div>
      </div>

      {/* Month-End Summary Cards (COL-07) */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-black/10 bg-white p-4 shadow-sm">
          <p className="text-[10.5px] uppercase tracking-[0.1em] text-[#585c58]">Active Payers</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-[#1e1e1c]">{summary.activePayersCount}</p>
        </div>
        <div className="rounded-2xl border border-[#485735]/20 bg-[#f4fdf6] p-4 shadow-sm">
          <p className="text-[10.5px] uppercase tracking-[0.1em] text-[#2f5d24]">COL-07 · Paid (Yes)</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-[#292f21]">
            {summary.paidCount} <span className="text-xs font-normal text-[#585c58]">({formatInrPaise(summary.totalPaidPaise)})</span>
          </p>
        </div>
        <div className="rounded-2xl border border-[#b43c3c]/20 bg-[#fdf7f7] p-4 shadow-sm">
          <p className="text-[10.5px] uppercase tracking-[0.1em] text-[#8b2828]">COL-07 · Unpaid (No / Due)</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-[#8b2828]">{summary.unpaidCount}</p>
        </div>
        <div className="rounded-2xl border border-black/10 bg-white p-4 shadow-sm">
          <p className="text-[10.5px] uppercase tracking-[0.1em] text-[#585c58]">Total Outstanding</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-[#1e1e1c]">
            {formatInrPaise(summary.totalOutstandingPaise)}
          </p>
        </div>
      </div>

      {feedback && (
        <div
          role={feedback.kind === "err" ? "alert" : "status"}
          className={`rounded-2xl border px-4 py-3 text-xs ${
            feedback.kind === "err"
              ? "border-red-200 bg-red-50 text-red-800"
              : "border-[#485735]/25 bg-[#f4fdf6] text-[#292f21]"
          }`}
        >
          {feedback.msg}
        </div>
      )}

      {/* ADV-09 Collect & Save Prompt */}
      {collectOffer && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#485735]/35 bg-[#eff7e8] px-5 py-3.5 text-xs">
          <div className="flex items-center gap-2 text-[#1e1e1c]">
            <Sparkles className="h-4 w-4 text-[#485735]" />
            <span>
              <strong>ADV-09 Collect &amp; Save:</strong> Collected {formatInrPaise(collectOffer.amountPaise)} from{" "}
              {collectOffer.payerName}. Move 50% (
              {formatInrPaise((BigInt(collectOffer.amountPaise) / 2n).toString())}) into your active Goal Calendar?
            </span>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void applyCollectAndSaveHalf()}
              className="rounded-full bg-[#292f21] px-4 py-1.5 font-semibold text-white"
            >
              Add to Goal Calendar
            </button>
            <button type="button" onClick={() => setCollectOffer(null)} className="px-2 text-[#585c58] underline">
              Skip
            </button>
          </div>
        </div>
      )}

      {/* Add New Payer Form (COL-01, COL-02, ADV-12) */}
      <section className="rounded-[24px] border border-black/[0.08] bg-white p-5 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-base font-medium text-[#1e1e1c]">
            <Plus className="h-4 w-4 text-[#485735]" />
            Add Person / Payer (COL-01 &amp; COL-02)
          </h2>
          <span className="text-[11px] text-[#585c58]">Unique Serial ID auto-assigned (REC-*)</span>
        </div>

        <form onSubmit={handleCreatePayer} className="mt-4 grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label htmlFor="rec-name" className="block text-xs font-medium">
              Payer Full Name *
            </label>
            <input
              id="rec-name"
              required
              value={payerName}
              onChange={(e) => setPayerName(e.target.value)}
              placeholder="e.g. Riya Chatterjee"
              className="mt-1 w-full rounded-xl border border-black/15 bg-[#fcfdfd] px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label htmlFor="rec-purpose" className="block text-xs font-medium">
              Payment Purpose *
            </label>
            <input
              id="rec-purpose"
              required
              value={purpose}
              onChange={(e) => setPurpose(e.target.value)}
              placeholder="Tuition, Room Rent, Loan"
              className="mt-1 w-full rounded-xl border border-black/15 bg-[#fcfdfd] px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label htmlFor="rec-amt" className="block text-xs font-medium">
              Expected Amount (₹) *
            </label>
            <input
              id="rec-amt"
              type="number"
              min="1"
              required
              value={amountRupees}
              onChange={(e) => setAmountRupees(e.target.value)}
              className="mt-1 w-full rounded-xl border border-black/15 bg-[#fcfdfd] px-3 py-2 font-mono text-xs"
            />
          </div>
          <div>
            <label htmlFor="rec-freq" className="block text-xs font-medium">
              COL-02 · Payment Frequency *
            </label>
            <select
              id="rec-freq"
              value={frequency}
              onChange={(e) => setFrequency(e.target.value as typeof frequency)}
              className="mt-1 w-full rounded-xl border border-black/15 bg-[#fcfdfd] px-3 py-2 text-xs"
            >
              {FREQUENCIES.map((f) => (
                <option key={f.value} value={f.value}>
                  {f.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="rec-date" className="block text-xs font-medium">
              First Due Date
            </label>
            <input
              id="rec-date"
              type="date"
              required
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="mt-1 w-full rounded-xl border border-black/15 bg-[#fcfdfd] px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label htmlFor="rec-email" className="block text-xs font-medium">
              Email (Optional)
            </label>
            <input
              id="rec-email"
              type="email"
              value={payerEmail}
              onChange={(e) => setPayerEmail(e.target.value)}
              placeholder="payer@example.com"
              className="mt-1 w-full rounded-xl border border-black/15 bg-[#fcfdfd] px-3 py-2 text-xs"
            />
          </div>

          {!isMinor ? (
            <div>
              <label htmlFor="rec-phone" className="block text-xs font-medium">
                Mobile Number (+91)
              </label>
              <input
                id="rec-phone"
                type="tel"
                value={payerPhone}
                onChange={(e) => setPayerPhone(e.target.value)}
                placeholder="+919830011223"
                className="mt-1 w-full rounded-xl border border-black/15 bg-[#fcfdfd] px-3 py-2 text-xs"
              />
            </div>
          ) : (
            <>
              <div>
                <label htmlFor="rec-gname" className="block text-xs font-medium text-[#485735]">
                  Parent / Guardian Name (ADV-12) *
                </label>
                <input
                  id="rec-gname"
                  required
                  value={guardianName}
                  onChange={(e) => setGuardianName(e.target.value)}
                  placeholder="Guardian full name"
                  className="mt-1 w-full rounded-xl border border-[#485735]/40 bg-[#f4fdf6] px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label htmlFor="rec-gphone" className="block text-xs font-medium text-[#485735]">
                  Parent / Guardian Phone (ADV-12) *
                </label>
                <input
                  id="rec-gphone"
                  type="tel"
                  required
                  value={guardianPhone}
                  onChange={(e) => setGuardianPhone(e.target.value)}
                  placeholder="+919830055443"
                  className="mt-1 w-full rounded-xl border border-[#485735]/40 bg-[#f4fdf6] px-3 py-2 text-xs"
                />
              </div>
            </>
          )}

          <div className="sm:col-span-2 lg:col-span-4 flex flex-wrap items-center justify-between gap-3 border-t border-black/10 pt-3">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-[#1e1e1c]">
              <input
                type="checkbox"
                checked={isMinor}
                onChange={(e) => setIsMinor(e.target.checked)}
                className="h-4 w-4 accent-[#485735]"
              />
              <span>Payer is a minor / student (ADV-12 requires parent/guardian contact)</span>
            </label>
            <button
              type="submit"
              className="rounded-full bg-[#1e1e1c] px-5 py-2 text-xs font-semibold text-white hover:bg-[#292f21]"
            >
              Add to Money to Collect
            </button>
          </div>
        </form>
      </section>

      {/* Search & Filter Toolbar (COL-09, COL-10) */}
      <section className="rounded-[24px] border border-black/[0.08] bg-white p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <label className="relative flex items-center">
              <Search className="absolute left-3 h-3.5 w-3.5 text-[#585c58]" />
              <input
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search ID, name, phone, purpose (COL-09)…"
                className="w-64 rounded-full border border-black/15 bg-[#f7f7f5] py-1.5 pl-8 pr-3 text-xs"
              />
            </label>
            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-full border border-black/15 bg-[#f7f7f5] px-3 py-1.5 text-xs"
            >
              <option value="">All Statuses</option>
              <option value="DUE">Due</option>
              <option value="OVERDUE">Overdue (Unpaid Carry-Forward)</option>
              <option value="PARTIALLY_PAID">Partially Paid</option>
              <option value="PAID">Paid</option>
            </select>
            <select
              aria-label="Filter by frequency"
              value={freqFilter}
              onChange={(e) => setFreqFilter(e.target.value)}
              className="rounded-full border border-black/15 bg-[#f7f7f5] px-3 py-1.5 text-xs"
            >
              <option value="">All Frequencies</option>
              {FREQUENCIES.map((f) => (
                <option key={f.value} value={f.value}>
                  {f.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2 text-xs text-[#585c58]">
            <Filter className="h-3.5 w-3.5" />
            <span>Sort (COL-10):</span>
            {(["CODE", "NAME", "DUE"] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setSortBy(s)}
                className={`rounded-full px-2.5 py-1 text-[11px] font-medium ${
                  sortBy === s ? "bg-[#292f21] text-white" : "bg-[#f7f7f5] text-[#585c58]"
                }`}
              >
                {s === "CODE" ? "Unique ID" : s === "NAME" ? "Name" : "Highest Due"}
              </button>
            ))}
          </div>
        </div>

        {/* Spreadsheet-like Table (Desktop) & Clean Cards */}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-xs">
            <thead className="border-b border-black/10 text-[10.5px] uppercase tracking-[0.08em] text-[#585c58]">
              <tr>
                <th className="py-2.5 pr-3">Serial ID</th>
                <th className="py-2.5 pr-3">Payer &amp; Purpose</th>
                <th className="py-2.5 pr-3">Schedule</th>
                <th className="py-2.5 pr-3">Contact (Masked)</th>
                <th className="py-2.5 pr-3">Outstanding &amp; Carry-Forward (COL-06)</th>
                <th className="py-2.5 pr-3">Status</th>
                <th className="py-2.5">Actions (COL-03 Yes / No)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/[0.06]">
              {activeRows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-[#585c58]">
                    Add someone who needs to pay you. Use the form above to track custom payers, amounts, and schedules.
                  </td>
                </tr>
              ) : (
                activeRows.map((row) => {
                  const li = row.latestInstallment;
                  const isPaid = li?.status === "PAID";
                  return (
                    <tr key={row.id} className="hover:bg-[#f7f7f5]/80">
                      <td className="whitespace-nowrap py-3 pr-3 font-mono font-semibold text-[#485735]">{row.receivable_code}</td>
                      <td className="py-3 pr-3">
                        <div className="font-medium text-[#1e1e1c]">{row.payer_name}</div>
                        <div className="text-[11px] text-[#585c58]">{row.payment_purpose}</div>
                      </td>
                      <td className="py-3 pr-3 text-[#585c58]">
                        <div>{row.frequency ?? "MONTHLY"}</div>
                        <div className="text-[10.5px]">Due {li?.due_date ?? row.next_due_date ?? "-"}</div>
                      </td>
                      <td className="py-3 pr-3 text-[11px] text-[#585c58]">
                        {row.is_minor_or_student ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#f4fdf6] px-2 py-0.5 text-[10.5px] text-[#2f5d24]">
                            <ShieldAlert className="h-3 w-3" /> Guardian {row.phoneMasked}
                          </span>
                        ) : (
                          <span>{row.phoneMasked}</span>
                        )}
                      </td>
                      <td className="py-3 pr-3">
                        <div className="font-mono text-sm font-semibold text-[#1e1e1c]">
                          {formatInrPaise(li?.outstanding_amount_paise ?? "0")}
                        </div>
                        {!isPaid && row.carryForwardNextPaise && (
                          <div className="text-[10.5px] text-[#7a3e28]">
                            Unpaid → {formatInrPaise(row.carryForwardNextPaise)} next period
                          </div>
                        )}
                      </td>
                      <td className="py-3 pr-3">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-medium ${
                            isPaid
                              ? "bg-[#e6f3e0] text-[#292f21]"
                              : li?.status === "OVERDUE"
                                ? "bg-[#fdecec] text-[#8b2828]"
                                : "bg-[#f7f7f5] text-[#585c58]"
                          }`}
                        >
                          {li?.status ?? "SCHEDULED"}
                        </span>
                      </td>
                      <td className="py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {!isPaid && li && (
                            <>
                              <button
                                type="button"
                                onClick={() => void markYesReceived(row)}
                                className="inline-flex items-center gap-1 rounded-full bg-[#485735] px-3 py-1 text-[11px] font-semibold text-white hover:bg-[#292f21]"
                              >
                                <CheckCircle2 className="h-3 w-3" />
                                Yes
                              </button>
                              <button
                                type="button"
                                onClick={() => void markNoUnpaidAndSendSms(row)}
                                className="inline-flex items-center gap-1 rounded-full border border-[#8b2828]/35 bg-white px-3 py-1 text-[11px] font-semibold text-[#8b2828] hover:bg-[#fdecec]"
                              >
                                <XCircle className="h-3 w-3" />
                                No
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setPartialTarget(row);
                                  setPartialRupees("300");
                                }}
                                className="rounded-full border border-black/15 bg-white px-2.5 py-1 text-[10.5px] font-medium text-[#1e1e1c]"
                              >
                                Partial
                              </button>
                              <button
                                type="button"
                                onClick={() => setUpiPreviewRow(row)}
                                title="ADV-10 UPI Payment Link Preview"
                                className="inline-flex items-center gap-1 rounded-full border border-black/15 bg-white px-2.5 py-1 text-[10.5px] text-[#585c58] hover:text-[#1e1e1c]"
                              >
                                <QrCode className="h-3 w-3" />
                                UPI Link
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => void handleRemovePayer(row)}
                            title="Remove person (COL-08)"
                            aria-label={`Remove ${row.payer_name}`}
                            className="inline-flex items-center gap-1 rounded-full border border-black/10 bg-[#f7f7f5] px-2.5 py-1 text-[10.5px] text-[#585c58] hover:bg-red-50 hover:text-red-700"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Dispatched Pending Payment SMS Log (COL-05 / ADV-12) */}
      <section className="rounded-[24px] border border-black/[0.08] bg-white p-5 shadow-sm space-y-3">
        <div className="flex items-center gap-2">
          <MessageSquare className="h-4 w-4 text-[#485735]" />
          <h2 className="text-sm font-semibold text-[#1e1e1c]">
            COL-05 &amp; ADV-12 · Dispatched SMS &amp; Parent-Safe Reminder Log
          </h2>
        </div>
        {reminders.length === 0 ? (
          <p className="text-xs text-[#585c58]">
            Clicking No (not received) automatically dispatches a pending payment notice and records it here.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {reminders.slice(0, 6).map((rm) => (
              <div key={rm.id} className="rounded-xl border border-black/10 bg-[#f7f7f5] p-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <strong className="text-[#1e1e1c]">{rm.recipient_name}</strong>
                  <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-medium text-[#485735]">
                    {rm.recipient_type} · {rm.delivery_status}
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-[#585c58]">{rm.message_preview}</p>
                <p className="mt-1 font-mono text-[10px] text-[#686c68]">
                  To {rm.recipient_reference_masked} · {rm.sent_at?.slice(0, 16) || "Sent"}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Partial Payment Modal */}
      <ConfirmModalDialog
        open={Boolean(partialTarget)}
        title={`Record Partial Receipt — ${partialTarget?.payer_name ?? ""}`}
        onClose={() => setPartialTarget(null)}
      >
        {partialTarget && (
          <div className="space-y-4 text-xs">
            <p className="text-[#585c58]">
              Current outstanding balance:{" "}
              <strong className="font-mono text-[#1e1e1c]">
                {formatInrPaise(partialTarget.latestInstallment?.outstanding_amount_paise ?? "0")}
              </strong>
              . Remaining unpaid balance stays in outstanding and carries forward.
            </p>
            <div>
              <label htmlFor="part-rupees" className="block font-medium">
                Partial Amount Received (₹)
              </label>
              <input
                id="part-rupees"
                type="number"
                min="1"
                value={partialRupees}
                onChange={(e) => setPartialRupees(e.target.value)}
                className="mt-1 w-full rounded-xl border border-black/15 px-3 py-2 font-mono text-sm"
              />
            </div>
            <button
              type="button"
              onClick={async () => {
                await markYesReceived(partialTarget, parseDecimalRupeesToPaise(partialRupees).toString());
                setPartialTarget(null);
              }}
              className="w-full rounded-full bg-[#485735] py-2.5 font-semibold text-white hover:bg-[#292f21]"
            >
              Confirm Partial Receipt
            </button>
          </div>
        )}
      </ConfirmModalDialog>

      {/* ADV-10 UPI Payment Link Preview Modal (Model A Disclosure) */}
      <ConfirmModalDialog
        open={Boolean(upiPreviewRow)}
        title={`ADV-10 UPI Collect Link Preview — ${upiPreviewRow?.receivable_code ?? ""}`}
        onClose={() => setUpiPreviewRow(null)}
      >
        {upiPreviewRow && (
          <div className="space-y-3 text-xs">
            <div className="rounded-xl border border-[#485735]/20 bg-[#f4fdf6] p-3 text-[#292f21]">
              <strong>Model A Partner Boundary:</strong> Real UPI Auto-Mark &ldquo;Yes&rdquo; activates under Model B regulated payment aggregator webhooks. Shown below is the formatted collect deep-link template.
            </div>
            <div className="rounded-xl bg-[#f7f7f5] p-3 font-mono text-[11px] break-all text-[#1e1e1c]">
              upi://pay?pa=merchant@suresavings&amp;pn={encodeURIComponent(upiPreviewRow.payer_name)}&amp;am=
              {(Number(upiPreviewRow.latestInstallment?.outstanding_amount_paise ?? "0") / 100).toFixed(2)}&amp;cu=INR&amp;tn=
              {encodeURIComponent(upiPreviewRow.receivable_code)}
            </div>
            <div className="flex justify-end gap-2">
              <Link href="/app/reports" className="inline-flex items-center gap-1 text-[#485735] underline">
                View Export Archive <ExternalLink className="h-3 w-3" />
              </Link>
            </div>
          </div>
        )}
      </ConfirmModalDialog>
    </div>
  );
}
