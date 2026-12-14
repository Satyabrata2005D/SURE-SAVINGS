"use client";

import React, { useCallback, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { Download, FileSpreadsheet, FileText, Lock, RefreshCw } from "lucide-react";
import { formatInrPaise } from "@/domain/money/money";
import { SixBalanceTaxonomyGrid, type SixBalanceData } from "@/components/design-system/CorePrimitives";
import { RiveStatePulseBadge } from "@/components/motion/RiveStatePulseBadge";

const PortalHeroHabitat3D = dynamic(
  () => import("@/components/three/PortalHeroHabitat3D").then((m) => m.PortalHeroHabitat3D),
  { ssr: false },
);

interface PostingLine {
  line_number: number;
  side: "DEBIT" | "CREDIT";
  amount_paise: string;
  account_code: string;
  account_name: string;
}

interface JournalEntry {
  id: string;
  journal_reference: string;
  journal_type: string;
  source_type: string;
  source_reference: string;
  status: string;
  description: string;
  transaction_at: string;
  posted_at: string | null;
  book_type: string;
  environment: string;
  postings: PostingLine[];
}

interface ExportJob {
  id: string;
  format: string;
  section: string;
  status: string;
  file_name: string;
  mime_type: string;
  created_at: string;
}

export default function ReportsAndLedgerPage() {
  const [sixBalances, setSixBalances] = useState<SixBalanceData | null>(null);
  const [env, setEnv] = useState("STAGING");
  const [journals, setJournals] = useState<JournalEntry[]>([]);
  const [exportsList, setExportsList] = useState<ExportJob[]>([]);
  const [format, setFormat] = useState<"CSV" | "XLSX" | "PDF">("PDF");
  const [section, setSection] = useState<"FULL_SUMMARY" | "LEDGER_TRANSACTIONS" | "RECEIVABLES">(
    "FULL_SUMMARY",
  );
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    const [ledRes, expRes] = await Promise.all([
      fetch("/api/v1/ledger", { cache: "no-store" }),
      fetch("/api/v1/reports/exports", { cache: "no-store" }),
    ]);
    const ledJson = await ledRes.json();
    const expJson = await expRes.json();
    if (ledJson.success) {
      setEnv(ledJson.data.environment);
      setSixBalances(ledJson.data.sixBalances);
      setJournals(ledJson.data.journals);
    }
    if (expJson.success) {
      setExportsList(expJson.data.exports);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  async function handleGenerateExport(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/v1/reports/exports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ format, section }),
      });
      const json = await res.json();
      if (!json.success) {
        setFeedback(json.error?.message || "Export generation failed.");
      } else {
        setFeedback(`Generated ${json.data.file_name} (${format}). Ready for download below.`);
        await loadAll();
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
                PostgreSQL Double-Entry Source of Truth · Formula-Neutral Exports
              </div>
              <h1 className="mt-1.5 text-3xl font-light tracking-[-0.03em] text-[#1e1e1c]">
                Reports &amp; Immutable Transaction Ledger
              </h1>
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#2e322e]">
                Every rupee in SURE SAVINGS is recorded in balanced debit/credit journal lines inside
                PostgreSQL (never in browser state or spreadsheets). Generate CSV, formula-neutralized XLSX,
                or PDF statements below.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <RiveStatePulseBadge mode="VERIFIED" label="Posted Journal Parity" />
              <button
                type="button"
                onClick={() => void loadAll()}
                className="inline-flex items-center gap-1.5 rounded-full border border-[rgba(30,30,28,0.16)] bg-white px-3 py-1.5 text-xs text-[#1e1e1c] shadow-sm transition hover:bg-[#f7f7f5]"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Refresh
              </button>
            </div>
          </div>
        </section>

        <div className="lg:col-span-4">
          <PortalHeroHabitat3D
            progressRatio={1}
            accentMode="emerald"
            label="Double-Entry Ledger"
            sublabel="PostgreSQL Parity Lock"
            className="h-full"
          />
        </div>
      </div>

      {sixBalances && <SixBalanceTaxonomyGrid balances={sixBalances} environment={env} />}

      {feedback && (
        <div className="rounded-2xl border border-[#485735]/30 bg-[#f4fdf6] px-4 py-3 text-sm text-[#292f21]">
          {feedback}
        </div>
      )}

      {/* Statement Generator */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="lg:col-span-5 rounded-[24px] bg-white border border-[rgba(30,30,28,0.09)] p-6 shadow-[var(--ss-shadow-card)]">
          <div className="flex items-center gap-2 mb-3">
            <FileSpreadsheet className="h-4 w-4 text-[#485735]" />
            <h2 className="text-lg font-normal text-[#1e1e1c]">Generate Financial Statement</h2>
          </div>
          <p className="text-xs text-[#585c58] mb-4">
            Cell text beginning with <code className="text-[11px]">= + - @</code> is automatically
            formula-neutralized before CSV or Excel generation (CWE-1236 defense).
          </p>
          <form onSubmit={handleGenerateExport} className="space-y-4">
            <div>
              <label htmlFor="exp-section" className="block text-xs font-medium text-[#1e1e1c] mb-1">
                Statement Scope
              </label>
              <select
                id="exp-section"
                value={section}
                onChange={(e) =>
                  setSection(
                    e.target.value as "FULL_SUMMARY" | "LEDGER_TRANSACTIONS" | "RECEIVABLES",
                  )
                }
                className="w-full rounded-xl border border-[rgba(30,30,28,0.18)] px-3 py-2 text-sm text-[#1e1e1c]"
              >
                <option value="FULL_SUMMARY">Full Financial Summary (All 6 Balances)</option>
                <option value="LEDGER_TRANSACTIONS">Double-Entry Journal Postings</option>
                <option value="RECEIVABLES">Money to Receive &amp; Installments</option>
              </select>
            </div>

            <div>
              <label htmlFor="exp-format" className="block text-xs font-medium text-[#1e1e1c] mb-1">
                File Format
              </label>
              <div className="grid grid-cols-3 gap-2">
                {(["PDF", "XLSX", "CSV"] as const).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => setFormat(fmt)}
                    className={`rounded-xl border py-2 text-xs font-medium transition-colors ${
                      format === fmt
                        ? "border-[#292f21] bg-[#292f21] text-white"
                        : "border-[rgba(30,30,28,0.16)] bg-[#f7f7f5] text-[#1e1e1c]"
                    }`}
                  >
                    {fmt}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-full bg-[#292f21] py-2.5 text-sm font-medium text-white hover:bg-[#485735] disabled:opacity-60"
            >
              {busy ? "Generating Statement..." : `Export ${format} Report`}
            </button>
          </form>
        </section>

        <section className="lg:col-span-7 rounded-[24px] bg-white border border-[rgba(30,30,28,0.09)] p-6 shadow-[var(--ss-shadow-card)]">
          <div className="flex items-center gap-2 mb-4">
            <FileText className="h-4 w-4 text-[#485735]" />
            <h2 className="text-lg font-normal text-[#1e1e1c]">Export Archive &amp; Downloads</h2>
          </div>

          <div className="space-y-2.5 max-h-[300px] overflow-y-auto pr-1">
            {exportsList.length === 0 ? (
              <p className="text-sm text-[#585c58]">No exports generated yet.</p>
            ) : (
              exportsList.map((job) => (
                <div
                  key={job.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[rgba(30,30,28,0.08)] bg-[#f7f7f5] px-4 py-3"
                >
                  <div>
                    <div className="text-sm font-medium text-[#1e1e1c]">{job.file_name}</div>
                    <div className="text-xs text-[#686c68]">
                      {job.section} · {job.format} · {new Date(job.created_at).toLocaleString("en-IN")}
                    </div>
                  </div>
                  <a
                    href={`/api/v1/reports/exports/${job.id}/download`}
                    className="inline-flex items-center gap-1.5 rounded-full bg-white border border-[rgba(30,30,28,0.16)] px-3.5 py-1.5 text-xs font-medium text-[#1e1e1c] hover:bg-[#292f21] hover:text-white transition-colors"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download
                  </a>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* Immutable Ledger Table */}
      <section className="rounded-[24px] bg-white border border-[rgba(30,30,28,0.09)] p-6 shadow-[var(--ss-shadow-card)]">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 text-[#485735]" />
            <h2 className="text-lg font-normal text-[#1e1e1c]">
              Posted Double-Entry Journals ({journals.length})
            </h2>
          </div>
          <span className="text-xs text-[#686c68]">
            DB Trigger Enforced: <code className="text-[11px]">SUM(DEBIT) === SUM(CREDIT)</code> &amp;
            immutable after POSTED
          </span>
        </div>

        <div className="ss-table-wrapper ss-responsive-table">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-[rgba(30,30,28,0.1)] text-[11px] uppercase tracking-[0.14em] text-[#686c68]">
                <th className="py-3 pr-3 font-medium">Reference &amp; Type</th>
                <th className="py-3 px-3 font-medium">Description &amp; Book</th>
                <th className="py-3 px-3 font-medium">Double-Entry Lines</th>
                <th className="py-3 px-3 font-medium">Status</th>
                <th className="py-3 pl-3 font-medium text-right">Posted At</th>
              </tr>
            </thead>
            <tbody>
              {journals.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-sm text-[#585c58]">
                    No posted ledger journals yet. Simulate a deposit or create a protected commitment to
                    generate balanced postings.
                  </td>
                </tr>
              ) : (
                journals.map((j) => (
                  <tr
                    key={j.id}
                    className="border-b border-[rgba(30,30,28,0.07)] align-top hover:bg-[#fafaf8]"
                  >
                    <td data-label="Reference" className="py-3.5 pr-3">
                      <div className="font-mono text-xs font-medium text-[#1e1e1c]">
                        {j.journal_reference}
                      </div>
                      <div className="mt-0.5 text-[11px] text-[#686c68]">{j.journal_type}</div>
                    </td>
                    <td data-label="Description" className="py-3.5 px-3">
                      <div className="text-[#1e1e1c]">{j.description}</div>
                      <div className="mt-0.5 text-xs text-[#686c68]">
                        Book: {j.book_type} · Source: {j.source_type} ({j.environment})
                      </div>
                    </td>
                    <td data-label="Postings" className="py-3.5 px-3">
                      <div className="space-y-1">
                        {j.postings.map((p) => (
                          <div
                            key={`${j.id}-${p.line_number}`}
                            className="flex items-center justify-between gap-4 rounded-lg bg-[#f7f7f5] px-2.5 py-1 text-xs"
                          >
                            <span className="text-[#1e1e1c]">
                              <span
                                className={`inline-block w-12 font-mono font-medium ${
                                  p.side === "DEBIT" ? "text-[#485735]" : "text-[#585c58]"
                                }`}
                              >
                                {p.side}
                              </span>
                              {p.account_name}
                            </span>
                            <span className="tabular-nums font-medium text-[#1e1e1c]">
                              {formatInrPaise(p.amount_paise)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </td>
                    <td data-label="Status" className="py-3.5 px-3">
                      <span className="inline-flex rounded-full bg-[#e9f5eb] px-2.5 py-0.5 text-[11px] font-medium text-[#292f21]">
                        {j.status}
                      </span>
                    </td>
                    <td data-label="Posted" className="py-3.5 pl-3 text-right text-xs tabular-nums text-[#686c68]">
                      {j.posted_at ? new Date(j.posted_at).toLocaleString("en-IN") : "—"}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
