"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  CalendarClock,
  Check,
  CheckCircle2,
  Download,
  Filter,
  MessageSquare,
  Plus,
  QrCode,
  Search,
  ShieldAlert,
  Sparkles,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import { ConfirmModalDialog } from "@/components/design-system/CorePrimitives";
import { formatInrPaise, parseDecimalRupeesToPaise } from "@/domain/money/money";

interface PaymentMini {
  amountPaise: string;
  paymentDate: string;
}

interface InstallmentRow {
  id: string;
  receivable_account_id: string;
  due_date: string;
  expected_payment_date?: string | null;
  client_group_label?: string | null;
  isOverdue?: boolean;
  isPartiallyPaid?: boolean;
  opening_outstanding_paise: string;
  scheduled_amount_paise: string;
  total_due_paise: string;
  amount_paid_cache_paise: string;
  approved_adjustment_cache_paise: string;
  outstanding_amount_paise: string;
  status: string;
  payments?: PaymentMini[];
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
  upcomingDueDate?: string | null;
  upcomingNextCycleDate?: string | null;
  upcomingBaseAmountPaise?: string;
  isRecurring?: boolean;
  archived_at: string | null;
  carryForwardNextPaise?: string;
  latestInstallment: InstallmentRow | null;
  previousInstallment?: InstallmentRow | null;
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

function getWindowLabel(isoDate: string | null | undefined, frequency: string | null): string | null {
  if (!isoDate || frequency !== "MONTHLY") return null;
  const parts = isoDate.split("-");
  if (parts.length !== 3) return null;
  const day = Number(parts[2]);
  if (Number.isNaN(day) || day > 10) return null;
  const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const mIdx = Math.max(0, Math.min(11, Number(parts[1]) - 1));
  return `Window: 1–10 ${monthNames[mIdx]}`;
}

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
    totalOverduePaise: "0",
    expectedThisWeekPaise: "0",
  });
  const [receivables, setReceivables] = useState<ReceivableAccountRow[]>([]);
  const [reminders, setReminders] = useState<ReminderRow[]>([]);
  const [feedback, setFeedback] = useState<{ kind: "ok" | "err"; msg: string } | null>(null);

  // Multi-select state for student / payer PDF export (e.g. 1..100)
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [rangeFrom, setRangeFrom] = useState("1");
  const [rangeTo, setRangeTo] = useState("");
  const [pdfBusy, setPdfBusy] = useState(false);

  // One-Time Payment Completed Pop-Up (Save vs Clear/Delete choice)
  const [oneTimeModal, setOneTimeModal] = useState<{
    receivableAccountId: string;
    receivableCode: string;
    payerName: string;
    amountPaise: string;
  } | null>(null);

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
      const validIds = new Set(
        (recRes.data.receivables as ReceivableAccountRow[])
          .filter((r) => !r.archived_at)
          .map((r) => r.id),
      );
      setSelectedIds((prev) => prev.filter((id) => validIds.has(id)));
    }
    if (goalsRes.success) {
      setGoalsList(goalsRes.data.goals);
    }
  }, [q, statusFilter, freqFilter]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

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

  const allSelected =
    activeRows.length > 0 && activeRows.every((r) => selectedIds.includes(r.id));

  function toggleRowSelection(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  }

  function toggleSelectAll() {
    if (allSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(activeRows.map((r) => r.id));
    }
  }

  function applyRangeSelection() {
    const startIdx = Math.max(1, Number(rangeFrom) || 1);
    const endIdx = Math.min(activeRows.length, Number(rangeTo) || activeRows.length);
    if (activeRows.length === 0 || startIdx > endIdx) {
      setFeedback({ kind: "err", msg: `Enter a valid range between 1 and ${activeRows.length}.` });
      return;
    }
    const picked = activeRows.slice(startIdx - 1, endIdx).map((r) => r.id);
    setSelectedIds(picked);
    setFeedback({
      kind: "ok",
      msg: `Selected ${picked.length} record(s) (#${startIdx} to #${endIdx}) for PDF export.`,
    });
  }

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

    if (res.data?.oneTimeCompleted) {
      setOneTimeModal({
        receivableAccountId: row.id,
        receivableCode: row.receivable_code,
        payerName: row.payer_name,
        amountPaise: paidPaise,
      });
      setFeedback({
        kind: "ok",
        msg: `One-time payment (${formatInrPaise(paidPaise)}) from ${row.payer_name} is completely cleared! Choose Save or Clear in the pop-up.`,
      });
    } else if (res.data?.nextInstallment) {
      setFeedback({
        kind: "ok",
        msg: `Payment done (✓ ${formatInrPaise(paidPaise)}) for ${row.payer_name}. Next upcoming payment automatically scheduled for ${res.data.nextInstallment.dueDate} (${formatInrPaise(res.data.nextInstallment.totalDuePaise)}).`,
      });
    } else {
      setFeedback({
        kind: "ok",
        msg: `Recorded payment (${formatInrPaise(paidPaise)}) received from ${row.payer_name} on ${todayIso}.`,
      });
    }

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

    const nextMsg = res.data?.nextInstallment
      ? ` Overdue amount added to next upcoming payment (${res.data.nextInstallment.dueDate}: ${formatInrPaise(res.data.nextInstallment.totalDuePaise)}).`
      : "";

    setFeedback({
      kind: "ok",
      msg: `Marked NO (✗ Unpaid) for ${row.payer_name}. Notice routed to ${
        res.data?.autoReminder?.recipient_type === "PARENT_OR_GUARDIAN"
          ? "Parent/Guardian (ADV-12)"
          : res.data?.autoReminder?.recipient_reference_masked ?? "registered phone"
      }.${nextMsg}`,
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

  async function handleRemovePayerById(accountId: string, name: string, code: string) {
    const res = await fetch("/api/v1/receivables", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "DELETE_RECEIVABLE",
        receivableAccountId: accountId,
      }),
    }).then((r) => r.json());
    if (res.success) {
      setSelectedIds((prev) => prev.filter((id) => id !== accountId));
      setFeedback({
        kind: "ok",
        msg: `Cleared & removed ${name} (${code}) from Money to Collect.`,
      });
      await loadData();
    }
  }

  async function handleExportSelectedPdf() {
    const idsToExport = selectedIds.length > 0 ? selectedIds : activeRows.map((r) => r.id);
    if (idsToExport.length === 0) {
      setFeedback({ kind: "err", msg: "No payers available to export." });
      return;
    }
    setPdfBusy(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/v1/receivables/report-pdf", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accountIds: idsToExport }),
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => null);
        setFeedback({ kind: "err", msg: errJson?.error?.message || "Could not export PDF." });
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `sure-savings-receivables-${todayIso}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setFeedback({
        kind: "ok",
        msg: `Exported PDF statement for ${idsToExport.length} selected student/payer record(s).`,
      });
    } finally {
      setPdfBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#485735]">
            CONTINUOUS RECURRING COLLECTION &amp; SELECTED PDF STATEMENT
          </p>
          <h1 className="mt-1 text-2xl font-normal tracking-[-0.02em] text-[#181b16] sm:text-3xl">
            Money to Collect — Money to Receive Ledger
          </h1>
          <p className="mt-1 text-xs text-[#585c58]">
            Recurring plans (Daily, Weekly, Monthly, etc.) automatically schedule the next upcoming payment until you delete the ID. Unpaid fees carry forward into the next payment.
          </p>
        </div>

        <button
          type="button"
          disabled={pdfBusy || activeRows.length === 0}
          onClick={() => void handleExportSelectedPdf()}
          className="inline-flex min-h-[42px] items-center gap-2 rounded-full bg-[#292f21] px-5 text-xs font-semibold text-white hover:bg-black disabled:opacity-50"
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          <span>
            {pdfBusy
              ? "Generating PDF..."
              : selectedIds.length > 0
                ? `Export Selected to PDF (${selectedIds.length})`
                : `Export All to PDF (${activeRows.length})`}
          </span>
        </button>
      </div>

      {/* Month-End Summary Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <div className="rounded-2xl border border-black/10 bg-white p-4 shadow-sm">
          <p className="text-[10.5px] uppercase tracking-[0.1em] text-[#585c58]">Active Payers / IDs</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-[#1e1e1c]">{summary.activePayersCount}</p>
        </div>
        <div className="rounded-2xl border border-[#485735]/20 bg-[#f4fdf6] p-4 shadow-sm">
          <p className="text-[10.5px] uppercase tracking-[0.1em] text-[#2f5d24]">Total Collected (✓ Paid)</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-[#292f21]">
            {formatInrPaise(summary.totalPaidPaise)}
          </p>
        </div>
        <div className="rounded-2xl border border-[#b43c3c]/20 bg-[#fdf7f7] p-4 shadow-sm">
          <p className="text-[10.5px] uppercase tracking-[0.1em] text-[#8b2828]">Overdue Amount</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-[#8b2828]">
            {formatInrPaise(summary.totalOverduePaise ?? "0")}
          </p>
        </div>
        <div className="rounded-2xl border border-amber-300/60 bg-amber-50 p-4 shadow-sm">
          <p className="text-[10.5px] uppercase tracking-[0.1em] text-amber-900">Expected This Week</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-amber-950">
            {formatInrPaise(summary.expectedThisWeekPaise ?? "0")}
          </p>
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

      {/* Add New Payer Form */}
      <section className="rounded-[24px] border border-black/[0.08] bg-white p-5 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-base font-medium text-[#1e1e1c]">
            <Plus className="h-4 w-4 text-[#485735]" />
            Add Person / Student (COL-01 &amp; COL-02)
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
              Payment Frequency *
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

      {/* Search, Filter, Range Select & Table */}
      <section className="rounded-[24px] border border-black/[0.08] bg-white p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <label className="relative flex items-center">
              <Search className="absolute left-3 h-3.5 w-3.5 text-[#585c58]" />
              <input
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search ID, name, phone, purpose…"
                className="w-60 rounded-full border border-black/15 bg-[#f7f7f5] py-1.5 pl-8 pr-3 text-xs"
              />
            </label>
            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-full border border-black/15 bg-[#f7f7f5] px-3 py-1.5 text-xs"
            >
              <option value="">All Statuses</option>
              <option value="DUE">Due / Upcoming</option>
              <option value="OVERDUE">Overdue (✗ Unpaid)</option>
              <option value="PARTIALLY_PAID">Partially Paid</option>
              <option value="PAID">Paid (✓ Done)</option>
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

          <div className="flex flex-wrap items-center gap-2 text-xs text-[#585c58]">
            <Filter className="h-3.5 w-3.5" />
            <span>Sort:</span>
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

        {/* Teacher Multi-Select Bar (Select 1 to 100 IDs for PDF Export) */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#485735]/20 bg-[#f6faf3] px-4 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={toggleSelectAll}
              className="rounded-full border border-black/15 bg-white px-3 py-1 text-[11px] font-semibold text-[#1e1e1c] hover:bg-[#ededd2]"
            >
              {allSelected ? "Unselect All" : `Select All (${activeRows.length})`}
            </button>
            {selectedIds.length > 0 && (
              <button
                type="button"
                onClick={() => setSelectedIds([])}
                className="text-[11px] text-[#585c58] underline"
              >
                Clear ({selectedIds.length})
              </button>
            )}
            <span className="text-[11px] text-[#585c58]">Select range (#):</span>
            <input
              type="number"
              min="1"
              max={Math.max(1, activeRows.length)}
              value={rangeFrom}
              onChange={(e) => setRangeFrom(e.target.value)}
              aria-label="Select range from"
              className="w-14 rounded-lg border border-black/15 bg-white px-2 py-1 text-center font-mono text-[11px]"
            />
            <span className="text-[11px] text-[#585c58]">to</span>
            <input
              type="number"
              min="1"
              max={Math.max(1, activeRows.length)}
              value={rangeTo}
              onChange={(e) => setRangeTo(e.target.value)}
              placeholder={String(activeRows.length || 100)}
              aria-label="Select range to"
              className="w-14 rounded-lg border border-black/15 bg-white px-2 py-1 text-center font-mono text-[11px]"
            />
            <button
              type="button"
              onClick={applyRangeSelection}
              className="rounded-full bg-[#485735] px-3 py-1 text-[11px] font-semibold text-white hover:bg-[#292f21]"
            >
              Apply
            </button>
          </div>
          <span className="text-[11px] font-medium text-[#292f21]">
            {selectedIds.length > 0
              ? `${selectedIds.length} ID(s) selected for PDF export`
              : "Tick individual IDs or select a range to export PDF"}
          </span>
        </div>

        {/* Continuous Collection Table with Previous Payment & Upcoming Payment Columns */}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] text-left text-xs">
            <thead className="border-b border-black/10 text-[10px] uppercase tracking-[0.08em] text-[#585c58]">
              <tr>
                <th className="py-2.5 pr-2 w-12">
                  <label className="inline-flex items-center gap-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={allSelected}
                      onChange={toggleSelectAll}
                      aria-label="Select all students or payers"
                      className="h-3.5 w-3.5 accent-[#485735]"
                    />
                    <span>#</span>
                  </label>
                </th>
                <th className="py-2.5 pr-3">Serial ID</th>
                <th className="py-2.5 pr-3">Payer &amp; Purpose</th>
                <th className="py-2.5 pr-3">Previous Payment</th>
                <th className="py-2.5 pr-3">Upcoming Payment</th>
                <th className="py-2.5 pr-3">Current Due</th>
                <th className="py-2.5 pr-3">Status</th>
                <th className="py-2.5">Actions (Yes / No)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/[0.06]">
              {activeRows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-6 text-center text-[#585c58]">
                    Add someone who needs to pay you. Use the form above to track custom payers, amounts, and schedules.
                  </td>
                </tr>
              ) : (
                activeRows.map((row, idx) => {
                  const li = row.latestInstallment;
                  const prev = row.previousInstallment;
                  const isPaid = li?.status === "PAID";
                  const isChecked = selectedIds.includes(row.id);
                  const openingOverdue = BigInt(li?.opening_outstanding_paise ?? "0");
                  const windowLabel = getWindowLabel(li?.due_date, row.frequency);
                  const prevPaidDate = prev?.payments?.[0]?.paymentDate ?? null;
                  const latestPaidDate = li?.payments?.[0]?.paymentDate ?? null;

                  return (
                    <tr
                      key={row.id}
                      className={isChecked ? "bg-[#f2f8ec]" : "hover:bg-[#f7f7f5]/80"}
                    >
                      <td className="py-3 pr-2 font-mono text-[11px] text-[#585c58]">
                        <label className="inline-flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => toggleRowSelection(row.id)}
                            aria-label={`Select ${row.receivable_code} ${row.payer_name}`}
                            className="h-3.5 w-3.5 accent-[#485735]"
                          />
                          <span>{idx + 1}</span>
                        </label>
                      </td>
                      <td className="whitespace-nowrap py-3 pr-3 font-mono font-semibold text-[#485735]">
                        <div>{row.receivable_code}</div>
                        <div className="font-sans text-[10px] font-normal text-[#686c68]">
                          {row.frequency ?? "MONTHLY"}
                        </div>
                      </td>
                      <td className="py-3 pr-3">
                        <div className="font-medium text-[#1e1e1c]">{row.payer_name}</div>
                        <div className="text-[11px] text-[#585c58]">{row.payment_purpose}</div>
                        <div className="mt-0.5 text-[10px] text-[#686c68]">
                          {row.is_minor_or_student ? (
                            <span className="inline-flex items-center gap-1 text-[#2f5d24]">
                              <ShieldAlert className="h-3 w-3" /> Guardian {row.phoneMasked}
                            </span>
                          ) : (
                            <span>{row.phoneMasked}</span>
                          )}
                        </div>
                      </td>

                      {/* Previous Payment Column: Tick + Base Amount (Paid) vs Cross + Overdue (Unpaid) */}
                      <td className="py-3 pr-3">
                        {prev ? (
                          prev.status === "PAID" ? (
                            <div className="space-y-0.5">
                              <span className="inline-flex items-center gap-1 rounded-full bg-[#e6f3e0] px-2 py-0.5 text-[10.5px] font-semibold text-[#295d22]">
                                <Check className="h-3 w-3" /> Done
                              </span>
                              <div className="font-mono text-[11px] font-semibold text-[#1e1e1c]">
                                {formatInrPaise(prev.scheduled_amount_paise)}
                              </div>
                              <div className="text-[10px] text-[#686c68]">
                                {prevPaidDate ? `Paid ${prevPaidDate}` : prev.due_date}
                              </div>
                            </div>
                          ) : (
                            <div className="space-y-0.5">
                              <span className="inline-flex items-center gap-1 rounded-full bg-[#fdecec] px-2 py-0.5 text-[10.5px] font-semibold text-[#8b2828]">
                                <X className="h-3 w-3" /> Unpaid
                              </span>
                              <div className="font-mono text-[11px] font-semibold text-[#8b2828]">
                                {formatInrPaise(prev.outstanding_amount_paise)}
                              </div>
                              <div className="text-[10px] text-[#7a3e28]">
                                {prev.due_date} · Added to next
                              </div>
                            </div>
                          )
                        ) : isPaid && li ? (
                          <div className="space-y-0.5">
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#e6f3e0] px-2 py-0.5 text-[10.5px] font-semibold text-[#295d22]">
                              <Check className="h-3 w-3" /> Done
                            </span>
                            <div className="font-mono text-[11px] font-semibold text-[#1e1e1c]">
                              {formatInrPaise(li.scheduled_amount_paise)}
                            </div>
                            <div className="text-[10px] text-[#686c68]">
                              {latestPaidDate ? `Paid ${latestPaidDate}` : li.due_date}
                            </div>
                          </div>
                        ) : (
                          <span className="text-[10.5px] text-[#686c68]">First cycle</span>
                        )}
                      </td>

                      {/* Upcoming Payment Column */}
                      <td className="py-3 pr-3">
                        {!row.isRecurring && isPaid ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#e6f3e0] px-2.5 py-0.5 text-[10.5px] font-semibold text-[#295d22]">
                            <Check className="h-3 w-3" /> Cleared (One-Time)
                          </span>
                        ) : (
                          <div className="space-y-0.5">
                            <div className="inline-flex items-center gap-1 font-medium text-[#1e1e1c]">
                              <CalendarClock className="h-3 w-3 text-[#485735]" />
                              <span>Due: {li?.due_date ?? row.upcomingDueDate ?? "-"}</span>
                            </div>
                            {li?.expected_payment_date && li.expected_payment_date !== li.due_date && (
                              <div className="text-[10px] font-semibold text-amber-800">
                                Expected: {li.expected_payment_date}
                              </div>
                            )}
                            <div className="flex flex-wrap gap-1 pt-0.5">
                              {li?.isOverdue && (
                                <span className="rounded-full bg-red-100 px-1.5 py-0.5 text-[9.5px] font-semibold text-red-800">
                                  Overdue
                                </span>
                              )}
                              {li?.isPartiallyPaid && (
                                <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[9.5px] font-semibold text-amber-900">
                                  Part-paid
                                </span>
                              )}
                            </div>
                            {li && BigInt(li.outstanding_amount_paise || "0") > 0n && (
                              <button
                                type="button"
                                onClick={async () => {
                                  const nextDate = window.prompt(
                                    `Update expected payment date for ${row.payer_name} (YYYY-MM-DD; contractual due date ${li.due_date} stays unchanged):`,
                                    li.expected_payment_date || li.due_date,
                                  );
                                  if (!nextDate || !/^\d{4}-\d{2}-\d{2}$/.test(nextDate)) return;
                                  const r = await fetch("/api/v1/receivables", {
                                    method: "POST",
                                    headers: { "Content-Type": "application/json" },
                                    body: JSON.stringify({
                                      action: "UPDATE_EXPECTED_DATE",
                                      installmentId: li.id,
                                      expectedPaymentDate: nextDate,
                                    }),
                                  });
                                  if ((await r.json()).success) {
                                    setFeedback({
                                      kind: "ok",
                                      msg: `Expected receipt moved to ${nextDate}. Contractual due date (${li.due_date}) unchanged.`,
                                    });
                                    await loadData();
                                  }
                                }}
                                className="text-[10px] font-medium text-[#485735] underline"
                              >
                                Update expected date
                              </button>
                            )}
                            {windowLabel && (
                              <div className="text-[10px] font-medium text-[#485735]">{windowLabel}</div>
                            )}
                            {row.isRecurring && row.upcomingNextCycleDate && (
                              <div className="text-[10px] text-[#686c68]">
                                After this: {row.upcomingNextCycleDate} ({formatInrPaise(row.upcomingBaseAmountPaise ?? "0")})
                              </div>
                            )}
                          </div>
                        )}
                      </td>

                      {/* Current Due (Base + any Overdue Carry-Forward) */}
                      <td className="py-3 pr-3">
                        <div className="font-mono text-sm font-semibold text-[#1e1e1c]">
                          {formatInrPaise(li?.outstanding_amount_paise ?? "0")}
                        </div>
                        {openingOverdue > 0n && !isPaid && (
                          <div className="text-[10px] font-medium text-[#8b2828]">
                            Base {formatInrPaise(li?.scheduled_amount_paise ?? "0")} + Overdue {formatInrPaise(openingOverdue.toString())}
                          </div>
                        )}
                        {!isPaid && openingOverdue === 0n && row.isRecurring && (
                          <div className="text-[10px] text-[#686c68]">
                            Regular fee (no overdue)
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
                                : li?.status === "PARTIALLY_PAID"
                                  ? "bg-[#ededd2] text-[#292f21]"
                                  : "bg-[#f0f4ee] text-[#2f5d24]"
                          }`}
                        >
                          {isPaid ? "PAID ✓" : li?.status === "DUE" ? "UPCOMING" : li?.status ?? "UPCOMING"}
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
                            onClick={() => void handleRemovePayerById(row.id, row.payer_name, row.receivable_code)}
                            title="Delete ID (stops future recurring cycles)"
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
            Clicking No (not received) automatically dispatches a pending payment notice and adds the unpaid amount to the next cycle.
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

      {/* One-Time Payment Completed Pop-Up (Save vs Clear) */}
      <ConfirmModalDialog
        open={Boolean(oneTimeModal)}
        title="One-Time Payment Cleared ✓"
        onClose={() => setOneTimeModal(null)}
      >
        {oneTimeModal && (
          <div className="space-y-4 text-xs">
            <div className="rounded-xl border border-[#485735]/25 bg-[#f4fdf6] p-3.5 text-[#292f21]">
              <p className="font-semibold">
                Payment of {formatInrPaise(oneTimeModal.amountPaise)} from {oneTimeModal.payerName} ({oneTimeModal.receivableCode}) is completely paid and cleared.
              </p>
              <p className="mt-1 text-[#585c58]">
                Because this is a one-time payment, there is no next payment due. Do you want to save this record in your history or clear/delete it?
              </p>
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  const m = oneTimeModal;
                  setOneTimeModal(null);
                  void handleRemovePayerById(m.receivableAccountId, m.payerName, m.receivableCode);
                }}
                className="rounded-full border border-[#8b2828]/35 bg-white px-4 py-2 font-semibold text-[#8b2828] hover:bg-[#fdecec]"
              >
                Clear &amp; Delete Data
              </button>
              <button
                type="button"
                onClick={() => {
                  const m = oneTimeModal;
                  setOneTimeModal(null);
                  setFeedback({
                    kind: "ok",
                    msg: `Saved ${m.payerName} (${m.receivableCode}) as Cleared (✓ Done) in your history for PDF export.`,
                  });
                }}
                className="rounded-full bg-[#292f21] px-5 py-2 font-semibold text-white hover:bg-black"
              >
                Save Record
              </button>
            </div>
          </div>
        )}
      </ConfirmModalDialog>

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
              <button
                type="button"
                onClick={() => setUpiPreviewRow(null)}
                className="text-xs font-medium text-[#485735] underline"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </ConfirmModalDialog>
    </div>
  );
}
