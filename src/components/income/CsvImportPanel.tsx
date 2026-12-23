"use client";

import React, { useState } from "react";
import { Upload } from "lucide-react";
import { parseDecimalRupeesToPaise } from "@/domain/money/money";

interface ParsedRow {
  date: string;
  label: string;
  amountRupees: string;
  type: "INCOME" | "EXPENSE";
}

function parseCsvLocally(text: string): ParsedRow[] {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];
  const startIdx = /date|amount|description/i.test(lines[0]) ? 1 : 0;
  const rows: ParsedRow[] = [];
  for (let i = startIdx; i < lines.length && rows.length < 50; i++) {
    const cols = lines[i].split(",").map((c) => c.trim().replace(/^"|"$/g, ""));
    if (cols.length < 3) continue;
    const [dateRaw, labelRaw, amountRaw, typeRaw] = cols;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateRaw)) continue;
    const cleanedAmt = amountRaw.replace(/[₹,\s]/g, "");
    const num = Number(cleanedAmt);
    if (!Number.isFinite(num) || num === 0) continue;
    const inferredType: "INCOME" | "EXPENSE" =
      typeRaw?.toUpperCase() === "EXPENSE" || num < 0 ? "EXPENSE" : "INCOME";
    rows.push({
      date: dateRaw,
      label: labelRaw.slice(0, 100) || "Imported Entry",
      amountRupees: Math.abs(num).toFixed(2),
      type: inferredType,
    });
  }
  return rows;
}

export function CsvImportPanel(props: {
  defaultSourceId: string;
  onImported: () => Promise<void>;
}) {
  const [rows, setRows] = useState<ParsedRow[]>([]);
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const parsed = parseCsvLocally(text);
    setRows(parsed);
    setStatus(
      parsed.length > 0
        ? `Parsed ${parsed.length} row(s) locally in your browser (zero external upload). Review and click Import.`
        : "No valid rows found. Expected CSV columns: date(YYYY-MM-DD),description,amount,type(INCOME|EXPENSE).",
    );
  }

  async function importAll() {
    if (rows.length === 0) return;
    setBusy(true);
    let ok = 0;
    let skipped = 0;
    for (const row of rows) {
      const paise = parseDecimalRupeesToPaise(row.amountRupees).toString();
      if (row.type === "INCOME") {
        if (!props.defaultSourceId) {
          skipped++;
          continue;
        }
        const res = await fetch("/api/v1/income", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            type: "ENTRY",
            incomeSourceId: props.defaultSourceId,
            amountPaise: paise,
            earningDate: row.date,
            notes: `CSV: ${row.label}`,
          }),
        }).then((r) => r.json());
        if (res.success) ok++;
        else skipped++;
      } else {
        const res = await fetch("/api/v1/income", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            type: "EXPENSE",
            expenseLabel: row.label,
            amountPaise: paise,
            expenseFrequency: "IRREGULAR",
            periodStart: row.date,
            periodEnd: row.date,
            recurring: false,
            description: "Imported locally from CSV statement",
          }),
        }).then((r) => r.json());
        if (res.success) ok++;
        else skipped++;
      }
    }
    setBusy(false);
    setRows([]);
    setStatus(`Imported ${ok} row(s)${skipped ? `, skipped ${skipped}` : ""}.`);
    await props.onImported();
  }

  return (
    <section className="rounded-2xl border border-black/10 bg-white p-6 shadow-sm text-xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold text-[#1e1e1c]">
            <Upload className="h-4 w-4 text-[#485735]" />
            Local Bank / UPI CSV Import
          </h2>
          <p className="mt-1 text-[#585c58]">
            Parsed 100% locally in your browser (<code>date,description,amount,type</code>). Up to 50 rows per batch.
          </p>
        </div>
        <label className="cursor-pointer rounded-full border border-[#485735] px-4 py-2 font-semibold text-[#292f21] hover:bg-[#ededd2]">
          Choose CSV File
          <input type="file" accept=".csv,text/csv" onChange={handleFile} className="hidden" />
        </label>
      </div>
      {status && <p className="mt-3 rounded-xl bg-[#f7f7f5] px-3 py-2 text-[#292f21]">{status}</p>}
      {rows.length > 0 && (
        <div className="mt-3 space-y-2">
          <div className="max-h-40 overflow-y-auto rounded-xl border border-black/10">
            <table className="w-full text-left text-[11px]">
              <thead className="bg-[#f7f7f5] text-[#585c58]">
                <tr>
                  <th className="px-3 py-1.5">Date</th>
                  <th className="px-3 py-1.5">Description</th>
                  <th className="px-3 py-1.5">Type</th>
                  <th className="px-3 py-1.5 text-right">Amount (₹)</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={i} className="border-t border-black/5">
                    <td className="px-3 py-1 font-mono">{r.date}</td>
                    <td className="px-3 py-1">{r.label}</td>
                    <td className="px-3 py-1">{r.type}</td>
                    <td className="px-3 py-1 text-right font-mono">{r.amountRupees}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={importAll}
            className="rounded-full bg-[#1e1e1c] px-4 py-2 font-semibold text-white hover:bg-[#292f21] disabled:opacity-50"
          >
            {busy ? "Importing…" : `Import ${rows.length} Parsed Row(s)`}
          </button>
        </div>
      )}
    </section>
  );
}
