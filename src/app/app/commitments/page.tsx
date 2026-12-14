"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  HeartPulse,
  Lock,
  ShieldCheck,
  Unlock,
} from "lucide-react";
import { formatInrPaise, parseDecimalRupeesToPaise } from "@/domain/money/money";

interface CommitmentItem {
  id: string;
  goal_id: string;
  goal_name: string;
  commitment_name: string;
  commitment_status: string;
  maturity_date: string | null;
  cooling_off_seconds: number;
  bill_release_enabled: boolean;
}

interface WithdrawalItem {
  id: string;
  request_reference: string;
  requested_amount_paise: string;
  reason: string;
  is_medical_emergency: boolean;
  status: string;
  declined_persuasion_call: boolean;
  approval_count: number;
  submitted_at: string;
  sla_deadline_at: string;
}

interface BillInstruction {
  id: string;
  bill_description: string;
  due_date: string;
  maximum_amount_paise: string;
  status: string;
}

interface PreviewResult {
  currentProtectedPaise: string;
  requestedPaise: string;
  remainingProtectedPaise: string;
  priorDailyTargetPaise: string;
  revisedTargetRequiredDailyPaise: string;
  revisedDaysAtAffordablePace: number;
  coolingOffRequiredSeconds: number;
  expeditedEmergencyRoute: boolean;
  canProceed: boolean;
  rejectionReason?: string;
}

export default function ProtectedCommitmentsPage() {
  const todayIso = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());

  const [lockedPaise, setLockedPaise] = useState("0");
  const [commitments, setCommitments] = useState<CommitmentItem[]>([]);
  const [bills, setBills] = useState<BillInstruction[]>([]);
  const [withdrawals, setWithdrawals] = useState<WithdrawalItem[]>([]);
  const [feedback, setFeedback] = useState<{ kind: "ok" | "err"; msg: string } | null>(null);

  // Unlock request form
  const [selectedCommitmentId, setSelectedCommitmentId] = useState("");
  const [requestedRupees, setRequestedRupees] = useState("");
  const [reason, setReason] = useState("");
  const [isMedicalEmergency, setIsMedicalEmergency] = useState(false);
  const [declinePersuasionCall, setDeclinePersuasionCall] = useState(false);
  const [preview, setPreview] = useState<PreviewResult | null>(null);

  // ADV-01 Bill-date auto-release form
  const [billDesc, setBillDesc] = useState("");
  const [billDue, setBillDue] = useState(todayIso);
  const [billRupees, setBillRupees] = useState("");

  // ADV-07 Customer OTP confirm state
  const [otpChallengeByWdr, setOtpChallengeByWdr] = useState<Record<string, { challengeId: string; code: string }>>({});

  const loadAll = useCallback(async () => {
    const res = await fetch("/api/v1/commitments", { cache: "no-store" }).then((r) => r.json());
    if (res.success) {
      setLockedPaise(res.data.lockedCommitmentBalancePaise);
      setCommitments(res.data.commitments);
      setBills(res.data.billInstructions);
      setWithdrawals(res.data.withdrawals);
      if (res.data.commitments[0] && !selectedCommitmentId) {
        setSelectedCommitmentId(res.data.commitments[0].id);
      }
    }
  }, [selectedCommitmentId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  async function handlePreviewUnlock() {
    setFeedback(null);
    if (!selectedCommitmentId) {
      setFeedback({ kind: "err", msg: "Create or select a protected commitment first." });
      return;
    }
    const reqPaise = requestedRupees.trim()
      ? parseDecimalRupeesToPaise(requestedRupees)
      : BigInt(lockedPaise) > 0n
        ? 100n
        : 100n;
    const res = await fetch("/api/v1/commitments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "PREVIEW_UNLOCK",
        commitmentId: selectedCommitmentId,
        requestedAmountPaise: reqPaise.toString(),
        isMedicalEmergency,
      }),
    }).then((r) => r.json());

    if (!res.success) {
      setFeedback({ kind: "err", msg: res.error?.message || "Could not preview unlock." });
      return;
    }
    setPreview(res.data.preview);
  }

  async function handleSubmitWithdrawal(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    if (!selectedCommitmentId) return;

    const res = await fetch("/api/v1/commitments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "SUBMIT_WITHDRAWAL",
        commitmentId: selectedCommitmentId,
        requestedAmountPaise: parseDecimalRupeesToPaise(requestedRupees).toString(),
        reason,
        isMedicalEmergency,
        declinedPersuasionCall: declinePersuasionCall,
      }),
    }).then((r) => r.json());

    if (!res.success) {
      setFeedback({ kind: "err", msg: res.error?.message || "Withdrawal submission failed." });
      return;
    }
    setFeedback({
      kind: "ok",
      msg: `Submitted unlock request ${res.data.request_reference} (Status: ${res.data.status}). Now awaiting Admin review (ADM-05).`,
    });
    await loadAll();
  }

  async function handleCreateBillInstruction(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedCommitmentId) return;
    setFeedback(null);
    const res = await fetch("/api/v1/commitments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "CREATE_BILL_INSTRUCTION",
        commitmentId: selectedCommitmentId,
        billDescription: billDesc,
        payeeReferenceToken: `BILL-${Date.now().toString().slice(-6)}`,
        dueDate: billDue,
        maximumAmountPaise: parseDecimalRupeesToPaise(billRupees).toString(),
      }),
    }).then((r) => r.json());

    if (res.success) {
      setFeedback({ kind: "ok", msg: `Scheduled bill-date release (ADV-01) for ${billDesc}.` });
      await loadAll();
    }
  }

  async function sendReleaseOtp(withdrawalId: string) {
    const res = await fetch("/api/v1/commitments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "SEND_WITHDRAWAL_OTP", withdrawalId }),
    }).then((r) => r.json());
    if (res.success) {
      setOtpChallengeByWdr((prev) => ({
        ...prev,
        [withdrawalId]: { challengeId: res.data.challengeId, code: res.data.sandboxDemoOtp || "" },
      }));
    }
  }

  async function confirmReleaseOtp(withdrawalId: string) {
    const entry = otpChallengeByWdr[withdrawalId];
    if (!entry) return;
    const res = await fetch("/api/v1/commitments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "CONFIRM_WITHDRAWAL_OTP",
        withdrawalId,
        challengeId: entry.challengeId,
        otpCode: entry.code,
      }),
    }).then((r) => r.json());
    if (!res.success) {
      setFeedback({ kind: "err", msg: res.error?.message || "OTP release failed." });
      return;
    }
    setFeedback({ kind: "ok", msg: "Dual-approved funds released to your verified own bank account (ADV-07)." });
    await loadAll();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#485735]">
            LOCK-01 TO LOCK-06 · ADV-01, ADV-05, ADV-06, ADV-07 &amp; Q-05
          </p>
          <h1 className="mt-1 text-2xl font-normal tracking-[-0.02em] text-[#181b16] sm:text-3xl">
            Protected Goal Commitments &amp; Safe Unlock
          </h1>
        </div>
        <div className="rounded-2xl bg-[#292f21] px-5 py-3 text-white">
          <span className="block text-[10px] uppercase tracking-[0.14em] text-[#a9b77f]">Locked Goal Balance</span>
          <span className="font-mono text-xl font-semibold tabular-nums">{formatInrPaise(lockedPaise)}</span>
        </div>
      </div>

      {/* LOCK-06 Warning + Unlocked Emergency Redirect */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#b43c3c]/25 bg-[#fdf8f6] px-5 py-3.5 text-xs">
        <div className="flex items-start gap-2.5 text-[#5c2121]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#8b2828]" />
          <div>
            <strong>LOCK-02 &amp; LOCK-06 Notice:</strong> Goal money cannot be withdrawn unilaterally before goal completion — early unlock breaks your goal target. Need instant cash for daily hiccups without touching this lock? Use your separate{" "}
            <Link href="/app/emergency" className="font-semibold underline">
              Unlocked Emergency Fund
            </Link>
            .
          </div>
        </div>
        <Link
          href="/app/emergency"
          className="inline-flex items-center gap-1.5 rounded-full bg-white border border-[#485735]/30 px-4 py-1.5 font-medium text-[#292f21]"
        >
          <HeartPulse className="h-3.5 w-3.5 text-[#485735]" />
          Open Emergency Reserve
        </Link>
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

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Unlock Impact Preview + Submit Request */}
        <section className="lg:col-span-7 rounded-[24px] border border-black/[0.08] bg-white p-5 shadow-sm sm:p-6 space-y-4">
          <h2 className="flex items-center gap-2 text-base font-medium text-[#1e1e1c]">
            <Unlock className="h-4 w-4 text-[#485735]" />
            Think Before Unlock (ADV-05), Partial Unlock (ADV-06) &amp; Customer Care Request (LOCK-03)
          </h2>

          <form onSubmit={handleSubmitWithdrawal} className="space-y-3.5 text-xs">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="com-sel" className="block font-medium">
                  Protected Commitment
                </label>
                <select
                  id="com-sel"
                  value={selectedCommitmentId}
                  onChange={(e) => setSelectedCommitmentId(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-black/15 bg-[#fcfdfd] px-3 py-2"
                >
                  {commitments.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.commitment_name} ({c.goal_name})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="com-amt" className="block font-medium">
                  ADV-06 Partial Unlock Amount (₹)
                </label>
                <input
                  id="com-amt"
                  type="number"
                  min="1"
                  required
                  value={requestedRupees}
                  onChange={(e) => setRequestedRupees(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-black/15 bg-[#fcfdfd] px-3 py-2 font-mono"
                />
              </div>
            </div>

            <div>
              <label htmlFor="com-reason" className="block font-medium">
                Emergency / Unlock Reason (LOCK-03)
              </label>
              <input
                id="com-reason"
                required
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="mt-1 w-full rounded-xl border border-black/15 bg-[#fcfdfd] px-3 py-2"
              />
            </div>

            <div className="flex flex-col gap-2 rounded-2xl border border-black/10 bg-[#f7f7f5] p-3.5">
              <label className="flex items-center gap-2 font-medium text-[#1e1e1c]">
                <input
                  type="checkbox"
                  checked={isMedicalEmergency}
                  onChange={(e) => setIsMedicalEmergency(e.target.checked)}
                  className="h-4 w-4 accent-[#8b2828]"
                />
                <span>ADV-05 Medical Emergency (skips cooling-off wait)</span>
              </label>
              <label className="flex items-center gap-2 text-[#585c58]">
                <input
                  type="checkbox"
                  checked={declinePersuasionCall}
                  onChange={(e) => setDeclinePersuasionCall(e.target.checked)}
                  className="h-4 w-4 accent-[#485735]"
                />
                <span>Q-05 · Decline Customer Care persuasion call and enforce fixed review SLA</span>
              </label>
            </div>

            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={() => void handlePreviewUnlock()}
                className="rounded-full border border-[#485735] bg-[#f4fdf6] px-4 py-2 font-semibold text-[#292f21] hover:bg-[#ededd2]"
              >
                1. Preview Target &amp; SLA Impact
              </button>
              <button
                type="submit"
                className="rounded-full bg-[#1e1e1c] px-5 py-2 font-semibold text-white hover:bg-[#292f21]"
              >
                2. Submit for Admin Unlock (LOCK-05)
              </button>
            </div>
          </form>

          {preview && (
            <div className="rounded-2xl border border-[#485735]/30 bg-[#f7f9f5] p-4 text-xs space-y-2">
              <div className="flex items-center justify-between font-semibold text-[#1e1e1c]">
                <span>ADV-05 / ADV-06 Impact Preview</span>
                <span>{preview.expeditedEmergencyRoute ? "Expedited Medical Route" : `Cooling: ${Math.round(preview.coolingOffRequiredSeconds / 3600)}h`}</span>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <div>
                  <span className="text-[#585c58]">Partial Release</span>
                  <p className="font-mono font-semibold text-[#1e1e1c]">{formatInrPaise(preview.requestedPaise)}</p>
                </div>
                <div>
                  <span className="text-[#585c58]">Remaining Protected</span>
                  <p className="font-mono font-semibold text-[#485735]">{formatInrPaise(preview.remainingProtectedPaise)}</p>
                </div>
                <div>
                  <span className="text-[#585c58]">New Daily Target</span>
                  <p className="font-mono font-semibold text-[#1e1e1c]">{formatInrPaise(preview.revisedTargetRequiredDailyPaise)}/d</p>
                </div>
              </div>
              {!preview.canProceed && preview.rejectionReason && (
                <p className="text-red-700">{preview.rejectionReason}</p>
              )}
            </div>
          )}
        </section>

        {/* ADV-01 Bill-Date Auto Release + Request Tracker */}
        <div className="lg:col-span-5 space-y-5">
          <section className="rounded-[24px] border border-black/[0.08] bg-white p-5 shadow-sm space-y-3 text-xs">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-[#1e1e1c]">
              <CalendarClock className="h-4 w-4 text-[#485735]" />
              ADV-01 · Bill-Date Direct Release (Rent &amp; Medicine)
            </h2>
            <p className="text-[#585c58]">
              Schedule rent, electricity, or medical bills so funded amounts release automatically on due date without calling support (Q-03).
            </p>
            <form onSubmit={handleCreateBillInstruction} className="space-y-2.5">
              <input
                value={billDesc}
                onChange={(e) => setBillDesc(e.target.value)}
                required
                placeholder="Bill description"
                className="w-full rounded-xl border border-black/15 px-3 py-2"
              />
              <div className="flex gap-2">
                <input
                  type="date"
                  value={billDue}
                  onChange={(e) => setBillDue(e.target.value)}
                  className="flex-1 rounded-xl border border-black/15 px-3 py-2"
                />
                <input
                  type="number"
                  min="1"
                  value={billRupees}
                  onChange={(e) => setBillRupees(e.target.value)}
                  className="w-28 rounded-xl border border-black/15 px-3 py-2 font-mono"
                />
              </div>
              <button
                type="submit"
                className="w-full rounded-full bg-[#485735] py-2 font-semibold text-white hover:bg-[#292f21]"
              >
                Schedule Bill-Date Release
              </button>
            </form>
            {bills.length > 0 && (
              <div className="space-y-1.5 border-t border-black/10 pt-2.5">
                {bills.slice(0, 3).map((b) => (
                  <div key={b.id} className="flex justify-between text-[11px]">
                    <span>{b.bill_description} ({b.due_date})</span>
                    <span className="font-mono font-medium">{formatInrPaise(b.maximum_amount_paise)}</span>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Active Withdrawal Requests + OTP Final Release (ADV-07) */}
          <section className="rounded-[24px] border border-black/[0.08] bg-white p-5 shadow-sm space-y-3 text-xs">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-[#1e1e1c]">
              <Lock className="h-4 w-4 text-[#485735]" />
              Unlock Requests &amp; Own-Bank OTP Release (ADV-07)
            </h2>
            {withdrawals.length === 0 ? (
              <p className="text-[#585c58]">No unlock requests submitted yet.</p>
            ) : (
              <div className="space-y-2.5">
                {withdrawals.map((w) => (
                  <div key={w.id} className="rounded-xl border border-black/10 bg-[#f7f7f5] p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-semibold">{w.request_reference}</span>
                      <span className="rounded-full bg-white px-2.5 py-0.5 text-[10px] font-semibold text-[#292f21]">
                        {w.status} ({w.approval_count}/2 admins)
                      </span>
                    </div>
                    <p>
                      Amount: <strong className="font-mono">{formatInrPaise(w.requested_amount_paise)}</strong> — {w.reason}
                    </p>
                    {w.status === "APPROVED" && (
                      <div className="space-y-2 border-t border-black/10 pt-2">
                        <p className="flex items-center gap-1 text-[#2f5d24] font-medium">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          ADM-06 Notification: Dual approval complete! Confirm OTP to release to your verified bank account.
                        </p>
                        {!otpChallengeByWdr[w.id] ? (
                          <button
                            type="button"
                            onClick={() => void sendReleaseOtp(w.id)}
                            className="rounded-full bg-[#292f21] px-4 py-1.5 font-semibold text-white"
                          >
                            Send Withdrawal OTP
                          </button>
                        ) : (
                          <div className="flex gap-2">
                            <input
                              value={otpChallengeByWdr[w.id].code}
                              onChange={(e) =>
                                setOtpChallengeByWdr((prev) => ({
                                  ...prev,
                                  [w.id]: { ...prev[w.id], code: e.target.value },
                                }))
                              }
                              className="w-28 rounded-lg border border-black/15 bg-white px-2 py-1 font-mono"
                            />
                            <button
                              type="button"
                              onClick={() => void confirmReleaseOtp(w.id)}
                              className="rounded-full bg-[#485735] px-4 py-1 font-semibold text-white"
                            >
                              Confirm OTP &amp; Release
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                    {w.status === "COMPLETED" && (
                      <p className="flex items-center gap-1 text-[#485735]">
                        <ShieldCheck className="h-3.5 w-3.5" /> Released safely to own bank account.
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
