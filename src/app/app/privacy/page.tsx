"use client";

import React, { useCallback, useEffect, useState } from "react";
import { FileCheck2, Shield } from "lucide-react";

interface ConsentRow {
  id: string;
  consent_purpose: string;
  provider_name: string;
  status: string;
  purpose_description: string;
}

interface RightsRequestRow {
  id: string;
  request_type: string;
  status: string;
  submitted_at: string;
  completed_at: string | null;
}

export default function PrivacyAndDpdpPage() {
  const [consents, setConsents] = useState<ConsentRow[]>([]);
  const [rightsRequests, setRightsRequests] = useState<RightsRequestRow[]>([]);
  const [reqType, setReqType] = useState<
    "ACCESS" | "CORRECTION" | "ERASURE" | "GRIEVANCE" | "NOMINATION"
  >("ACCESS");
  const [reqDetails, setReqDetails] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/v1/portal-extras", { cache: "no-store" });
    const json = await res.json();
    if (json.success) {
      setConsents(json.data.consents);
      setRightsRequests(json.data.rightsRequests);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function toggleConsent(consentPurpose: string, grant: boolean) {
    setFeedback(null);
    const res = await fetch("/api/v1/portal-extras", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "TOGGLE_CONSENT", consentPurpose, grant }),
    });
    const json = await res.json();
    if (json.success) {
      setFeedback(`Updated consent ${consentPurpose} to ${grant ? "GRANTED" : "REVOKED"}.`);
      await load();
    }
  }

  async function submitRights(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    const res = await fetch("/api/v1/portal-extras", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "CREATE_RIGHTS_REQUEST",
        requestType: reqType,
        details: reqDetails,
      }),
    });
    const json = await res.json();
    if (!json.success) {
      setFeedback(json.error?.message || "Failed to log rights request.");
    } else {
      setFeedback(json.data.statutoryNote || `DPDP ${reqType} request recorded.`);
      setReqDetails("");
      await load();
    }
  }

  const purposes = [
    {
      key: "LEDGER_AI_READ_EXPLANATION",
      title: "Read-Only AI Financial Explanations",
      desc: "Allow the read-only Gemini explainer to cite aggregated balances & targets.",
    },
    {
      key: "RECEIVABLES_REMINDER_OUTBOUND",
      title: "Manual Payment Reminders",
      desc: "Permit consent-gated SMS/Email reminders to adult payers or minor guardians.",
    },
    {
      key: "SETU_AA_SANDBOX",
      title: "Account Aggregator Sandbox Observation",
      desc: "Sandbox AA cash-flow observations (strictly isolated from verified ledger funds).",
    },
  ];

  return (
    <div className="space-y-6">
      <section className="rounded-[24px] bg-white border border-[rgba(30,30,28,0.09)] p-6 sm:p-7 shadow-[var(--ss-shadow-card)]">
        <div className="text-[11px] uppercase tracking-[0.2em] text-[#686c68]">
          DPDP Act 2023 &amp; UIDAI Compliance · Granular Data Controls
        </div>
        <h1 className="mt-1.5 text-3xl font-light tracking-[-0.03em] text-[#1e1e1c]">
          Privacy, Consents &amp; Data Rights
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-[#585c58]">
          Granular consent toggles are separated cleanly: revoking AI or AA does not disrupt core ledger
          accounting. Note: per RBI/PMLA statutory rules, double-entry financial records remain retained
          even after an erasure request applies to non-statutory marketing fields.
        </p>
      </section>

      {feedback && (
        <div className="rounded-2xl border border-[#485735]/30 bg-[#f4fdf6] px-4 py-3 text-sm text-[#292f21]">
          {feedback}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="lg:col-span-6 rounded-[24px] bg-white border border-[rgba(30,30,28,0.09)] p-6 shadow-[var(--ss-shadow-card)] space-y-4">
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-[#485735]" />
            <h2 className="text-lg font-normal text-[#1e1e1c]">Purpose-Specific Consents</h2>
          </div>

          <div className="space-y-3">
            {purposes.map((p) => {
              const latest = consents.find((c) => c.consent_purpose === p.key);
              const granted = latest?.status === "GRANTED";
              return (
                <div
                  key={p.key}
                  className="flex items-start justify-between gap-4 rounded-2xl border border-[rgba(30,30,28,0.08)] bg-[#f7f7f5] p-4"
                >
                  <div>
                    <div className="text-sm font-medium text-[#1e1e1c]">{p.title}</div>
                    <p className="mt-1 text-xs text-[#585c58]">{p.desc}</p>
                    <div className="mt-1.5 text-[11px] text-[#686c68]">
                      Current State: <strong>{latest?.status ?? "NOT_GRANTED"}</strong>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void toggleConsent(p.key, !granted)}
                    className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-medium ${
                      granted
                        ? "bg-[#292f21] text-white hover:bg-[#485735]"
                        : "border border-[rgba(30,30,28,0.2)] bg-white text-[#1e1e1c]"
                    }`}
                  >
                    {granted ? "Granted (Revoke)" : "Grant Consent"}
                  </button>
                </div>
              );
            })}
          </div>
        </section>

        <section className="lg:col-span-6 rounded-[24px] bg-white border border-[rgba(30,30,28,0.09)] p-6 shadow-[var(--ss-shadow-card)] space-y-5">
          <div className="flex items-center gap-2">
            <FileCheck2 className="h-4 w-4 text-[#485735]" />
            <h2 className="text-lg font-normal text-[#1e1e1c]">Submit DPDP Rights Request</h2>
          </div>

          <form onSubmit={submitRights} className="space-y-3.5">
            <div>
              <label htmlFor="dpdp-type" className="block text-xs font-medium text-[#1e1e1c] mb-1">
                Right Type
              </label>
              <select
                id="dpdp-type"
                value={reqType}
                onChange={(e) =>
                  setReqType(
                    e.target.value as "ACCESS" | "CORRECTION" | "ERASURE" | "GRIEVANCE" | "NOMINATION",
                  )
                }
                className="w-full rounded-xl border border-[rgba(30,30,28,0.18)] px-3 py-2 text-sm"
              >
                <option value="ACCESS">ACCESS — Export Full Data Summary</option>
                <option value="CORRECTION">CORRECTION — Update Non-Ledger Attribute</option>
                <option value="ERASURE">ERASURE — Erasure (Retaining Statutory Ledger)</option>
                <option value="GRIEVANCE">GRIEVANCE — Privacy Officer Escalation</option>
                <option value="NOMINATION">NOMINATION — Designate Nominee</option>
              </select>
            </div>
            <div>
              <label htmlFor="dpdp-details" className="block text-xs font-medium text-[#1e1e1c] mb-1">
                Request Details
              </label>
              <textarea
                id="dpdp-details"
                required
                minLength={6}
                rows={3}
                value={reqDetails}
                onChange={(e) => setReqDetails(e.target.value)}
                placeholder="Specify what data right you want exercised."
                className="w-full rounded-xl border border-[rgba(30,30,28,0.18)] p-3 text-sm"
              />
            </div>
            <button
              type="submit"
              className="rounded-full bg-[#292f21] px-5 py-2 text-xs font-medium text-white hover:bg-[#485735]"
            >
              Log DPDP Request
            </button>
          </form>

          <div className="space-y-2 border-t border-[rgba(30,30,28,0.08)] pt-4">
            <div className="text-[11px] uppercase tracking-[0.14em] text-[#686c68]">
              Submitted Rights Requests ({rightsRequests.length})
            </div>
            {rightsRequests.map((r) => (
              <div
                key={r.id}
                className="flex items-center justify-between rounded-xl bg-[#f7f7f5] px-3 py-2 text-xs"
              >
                <span className="font-medium text-[#1e1e1c]">{r.request_type}</span>
                <span className="text-[#585c58]">
                  {r.status} · {new Date(r.submitted_at).toLocaleDateString("en-IN")}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
