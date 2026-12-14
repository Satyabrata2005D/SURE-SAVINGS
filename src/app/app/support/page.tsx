"use client";

import React, { useCallback, useEffect, useState } from "react";
import { LifeBuoy, PlusCircle } from "lucide-react";

interface SupportTicketRow {
  id: string;
  ticket_number: string;
  category_label: string;
  description: string;
  priority: string;
  status: string;
  resolution_summary: string | null;
  created_at: string;
}

export default function CustomerSupportPage() {
  const [tickets, setTickets] = useState<SupportTicketRow[]>([]);
  const [categoryLabel, setCategoryLabel] = useState("Protected Commitment / Withdrawal Query");
  const [priority, setPriority] = useState<"LOW" | "MEDIUM" | "HIGH" | "URGENT">("MEDIUM");
  const [description, setDescription] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/v1/portal-extras", { cache: "no-store" });
    const json = await res.json();
    if (json.success) {
      setTickets(json.data.tickets);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    const res = await fetch("/api/v1/portal-extras", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "CREATE_TICKET",
        categoryLabel,
        description,
        priority,
      }),
    });
    const json = await res.json();
    if (!json.success) {
      setFeedback(json.error?.message || "Failed to create ticket.");
    } else {
      setFeedback(`Ticket ${json.data.ticket_number} submitted for admin support queue.`);
      setDescription("");
      await load();
    }
  }

  return (
    <div className="space-y-6">
      <section className="rounded-[24px] bg-white border border-[rgba(30,30,28,0.09)] p-6 sm:p-7 shadow-[var(--ss-shadow-card)]">
        <div className="text-[11px] uppercase tracking-[0.2em] text-[#686c68]">
          M-22 · Customer Care &amp; Ombudsman Desk
        </div>
        <h1 className="mt-1.5 text-3xl font-light tracking-[-0.03em] text-[#1e1e1c]">
          Support Tickets &amp; Dispute Resolution
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-[#585c58]">
          Submit ledger questions, KYC corrections, or unlock assistance. Every ticket is assigned an
          auditable TKT-* reference routed to the separated Admin Portal.
        </p>
      </section>

      {feedback && (
        <div className="rounded-2xl border border-[#485735]/30 bg-[#f4fdf6] px-4 py-3 text-sm text-[#292f21]">
          {feedback}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="lg:col-span-5 rounded-[24px] bg-white border border-[rgba(30,30,28,0.09)] p-6 shadow-[var(--ss-shadow-card)]">
          <div className="flex items-center gap-2 mb-4">
            <PlusCircle className="h-4 w-4 text-[#485735]" />
            <h2 className="text-lg font-normal text-[#1e1e1c]">Open Support Ticket</h2>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="sup-cat" className="block text-xs font-medium text-[#1e1e1c] mb-1">
                Category
              </label>
              <input
                id="sup-cat"
                required
                value={categoryLabel}
                onChange={(e) => setCategoryLabel(e.target.value)}
                className="w-full rounded-xl border border-[rgba(30,30,28,0.18)] px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label htmlFor="sup-prio" className="block text-xs font-medium text-[#1e1e1c] mb-1">
                Priority
              </label>
              <select
                id="sup-prio"
                value={priority}
                onChange={(e) => setPriority(e.target.value as "LOW" | "MEDIUM" | "HIGH" | "URGENT")}
                className="w-full rounded-xl border border-[rgba(30,30,28,0.18)] px-3 py-2 text-sm"
              >
                <option value="LOW">LOW</option>
                <option value="MEDIUM">MEDIUM</option>
                <option value="HIGH">HIGH</option>
                <option value="URGENT">URGENT</option>
              </select>
            </div>

            <div>
              <label htmlFor="sup-desc" className="block text-xs font-medium text-[#1e1e1c] mb-1">
                Issue Details (minimum 8 characters)
              </label>
              <textarea
                id="sup-desc"
                required
                minLength={8}
                rows={4}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe your request clearly without typing sensitive full card numbers."
                className="w-full rounded-xl border border-[rgba(30,30,28,0.18)] p-3 text-sm"
              />
            </div>

            <button
              type="submit"
              className="w-full rounded-full bg-[#292f21] py-2.5 text-sm font-medium text-white hover:bg-[#485735]"
            >
              Submit Support Ticket
            </button>
          </form>
        </section>

        <section className="lg:col-span-7 rounded-[24px] bg-white border border-[rgba(30,30,28,0.09)] p-6 shadow-[var(--ss-shadow-card)]">
          <div className="flex items-center gap-2 mb-4">
            <LifeBuoy className="h-4 w-4 text-[#485735]" />
            <h2 className="text-lg font-normal text-[#1e1e1c]">Ticket History ({tickets.length})</h2>
          </div>

          <div className="space-y-3">
            {tickets.length === 0 ? (
              <p className="text-sm text-[#585c58]">No support tickets created yet.</p>
            ) : (
              tickets.map((t) => (
                <div
                  key={t.id}
                  className="rounded-2xl border border-[rgba(30,30,28,0.08)] bg-[#f7f7f5] p-4 text-sm space-y-1.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-xs font-medium text-[#1e1e1c]">
                      {t.ticket_number} · {t.category_label}
                    </span>
                    <span className="rounded-full bg-white border border-[rgba(30,30,28,0.12)] px-2.5 py-0.5 text-[11px] font-medium text-[#292f21]">
                      {t.status} ({t.priority})
                    </span>
                  </div>
                  <p className="text-xs text-[#585c58]">{t.description}</p>
                  {t.resolution_summary && (
                    <div className="rounded-xl bg-[#e9f5eb] p-2.5 text-xs text-[#292f21]">
                      <strong>Resolution:</strong> {t.resolution_summary}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
