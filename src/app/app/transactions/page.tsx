"use client";

import React, { useCallback, useEffect, useState } from "react";
import { CheckCircle2, RotateCcw } from "lucide-react";
import { formatInrPaise, parseDecimalRupeesToPaise } from "@/domain/money/money";
import { AssumptionsFooter, EmptyState, ErrorBanner, LoadingSkeleton } from "@/components/common/StateViews";

interface TxItem {
  id: string;
  localDate: string;
  transactionType: string;
  amountPaise: string;
  category: string;
  merchantRaw: string | null;
  accountLabel: string;
  status: string;
  notes: string | null;
  receivablePaymentId: string | null;
  earningEntryId: string | null;
  billId: string | null;
  reversesTransactionId: string | null;
}

interface TxPayload {
  istToday: string;
  openingCashPaise: string | null;
  availableCashPaise: string;
  summary: {
    incomeReceiptsPaise: string;
    grossExpensesPaise: string;
    refundsPaise: string;
    netExpensesPaise: string;
    savingsTransfersPaise: string;
  };
  transactions: TxItem[];
}

const TX_TYPES = ["INCOME_RECEIPT", "EXPENSE", "REFUND", "SAVINGS_TRANSFER", "BILL_PAYMENT"] as const;

export default function TransactionsPage() {
  const [data, setData] = useState<TxPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const todayFallback = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  const [txType, setTxType] = useState<(typeof TX_TYPES)[number]>("EXPENSE");
  const [amountRupees, setAmountRupees] = useState("");
  const [category, setCategory] = useState("Food");
  const [merchant, setMerchant] = useState("");
  const [accountLabel, setAccountLabel] = useState("Primary Bank");
  const [localDate, setLocalDate] = useState(todayFallback);
  const [openingRupees, setOpeningRupees] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/transactions", { cache: "no-store" });
      const json = await res.json();
      if (!json.success) setError(json.error?.message || "Failed to load transactions.");
      else {
        setData(json.data);
        if (json.data.openingCashPaise !== null && !openingRupees) {
          setOpeningRupees(String(Number(BigInt(json.data.openingCashPaise) / 100n)));
        }
      }
    } catch {
      setError("Network error while loading transactions.");
    } finally {
      setLoading(false);
    }
  }, [openingRupees]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleAddTx(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setError(null);
    try {
      const res = await fetch("/api/v1/transactions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "CREATE",
          localDate,
          transactionType: txType,
          amountPaise: parseDecimalRupeesToPaise(amountRupees).toString(),
          category,
          merchantRaw: merchant || category,
          accountLabel,
        }),
      });
      const json = await res.json();
      if (!json.success) {
        setError(json.error?.message || "Failed to save transaction.");
        return;
      }
      setAmountRupees("");
      setMerchant("");
      setFeedback("Transaction posted to shared history. Forecasts and daily suggestion refreshed.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid amount.");
    }
  }

  async function handleSetOpeningCash(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/v1/transactions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "SET_OPENING_CASH",
        unallocatedCashPaise: parseDecimalRupeesToPaise(openingRupees || "0").toString(),
      }),
    });
    const json = await res.json();
    if (json.success) {
      setFeedback(`Opening accessible cash updated. Daily suggestion: ${formatInrPaise(json.data.suggestedDailyPaise)}/day.`);
      await load();
    }
  }

  async function handleConfirmZeroSpend() {
    const res = await fetch("/api/v1/transactions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "MARK_DAY_STATE",
        localDate,
        zeroSpendConfirmed: true,
        recordsComplete: true,
      }),
    });
    if ((await res.json()).success) {
      setFeedback(`Confirmed ₹0 spending & complete records for ${localDate}.`);
    }
  }

  async function handleReverse(id: string) {
    const res = await fetch("/api/v1/transactions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "REVERSE", transactionId: id, reason: "User correction" }),
    });
    if ((await res.json()).success) {
      setFeedback("Entry reversed cleanly and excluded from active totals.");
      await load();
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#485735]">
          Single Shared Ledger · Count Every Event Once
        </p>
        <h1 className="mt-1 text-2xl font-normal tracking-[-0.02em] text-[#181b16] sm:text-3xl">
          Transactions History
        </h1>
      </div>

      {error && <ErrorBanner message={error} onRetry={() => void load()} />}
      {feedback && (
        <div role="status" className="rounded-2xl border border-[#485735]/30 bg-[#f4fdf6] px-4 py-3 text-xs text-[#292f21]">
          {feedback}
        </div>
      )}

      {loading && !data ? (
        <LoadingSkeleton />
      ) : data && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <div className="rounded-2xl border border-[#485735]/25 bg-[#f4fdf6] p-4">
              <p className="text-[10.5px] uppercase text-[#485735]">Available cash</p>
              <p className="mt-1 font-mono text-xl font-semibold text-[#1e1e1c]">{formatInrPaise(data.availableCashPaise)}</p>
            </div>
            <div className="rounded-2xl border border-black/[0.08] bg-white p-4">
              <p className="text-[10.5px] uppercase text-[#686c68]">Cash received</p>
              <p className="mt-1 font-mono text-xl font-semibold text-[#292f21]">{formatInrPaise(data.summary.incomeReceiptsPaise)}</p>
            </div>
            <div className="rounded-2xl border border-black/[0.08] bg-white p-4">
              <p className="text-[10.5px] uppercase text-[#686c68]">Net expenses</p>
              <p className="mt-1 font-mono text-xl font-semibold text-[#9a3412]">{formatInrPaise(data.summary.netExpensesPaise)}</p>
            </div>
            <div className="rounded-2xl border border-black/[0.08] bg-white p-4">
              <p className="text-[10.5px] uppercase text-[#686c68]">Refunds</p>
              <p className="mt-1 font-mono text-xl font-semibold text-[#15803d]">{formatInrPaise(data.summary.refundsPaise)}</p>
            </div>
            <div className="rounded-2xl border border-black/[0.08] bg-white p-4">
              <p className="text-[10.5px] uppercase text-[#686c68]">Savings transfers</p>
              <p className="mt-1 font-mono text-xl font-semibold text-[#4c1d95]">{formatInrPaise(data.summary.savingsTransfersPaise)}</p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <section className="rounded-[24px] border border-black/[0.08] bg-white p-5 shadow-sm lg:col-span-2">
              <h2 className="text-sm font-semibold text-[#1e1e1c]">Post a transaction</h2>
              <form onSubmit={handleAddTx} className="mt-3 grid grid-cols-1 gap-3 text-xs sm:grid-cols-3">
                <label>
                  <span>Type</span>
                  <select
                    value={txType}
                    onChange={(e) => setTxType(e.target.value as (typeof TX_TYPES)[number])}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-black/15 bg-white px-3"
                  >
                    {TX_TYPES.map((t) => (
                      <option key={t} value={t}>{t.replace(/_/g, " ")}</option>
                    ))}
                  </select>
                </label>
                <label>
                  <span>Amount (₹)</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={amountRupees}
                    onChange={(e) => setAmountRupees(e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-black/15 px-3 font-mono"
                  />
                </label>
                <label>
                  <span>Local date</span>
                  <input
                    type="date"
                    required
                    value={localDate}
                    onChange={(e) => setLocalDate(e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-black/15 px-3"
                  />
                </label>
                <label>
                  <span>Category</span>
                  <input
                    required
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-black/15 px-3"
                  />
                </label>
                <label>
                  <span>Merchant / note</span>
                  <input
                    value={merchant}
                    onChange={(e) => setMerchant(e.target.value)}
                    placeholder="e.g. Local Tiffin"
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-black/15 px-3"
                  />
                </label>
                <label>
                  <span>Account</span>
                  <input
                    value={accountLabel}
                    onChange={(e) => setAccountLabel(e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-black/15 px-3"
                  />
                </label>
                <div className="sm:col-span-3 flex flex-wrap gap-2">
                  <button type="submit" className="min-h-[44px] rounded-full bg-[#1e1e1c] px-5 font-semibold text-white">
                    Post entry
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleConfirmZeroSpend()}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-black/15 bg-[#f7f8f5] px-4 font-semibold text-[#292f21]"
                  >
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    Confirm ₹0 spend ({localDate})
                  </button>
                </div>
              </form>
            </section>

            <section className="rounded-[24px] border border-black/[0.08] bg-white p-5 shadow-sm">
              <h2 className="text-sm font-semibold text-[#1e1e1c]">Opening accessible cash</h2>
              <p className="mt-1 text-[11px] text-[#585c58]">
                Baseline cash before transactions in this ledger.
              </p>
              <form onSubmit={handleSetOpeningCash} className="mt-3 space-y-3 text-xs">
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={openingRupees}
                  onChange={(e) => setOpeningRupees(e.target.value)}
                  placeholder="Enter starting cash (₹)"
                  className="min-h-[44px] w-full rounded-xl border border-black/15 px-3 font-mono"
                />
                <button type="submit" className="min-h-[44px] w-full rounded-full bg-[#485735] font-semibold text-white">
                  Update opening cash
                </button>
              </form>
            </section>
          </div>

          <section className="rounded-[24px] border border-black/[0.08] bg-white p-5 shadow-sm">
            <h2 className="text-sm font-semibold text-[#1e1e1c]">Entries ({data.transactions.length})</h2>
            {data.transactions.length === 0 ? (
              <div className="mt-3">
                <EmptyState title="No transactions yet" description="Post an entry above or load clearly-labelled sample data from the Dashboard." />
              </div>
            ) : (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-black/10 text-[11px] uppercase text-[#686c68]">
                      <th className="py-2 pr-3">Date</th>
                      <th className="py-2 pr-3">Type</th>
                      <th className="py-2 pr-3">Category / Merchant</th>
                      <th className="py-2 pr-3">Links</th>
                      <th className="py-2 pr-3 text-right">Amount</th>
                      <th className="py-2 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.transactions.map((t) => (
                      <tr key={t.id} className={`border-b border-black/5 ${t.status === "REVERSED" ? "opacity-50 line-through" : ""}`}>
                        <td className="py-2.5 pr-3 font-mono">{t.localDate}</td>
                        <td className="py-2.5 pr-3">{t.transactionType.replace(/_/g, " ")}</td>
                        <td className="py-2.5 pr-3">
                          <strong>{t.category}</strong>
                          {t.merchantRaw && t.merchantRaw !== t.category ? ` · ${t.merchantRaw}` : ""}
                        </td>
                        <td className="py-2.5 pr-3 text-[10.5px] text-[#485735]">
                          {t.receivablePaymentId && "Invoice receipt "}
                          {t.earningEntryId && "Earning "}
                          {t.billId && "Bill "}
                          {t.reversesTransactionId && "Reversal "}
                          {!t.receivablePaymentId && !t.earningEntryId && !t.billId && !t.reversesTransactionId && t.accountLabel}
                        </td>
                        <td className="py-2.5 pr-3 text-right font-mono font-semibold">{formatInrPaise(t.amountPaise)}</td>
                        <td className="py-2.5 text-right">
                          {t.status === "POSTED" && !t.reversesTransactionId && (
                            <button
                              type="button"
                              onClick={() => void handleReverse(t.id)}
                              className="inline-flex min-h-[36px] items-center gap-1 rounded-full border border-black/15 px-3 text-[11px] hover:bg-red-50"
                            >
                              <RotateCcw className="h-3 w-3" aria-hidden="true" />
                              Reverse
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <AssumptionsFooter
            assumptions={[
              "Savings transfers are separated from expenses so moving cash to a goal never inflates spending.",
              "Reversing an entry retains audit history while excluding it from spending, cashflow, and anomaly baselines.",
            ]}
          />
        </>
      )}
    </div>
  );
}
