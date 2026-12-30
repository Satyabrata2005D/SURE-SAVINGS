"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Bell, CheckCircle2, Clock, Repeat, XCircle } from "lucide-react";
import { formatInrPaise, parseDecimalRupeesToPaise } from "@/domain/money/money";
import { AssumptionsFooter, EmptyState, ErrorBanner, LoadingSkeleton } from "@/components/common/StateViews";

interface SubItem {
  id: string;
  displayName: string;
  chargeAmountPaise: string;
  frequency: "WEEKLY" | "MONTHLY" | "QUARTERLY" | "YEARLY";
  nextRenewalDate: string | null;
  status: "SUGGESTED" | "CONFIRMED" | "KEEP" | "REVIEW_LATER" | "REJECTED";
  selectedForSavings: boolean;
  usageFlag: "NORMAL" | "RARELY_USED";
  priceHikeFromPaise: string | null;
  overlapGroup: string | null;
  cancellationSteps: string | null;
  reminderDaysBefore: number | null;
  reviewReasons: string[];
}

interface SubPayload {
  totals: {
    monthlyEquivalentPaise: string;
    estimatedYearlyPaise: string;
    selectedAnnualSavingsPaise: string;
    activeCount: number;
  };
  subscriptions: SubItem[];
}

export default function SubscriptionsPage() {
  const [data, setData] = useState<SubPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [activeSheet, setActiveSheet] = useState<SubItem | null>(null);

  const [name, setName] = useState("");
  const [amountRupees, setAmountRupees] = useState("");
  const [frequency, setFrequency] = useState<"MONTHLY" | "YEARLY" | "QUARTERLY">("MONTHLY");
  const [renewalDate, setRenewalDate] = useState("");
  const [cancelSteps, setCancelSteps] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/subscriptions", { cache: "no-store" });
      const json = await res.json();
      if (!json.success) setError(json.error?.message || "Could not load subscriptions.");
      else setData(json.data);
    } catch {
      setError("Network error while loading subscriptions.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    const res = await fetch("/api/v1/subscriptions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "CREATE",
        displayName: name,
        chargeAmountPaise: parseDecimalRupeesToPaise(amountRupees).toString(),
        frequency,
        nextRenewalDate: renewalDate || undefined,
        status: "CONFIRMED",
        cancellationSteps: cancelSteps || undefined,
      }),
    });
    if ((await res.json()).success) {
      setName("");
      setAmountRupees("");
      setCancelSteps("");
      setFeedback("Subscription saved.");
      await load();
    }
  }

  async function updateSub(subId: string, patch: Record<string, unknown>, msg: string) {
    const res = await fetch("/api/v1/subscriptions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "UPDATE", subscriptionId: subId, ...patch }),
    });
    if ((await res.json()).success) {
      setFeedback(msg);
      await load();
      if (activeSheet?.id === subId && patch.status === "REJECTED") {
        setActiveSheet(null);
      }
    }
  }

  const activeSubs = (data?.subscriptions ?? []).filter((s) => s.status !== "REJECTED");
  const rejectedSubs = (data?.subscriptions ?? []).filter((s) => s.status === "REJECTED");

  return (
    <div className="space-y-6">
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#0e7490]">
          Recurring Charge Review · Never Cancels Automatically
        </p>
        <h1 className="mt-1 text-2xl font-normal tracking-[-0.02em] text-[#181b16] sm:text-3xl">
          Subscription Leak Detector
        </h1>
        <p className="mt-1 text-xs text-[#585c58]">
          Which recurring payments are worth reviewing before renewal?
        </p>
      </div>

      {error && <ErrorBanner message={error} onRetry={() => void load()} />}
      {feedback && (
        <div role="status" className="rounded-2xl border border-cyan-400/50 bg-cyan-50 px-4 py-3 text-xs text-cyan-950">
          {feedback}
        </div>
      )}

      {loading && !data ? (
        <LoadingSkeleton />
      ) : data && (
        <>
          {/* Deep Navy + Cyan Renewal Summary Panel */}
          <section className="rounded-[26px] bg-gradient-to-br from-[#0b172a] via-[#0f233f] to-[#0a192f] p-6 text-white shadow-md">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <p className="text-[11px] uppercase tracking-[0.12em] text-cyan-300">Monthly equivalent</p>
                <p className="mt-1 font-mono text-3xl font-semibold tabular-nums">
                  {formatInrPaise(data.totals.monthlyEquivalentPaise)}
                </p>
                <p className="mt-1 text-[11px] text-slate-300">{data.totals.activeCount} active service(s)</p>
              </div>
              <div>
                <p className="text-[11px] uppercase tracking-[0.12em] text-cyan-300">Estimated yearly cost</p>
                <p className="mt-1 font-mono text-3xl font-semibold tabular-nums">
                  {formatInrPaise(data.totals.estimatedYearlyPaise)}
                </p>
                <p className="mt-1 text-[11px] text-slate-300">Annualized from current prices</p>
              </div>
              <div className="rounded-2xl border border-cyan-400/35 bg-cyan-950/50 p-4">
                <p className="text-[11px] uppercase tracking-[0.12em] text-cyan-200">Possible annual savings</p>
                <p className="mt-1 font-mono text-2xl font-semibold text-cyan-300 tabular-nums">
                  {formatInrPaise(data.totals.selectedAnnualSavingsPaise)}
                </p>
                <p className="mt-1 text-[10.5px] text-slate-300">Counted ONLY for services you select below</p>
              </div>
            </div>
          </section>

          <section className="rounded-[24px] border border-black/[0.08] bg-white p-5 shadow-sm">
            <h2 className="text-sm font-semibold text-[#1e1e1c]">Add or confirm a subscription</h2>
            <form onSubmit={handleAdd} className="mt-3 grid grid-cols-1 gap-3 text-xs sm:grid-cols-5">
              <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Service name" className="min-h-[44px] rounded-xl border border-black/15 px-3" />
              <input type="number" step="0.01" min="1" required value={amountRupees} onChange={(e) => setAmountRupees(e.target.value)} placeholder="Amount (₹)" className="min-h-[44px] rounded-xl border border-black/15 px-3 font-mono" />
              <select value={frequency} onChange={(e) => setFrequency(e.target.value as typeof frequency)} className="min-h-[44px] rounded-xl border border-black/15 bg-white px-3">
                <option value="MONTHLY">Monthly</option>
                <option value="QUARTERLY">Quarterly</option>
                <option value="YEARLY">Yearly</option>
              </select>
              <input type="date" value={renewalDate} onChange={(e) => setRenewalDate(e.target.value)} className="min-h-[44px] rounded-xl border border-black/15 px-3" />
              <button type="submit" className="min-h-[44px] rounded-full bg-[#0f233f] font-semibold text-white">Save service</button>
              <input value={cancelSteps} onChange={(e) => setCancelSteps(e.target.value)} placeholder="Optional cancellation steps" className="min-h-[44px] rounded-xl border border-black/15 px-3 sm:col-span-5" />
            </form>
          </section>

          <section className="rounded-[24px] border border-black/[0.08] bg-white p-5 shadow-sm space-y-3">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-[#1e1e1c]">
              <Repeat className="h-4 w-4 text-[#0e7490]" aria-hidden="true" />
              Active &amp; Suggested Renewals
            </h2>
            {activeSubs.length === 0 ? (
              <EmptyState title="No recurring subscriptions found" description="Add a service above or post repeated merchant charges in Transactions." />
            ) : (
              activeSubs.map((s) => (
                <div key={s.id} className="rounded-2xl border border-slate-200 p-4 text-xs space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="flex items-center gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={s.selectedForSavings}
                        onChange={(e) =>
                          void updateSub(
                            s.id,
                            { selectedForSavings: e.target.checked },
                            e.target.checked
                              ? `Included ${s.displayName} in possible annual savings estimate.`
                              : `Removed ${s.displayName} from savings estimate.`,
                          )
                        }
                        className="h-4 w-4 accent-cyan-700"
                      />
                      <div>
                        <span className="text-sm font-semibold text-[#0f172a]">{s.displayName}</span>
                        <span className="ml-2 font-mono font-medium text-[#0e7490]">
                          {formatInrPaise(s.chargeAmountPaise)} / {s.frequency.toLowerCase()}
                        </span>
                      </div>
                    </label>
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10.5px] font-semibold text-slate-800">
                      {s.status.replace(/_/g, " ")}{s.nextRenewalDate ? ` · Next ${s.nextRenewalDate}` : ""}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#585c58]">
                    Review reason: {s.reviewReasons.join(" · ")}
                    {s.priceHikeFromPaise ? ` (was ${formatInrPaise(s.priceHikeFromPaise)})` : ""}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void updateSub(s.id, { status: "KEEP", selectedForSavings: false }, `Marked ${s.displayName} as Keep.`)}
                      className="inline-flex min-h-[38px] items-center gap-1 rounded-full bg-[#e9f5eb] px-3.5 font-semibold text-[#1f5c2d]"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> Keep
                    </button>
                    <button
                      type="button"
                      onClick={() => void updateSub(s.id, { status: "REVIEW_LATER" }, `Saved ${s.displayName} to Review later.`)}
                      className="inline-flex min-h-[38px] items-center gap-1 rounded-full bg-amber-100 px-3.5 font-semibold text-amber-950"
                    >
                      <Clock className="h-3.5 w-3.5" aria-hidden="true" /> Review later
                    </button>
                    <button
                      type="button"
                      onClick={() => void updateSub(s.id, { status: "REJECTED" }, `Removed ${s.displayName} from subscription totals. Original expenses remain in your ledger.`)}
                      className="inline-flex min-h-[38px] items-center gap-1 rounded-full border border-red-200 bg-white px-3.5 font-semibold text-red-800"
                    >
                      <XCircle className="h-3.5 w-3.5" aria-hidden="true" /> Not a subscription
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveSheet(s)}
                      className="min-h-[38px] rounded-full border border-cyan-700/30 bg-cyan-50 px-3.5 font-semibold text-cyan-950"
                    >
                      View cancellation steps
                    </button>
                    <button
                      type="button"
                      onClick={() => void updateSub(s.id, { reminderDaysBefore: 3 }, `Reminder set 3 days before ${s.displayName} renews.`)}
                      className="inline-flex min-h-[38px] items-center gap-1 rounded-full border border-black/15 px-3.5 font-semibold"
                    >
                      <Bell className="h-3.5 w-3.5" aria-hidden="true" /> Remind 3d before
                    </button>
                  </div>
                </div>
              ))
            )}

            {rejectedSubs.length > 0 && (
              <p className="pt-2 text-[11px] text-[#686c68]">
                {rejectedSubs.length} item(s) marked &ldquo;Not a subscription&rdquo; are excluded from totals while expenses stay in Transactions.
              </p>
            )}
          </section>

          {activeSheet && (
            <div className="rounded-2xl border border-cyan-600 bg-[#0b172a] p-5 text-white text-xs space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="font-semibold text-cyan-300">Cancellation checklist — {activeSheet.displayName}</h3>
                <button type="button" onClick={() => setActiveSheet(null)} className="underline">Close</button>
              </div>
              <p className="text-slate-200">
                {activeSheet.cancellationSteps ||
                  "Open the provider app/website → Account or Billing → Subscriptions → Cancel AutoPay / Renewal. Check your UPI Autopay mandate list too."}
              </p>
              <p className="text-[11px] text-cyan-200/80">
                Reminder: SURE SAVINGS never cancels subscriptions automatically.
              </p>
            </div>
          )}
        </>
      )}

      <AssumptionsFooter
        assumptions={[
          "Detections are suggestions you can confirm or reject — payment history alone cannot prove usage.",
          "Rent, electricity, EMIs, groceries, and frequent one-off purchases are excluded automatically.",
        ]}
      />
    </div>
  );
}
