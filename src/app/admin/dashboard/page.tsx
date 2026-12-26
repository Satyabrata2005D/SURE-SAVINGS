"use client";

import React, { useCallback, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  BadgeCheck,
  CheckCircle2,
  DatabaseZap,
  Eye,
  FileSearch,
  HeadphonesIcon,
  Lock,
  Play,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Target,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react";
import { formatInrPaise } from "@/domain/money/money";
import { SixBalanceTaxonomyGrid, type SixBalanceData } from "@/components/design-system/CorePrimitives";
import {
  KycVerifiedTick,
  ProtectedKycDocumentViewer,
  type KycDocSlotOption,
} from "@/components/admin/ProtectedKycDocumentViewer";

const PortalHeroHabitat3D = dynamic(
  () => import("@/components/three/PortalHeroHabitat3D").then((m) => m.PortalHeroHabitat3D),
  { ssr: false },
);

interface OverviewPayload {
  kpis: {
    customers: string;
    active_goals: string;
    pending_kyc: string;
    pending_withdrawals: string;
    sla_escalated: string;
    open_recon: string;
    open_tickets: string;
    active_admins: string;
  };
  customers: Array<{
    customerCode: string;
    fullLegalName: string;
    status: string;
    legalNameVerified?: boolean;
    phoneMasked: string;
    emailMasked: string;
    occupation: string | null;
    city: string | null;
    isDemoFixture: boolean;
  }>;
  kycCases: Array<{
    id: string;
    customer_code: string;
    full_legal_name: string;
    document_type: string;
    status: string;
    provider_case_reference: string | null;
    masked_identifier: string | null;
    verification_method: string;
    has_uploaded_document?: boolean;
    uploaded_doc_mime?: string | null;
    uploaded_doc_name?: string | null;
    uploaded_doc_size?: number | null;
    document_number_masked?: string | null;
    has_pan_document?: boolean;
    pan_number_masked?: string | null;
    pan_doc_mime?: string | null;
    pan_doc_name?: string | null;
    pan_doc_size?: number | null;
    has_identity_document?: boolean;
    identity_doc_type?: string | null;
    identity_doc_mime?: string | null;
    identity_doc_name?: string | null;
    identity_doc_size?: number | null;
    correction_instructions?: string | null;
  }>;
  reconciliationCases: Array<{
    id: string;
    provider_name: string;
    provider_transaction_reference: string;
    customer_code: string | null;
    expected_amount_paise: string;
    provider_amount_paise: string;
    reconciliation_result: string;
    status: string;
    resolution_notes: string | null;
  }>;
  supportTickets: Array<{
    id: string;
    ticket_reference: string;
    customer_code: string;
    category_label: string;
    description: string;
    status: string;
    priority: string;
    resolution_summary: string | null;
  }>;
  auditIntegrity: {
    valid: boolean;
    checkedCount: number;
    brokenAtSequence?: string | number | null;
  };
  auditLogs: Array<{
    id: string;
    sequence_number: string;
    actor_type: string;
    action: string;
    resource_type: string;
    reason: string | null;
    occurred_at: string;
    record_hash_hex: string;
  }>;
  customerOverview: {
    customerCode: string;
    fullLegalName: string;
    profilePhotoObjectKey?: string | null;
    legalNameVerified?: boolean;
    phoneMasked: string;
    emailMasked: string;
    professionGroup?: string | null;
    occupation?: string | null;
    incomeRange?: string | null;
    city?: string | null;
    district?: string | null;
    state?: string | null;
    pinCode?: string | null;
    sixBalances: {
      plannedAllocationPaise: string;
      selfReportedSavingsPaise: string;
      pendingDepositPaise: string;
      verifiedDepositedBalancePaise: string;
      availableEmergencyBalancePaise: string;
      lockedCommitmentBalancePaise: string;
    };
    goals: Array<{
      id: string;
      goal_name: string;
      target_amount_paise: string;
      start_date: string;
      end_date: string;
      status: string;
      savedSoFarPaise: string;
      remainingPaise: string;
      daysLeft: number;
      dailyTargetPaise: string;
      progressPercent: number;
      categories?: Array<{
        id: string;
        category_name: string;
        priority_tier: string | null;
        allocated_paise: string;
      }>;
    }>;
    kyc: Array<{
      id: string;
      document_type: string;
      status: string;
      masked_identifier: string | null;
      provider_case_reference: string;
    }>;
    calendarEntries?: Array<{
      id: string;
      entry_date: string;
      amount_paise: string;
      entry_type: string;
      entry_status: string;
      category_name: string;
    }>;
    emergencyPockets?: Array<{
      id: string;
      pocket_name: string;
      target_amount_paise: string | null;
      contribution_frequency: string;
    }>;
    commitments?: Array<{
      id: string;
      commitment_name: string;
      commitment_status: string;
      maturity_date: string | null;
    }>;
    withdrawalRequests?: Array<{
      id: string;
      request_reference: string;
      requested_amount_paise: string;
      reason: string;
      is_medical_emergency: boolean;
      status: string;
      declined_persuasion_call: boolean;
    }>;
    receivablesSummary?: {
      active_count: string;
      outstanding_paise: string;
    };
  } | null;
}

interface WithdrawalRow {
  id: string;
  request_reference: string;
  customer_code: string;
  full_legal_name: string;
  requested_amount_paise: string;
  reason: string;
  is_medical_emergency: boolean;
  is_early_emergency_request?: boolean;
  emergency_pocket_name?: string | null;
  emergency_maturity_date?: string | null;
  status: string;
  submitted_at: string;
  review_deadline_at: string;
  sla_deadline_at: string;
  approvals: Array<{
    adminId: string;
    adminCode: string;
    stage: string;
    decision: string;
    notes: string | null;
    decidedAt: string;
  }> | null;
}

interface GovernancePayload {
  maxSeats: number;
  activeSeats: number;
  availableSeats: number;
  accounts: Array<{
    id: string;
    admin_code: string;
    display_name: string;
    email: string;
    status: string;
    seat_number: number | null;
    roles: string[];
  }>;
}

interface AdminAccountProfile {
  adminId: string;
  adminCode: string;
  displayName: string;
  email: string;
  emailImmutable: boolean;
  phoneE164: string | null;
  phoneMasked: string;
  seatNumber: number | null;
  status: string;
  roles: string[];
  emailVerifiedAt: string | null;
  activatedAt: string | null;
  profilePhotoDataUrl: string | null;
  govIdType: string | null;
  govIdNumberMasked: string | null;
  portalLoginIdLabel: string;
  supportingDocType: string | null;
  supportingDocNumberMasked: string | null;
  activeSeats: number;
  maxSeats: number;
}

type AdminTab =
  | "withdrawals"
  | "customers"
  | "kyc"
  | "recon"
  | "support"
  | "audit"
  | "governance"
  | "settings";

export default function AdminDashboardPage() {
  const router = useRouter();
  const [tab, setTab] = useState<AdminTab>("withdrawals");
  const [searchQ, setSearchQ] = useState("");
  const [selectedCode, setSelectedCode] = useState("SS-0000000001");
  const [overview, setOverview] = useState<OverviewPayload | null>(null);
  const [withdrawals, setWithdrawals] = useState<WithdrawalRow[]>([]);
  const [governance, setGovernance] = useState<GovernancePayload | null>(null);
  const [govForbidden, setGovForbidden] = useState(false);
  const [adminAccount, setAdminAccount] = useState<AdminAccountProfile | null>(null);
  const [admEditName, setAdmEditName] = useState("");
  const [admEditPhone, setAdmEditPhone] = useState("");
  const [deleteConfirmPhrase, setDeleteConfirmPhrase] = useState("");
  const [deletePassword, setDeletePassword] = useState("");
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: "ok" | "err"; msg: string } | null>(null);

  // Governance invite form
  const [newAdmName, setNewAdmName] = useState("");
  const [newAdmEmail, setNewAdmEmail] = useState("");
  const [newAdmRole, setNewAdmRole] = useState<
    "FINANCIAL_APPROVER" | "KYC_REVIEWER" | "OPERATIONS_REVIEWER" | "SUPPORT_AGENT" | "SUPER_ADMIN"
  >("FINANCIAL_APPROVER");

  // Shared action note
  const [opNote, setOpNote] = useState("Verified against dual-person checklist and bank release rule.");
  const [activeKycDoc, setActiveKycDoc] = useState<{
    row: OverviewPayload["kycCases"][number];
    initialSlot: "PAN_CARD" | "IDENTITY_CARD";
    availableSlots: KycDocSlotOption[];
  } | null>(null);

  function openKycViewer(
    k: OverviewPayload["kycCases"][number],
    initialSlot: "PAN_CARD" | "IDENTITY_CARD",
  ) {
    const slots: KycDocSlotOption[] = [];
    if (k.has_pan_document) {
      slots.push({
        slot: "PAN_CARD",
        label: "PAN Card",
        docType: "PAN",
        maskedNumber: k.pan_number_masked || k.masked_identifier || "MASKED",
      });
    }
    if (k.has_identity_document) {
      slots.push({
        slot: "IDENTITY_CARD",
        label: `Identity Card (${k.identity_doc_type || "GOV ID"})`,
        docType: k.identity_doc_type || "GOV_ID",
        maskedNumber: k.document_number_masked || k.masked_identifier || "MASKED",
      });
    }
    if (slots.length === 0 && k.has_uploaded_document) {
      slots.push({
        slot: k.document_type === "PAN" ? "PAN_CARD" : "IDENTITY_CARD",
        label: k.document_type === "PAN" ? "PAN Card" : `Identity Card (${k.document_type})`,
        docType: k.document_type,
        maskedNumber: k.document_number_masked || k.masked_identifier || "MASKED",
      });
    }
    if (slots.length === 0) return;
    const effectiveSlot = slots.some((s) => s.slot === initialSlot) ? initialSlot : slots[0].slot;
    setActiveKycDoc({ row: k, initialSlot: effectiveSlot, availableSlots: slots });
  }

  const loadAll = useCallback(async () => {
    const params = new URLSearchParams();
    if (searchQ.trim()) params.set("q", searchQ.trim());
    if (selectedCode) params.set("customerCode", selectedCode);

    const [ovRes, wRes, gRes, accRes] = await Promise.all([
      fetch(`/api/v1/admin/overview?${params.toString()}`, { cache: "no-store" }),
      fetch("/api/v1/admin/withdrawals", { cache: "no-store" }),
      fetch("/api/v1/admin/governance", { cache: "no-store" }),
      fetch("/api/v1/admin/account", { cache: "no-store" }),
    ]);
    const ovJson = await ovRes.json();
    const wJson = await wRes.json();
    const gJson = await gRes.json();
    const accJson = await accRes.json();

    if (ovJson.success) setOverview(ovJson.data);
    if (wJson.success) setWithdrawals(wJson.data.withdrawals);
    if (accJson.success && accJson.data) {
      const prof = accJson.data as AdminAccountProfile;
      setAdminAccount(prof);
      setAdmEditName((prev) => prev || prof.displayName);
      setAdmEditPhone((prev) => prev || prof.phoneE164 || "");
    }
    if (gRes.status === 403) {
      setGovForbidden(true);
      setGovernance(null);
    } else if (gJson.success) {
      setGovForbidden(false);
      setGovernance(gJson.data);
    }
  }, [searchQ, selectedCode]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  async function handleWithdrawalDecision(
    withdrawalId: string,
    stage: "FIRST_APPROVAL" | "SECOND_APPROVAL" | "APPROVE_EMERGENCY" | "REJECT",
  ) {
    setFeedback(null);
    const res = await fetch("/api/v1/admin/withdrawals", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ withdrawalId, stage, notes: opNote }),
    });
    const json = await res.json();
    if (!json.success) {
      setFeedback({ kind: "err", msg: json.error?.message || "Approval action rejected." });
    } else {
      setFeedback({
        kind: "ok",
        msg: `Withdrawal ${stage} recorded -> New status: ${json.data.status ?? json.data.newStatus}`,
      });
      await loadAll();
    }
  }

  async function postOverviewAction(body: Record<string, unknown>, okMsg: string) {
    setFeedback(null);
    const res = await fetch("/api/v1/admin/overview", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const json = await res.json();
    if (!json.success) {
      setFeedback({ kind: "err", msg: json.error?.message || "Admin operation failed." });
    } else {
      setFeedback({ kind: "ok", msg: okMsg });
      await loadAll();
    }
  }

  async function postGovernanceAction(body: Record<string, unknown>, okMsg: string): Promise<boolean> {
    setFeedback(null);
    const res = await fetch("/api/v1/admin/governance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const json = await res.json();
    if (!json.success) {
      setFeedback({
        kind: "err",
        msg: `${json.error?.code || "ERROR"}: ${json.error?.message || "Governance request failed."}`,
      });
      return false;
    }
    setFeedback({ kind: "ok", msg: okMsg });
    await loadAll();
    return true;
  }

  const navModules: Array<{
    key: AdminTab;
    label: string;
    badge?: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
      {
        key: "withdrawals",
        label: "Dual-Approval Withdrawals",
        badge: overview?.kpis.pending_withdrawals,
        icon: Lock,
      },
      {
        key: "customers",
        label: "Customer Search & Overview",
        badge: overview?.kpis.customers,
        icon: Users,
      },
      {
        key: "kyc",
        label: "KYC Verification Queue",
        badge: overview?.kpis.pending_kyc,
        icon: ShieldCheck,
      },
      {
        key: "recon",
        label: "Reconciliation & Workers",
        badge: overview?.kpis.open_recon,
        icon: RefreshCw,
      },
      {
        key: "support",
        label: "Support Desk",
        badge: overview?.kpis.open_tickets,
        icon: HeadphonesIcon,
      },
      {
        key: "audit",
        label: "SHA-256 Audit Chain",
        icon: DatabaseZap,
      },
      {
        key: "governance",
        label: "Admin 7-Seat Governance",
        badge: `${overview?.kpis.active_admins ?? "4"}/7`,
        icon: UserPlus,
      },
      {
        key: "settings",
        label: "Account Settings & Delete",
        icon: Settings,
      },
    ];

  const kpiCards: Array<{
    label: string;
    val: string;
    tabTarget: AdminTab;
    tone: "good" | "warn";
    icon: React.ComponentType<{ className?: string }>;
  }> = [
      {
        label: "Customers",
        val: overview?.kpis.customers ?? "—",
        tabTarget: "customers",
        tone: "good",
        icon: Users,
      },
      {
        label: "Active Goals",
        val: overview?.kpis.active_goals ?? "—",
        tabTarget: "customers",
        tone: "good",
        icon: Target,
      },
      {
        label: "Pending KYC",
        val: overview?.kpis.pending_kyc ?? "—",
        tabTarget: "kyc",
        tone: Number(overview?.kpis.pending_kyc ?? 0) > 0 ? "warn" : "good",
        icon: ShieldCheck,
      },
      {
        label: "Withdrawals",
        val: overview?.kpis.pending_withdrawals ?? "—",
        tabTarget: "withdrawals",
        tone: Number(overview?.kpis.pending_withdrawals ?? 0) > 0 ? "warn" : "good",
        icon: Lock,
      },
      {
        label: "SLA Escalated",
        val: overview?.kpis.sla_escalated ?? "—",
        tabTarget: "withdrawals",
        tone: Number(overview?.kpis.sla_escalated ?? 0) > 0 ? "warn" : "good",
        icon: AlertTriangle,
      },
      {
        label: "Open Recon",
        val: overview?.kpis.open_recon ?? "—",
        tabTarget: "recon",
        tone: Number(overview?.kpis.open_recon ?? 0) > 0 ? "warn" : "good",
        icon: RefreshCw,
      },
      {
        label: "Open Tickets",
        val: overview?.kpis.open_tickets ?? "—",
        tabTarget: "support",
        tone: Number(overview?.kpis.open_tickets ?? 0) > 0 ? "warn" : "good",
        icon: HeadphonesIcon,
      },
      {
        label: "Active Seats",
        val: `${overview?.kpis.active_admins ?? "—"} / 7`,
        tabTarget: "governance",
        tone: "good",
        icon: DatabaseZap,
      },
    ];

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-[296px_1fr]">
      {/* Left Institutional Navigation Rail + Live 3D Seat Governance Core */}
      <aside className="space-y-4">
        <div className="h-[200px]">
          <PortalHeroHabitat3D
            progressRatio={Number(overview?.kpis.active_admins ?? 4) / 7}
            accentMode="obsidian"
            label={`${overview?.kpis.active_admins ?? "4"} / 7 Admin Seats`}
            sublabel="PostgreSQL Trigger 740027"
            className="h-full"
          />
        </div>

        <nav
          aria-label="Admin operations modules"
          className="rounded-[24px] border border-black/[0.08] bg-white p-3 shadow-[0_12px_30px_-12px_rgba(18,22,16,0.08)]"
        >
          <p className="px-2.5 pb-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#585c58]">
            Governance Modules
          </p>
          <div className="grid grid-cols-1 gap-1 sm:grid-cols-2 lg:grid-cols-1">
            {navModules.map((item) => {
              const Icon = item.icon;
              const active = tab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setTab(item.key)}
                  className={`flex w-full items-center justify-between gap-2 rounded-full px-3.5 py-2.5 text-left text-xs font-medium transition-all ${active
                    ? "bg-[#292f21] text-white shadow-sm"
                    : "text-[#2c302a] hover:bg-[#f2f5ee]"
                    }`}
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.badge !== undefined && (
                    <span
                      className={`rounded-full px-2 py-0.5 font-mono text-[10px] ${active ? "bg-white/20 text-[#ededd2]" : "bg-[#f2f5ee] text-[#485735]"
                        }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </nav>
      </aside>

      {/* Right Multi-Panel Operations Workspace */}
      <div className="min-w-0 space-y-5">
        {/* ADM-03 Global Customer ID Quick Search Bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const q = searchQ.trim();
            if (/^SS-\d+/i.test(q)) {
              setSelectedCode(q.toUpperCase());
            }
            setTab("customers");
            void loadAll();
          }}
          className="flex flex-wrap items-center justify-between gap-3 rounded-[22px] border border-black/[0.08] bg-white px-4 py-3 shadow-sm"
        >
          <div className="flex items-center gap-2 text-xs text-[#585c58]">
            <FileSearch className="h-4 w-4 text-[#485735]" aria-hidden="true" />
            <span>
              <strong className="text-[#1e1e1c]">ADM-03 Quick Lookup:</strong> Search any Customer ID (e.g. SS-0000000001) to open their full savings portal
            </span>
          </div>
          <div className="flex flex-1 min-w-[240px] max-w-md items-center gap-2">
            <label className="relative flex-1 flex items-center">
              <Search className="h-3.5 w-3.5 text-[#686c68] absolute left-3" />
              <input
                type="search"
                aria-label="Search Customer ID"
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
                placeholder="SS-0000000001, name, or phone"
                className="w-full rounded-full border border-[rgba(30,30,28,0.18)] bg-[#f7f7f5] pl-8 pr-3 py-1.5 text-xs"
              />
            </label>
            <button
              type="submit"
              className="shrink-0 rounded-full bg-[#292f21] px-4 py-1.5 text-xs font-semibold text-white hover:bg-black"
            >
              Search
            </button>
          </div>
        </form>

        {/* Actionable Telemetry Grid (click any KPI card to jump straight to that queue) */}
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {kpiCards.map((kpi) => {
            const Icon = kpi.icon;
            return (
              <button
                key={kpi.label}
                type="button"
                onClick={() => setTab(kpi.tabTarget)}
                className="ss-card-hover flex flex-col justify-between rounded-[20px] border border-black/[0.08] bg-white p-4 text-left shadow-[0_10px_26px_-12px_rgba(18,22,16,0.08)] transition hover:border-[#485735]/40"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#686c68]">
                    {kpi.label}
                  </span>
                  <span
                    className={`inline-flex h-6 w-6 items-center justify-center rounded-lg ${kpi.tone === "warn"
                      ? "bg-[#fff4e5] text-[#8a581c]"
                      : "bg-[#f2f8ef] text-[#485735]"
                      }`}
                  >
                    <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                </div>
                <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[#1e1e1c]">
                  {kpi.val}
                </div>
              </button>
            );
          })}
        </section>

        {feedback && (
          <div
            role={feedback.kind === "err" ? "alert" : "status"}
            className={`rounded-2xl border px-4 py-3 text-sm ${feedback.kind === "err"
              ? "border-[#b43c3c]/30 bg-[#fff2f2] text-[#8b2828]"
              : "border-[#485735]/30 bg-[#f4fdf6] text-[#292f21]"
              }`}
          >
            {feedback.msg}
          </div>
        )}

        {/* TAB 1: WITHDRAWALS & DUAL APPROVAL */}
        {tab === "withdrawals" && (
          <section className="rounded-[24px] bg-white border border-[rgba(30,30,28,0.09)] p-6 shadow-[var(--ss-shadow-card)] space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-medium text-[#1e1e1c]">
                  Protected Commitment Unlock &amp; Withdrawal Queue
                </h2>
                <p className="text-xs text-[#585c58]">
                  Dual-Person Approval enforced: the operator executing Second Approval MUST be distinct
                  from the operator who signed First Approval.
                </p>
              </div>
              <input
                aria-label="Operator decision note"
                value={opNote}
                onChange={(e) => setOpNote(e.target.value)}
                placeholder="Audit note attached to decision"
                className="w-full sm:w-80 rounded-xl border border-[rgba(30,30,28,0.18)] px-3 py-1.5 text-xs"
              />
            </div>

            <div className="space-y-3">
              {withdrawals.length === 0 ? (
                <p className="text-sm text-[#585c58]">No withdrawal requests currently in queue.</p>
              ) : (
                withdrawals.map((w) => (
                  <div
                    key={w.id}
                    className="rounded-2xl border border-[rgba(30,30,28,0.1)] bg-[#f7f7f5] p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-semibold text-[#1e1e1c]">
                            {w.request_reference}
                          </span>
                          <span className="text-xs text-[#585c58]">
                            {w.customer_code} · {w.full_legal_name}
                          </span>
                          {w.is_early_emergency_request && (
                            <span className="rounded-full bg-[#e9eef7] px-2 py-0.5 text-[10px] font-semibold text-[#233754]">
                              Emergency Fund · Early Withdrawal
                              {w.emergency_pocket_name ? ` (${w.emergency_pocket_name})` : ""}
                            </span>
                          )}
                          {w.is_medical_emergency && (
                            <span className="rounded-full bg-[#fdecec] px-2 py-0.5 text-[10px] font-medium text-[#8b2828]">
                              Medical Emergency Expedited
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-xs text-[#1e1e1c]">
                          Amount: <strong className="tabular-nums">{formatInrPaise(w.requested_amount_paise)}</strong> —{" "}
                          {w.reason}
                          {w.emergency_maturity_date ? (
                            <span className="ml-2 text-[11px] text-[#686c68]">
                              (Locked until {w.emergency_maturity_date})
                            </span>
                          ) : null}
                        </p>
                      </div>
                      <span className="rounded-full bg-white border border-[rgba(30,30,28,0.14)] px-3 py-1 text-xs font-medium text-[#292f21]">
                        {w.status}
                      </span>
                    </div>

                    {(w.approvals?.length ?? 0) > 0 && (
                      <div className="flex flex-wrap gap-2 text-[11px]">
                        {w.approvals?.map((app, i) => (
                          <span
                            key={`${w.id}-app-${i}`}
                            className="rounded-xl bg-white border border-[rgba(30,30,28,0.1)] px-2.5 py-1 text-[#292f21]"
                          >
                            {app.stage}: <strong>{app.adminCode}</strong> ({app.decision})
                          </span>
                        ))}
                      </div>
                    )}

                    {["UNDER_REVIEW", "SLA_ESCALATED"].includes(w.status) && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {w.is_early_emergency_request ? (
                          <button
                            type="button"
                            onClick={() => void handleWithdrawalDecision(w.id, "APPROVE_EMERGENCY")}
                            className="rounded-full bg-[#485735] px-4 py-1.5 text-xs font-medium text-white hover:bg-[#292f21]"
                          >
                            Verify &amp; Approve Withdrawal
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void handleWithdrawalDecision(w.id, "FIRST_APPROVAL")}
                            className="rounded-full bg-[#485735] px-4 py-1.5 text-xs font-medium text-white hover:bg-[#292f21]"
                          >
                            Sign First Approval
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleWithdrawalDecision(w.id, "REJECT")}
                          className="rounded-full border border-[#b43c3c]/40 bg-white px-4 py-1.5 text-xs font-medium text-[#8b2828]"
                        >
                          Reject Request
                        </button>
                      </div>
                    )}

                    {w.status === "DUAL_APPROVAL_PENDING" && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => void handleWithdrawalDecision(w.id, "SECOND_APPROVAL")}
                          className="rounded-full bg-[#292f21] px-4 py-1.5 text-xs font-medium text-white hover:bg-black"
                        >
                          Sign Second Approval (Release)
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleWithdrawalDecision(w.id, "REJECT")}
                          className="rounded-full border border-[#b43c3c]/40 bg-white px-4 py-1.5 text-xs font-medium text-[#8b2828]"
                        >
                          Reject Request
                        </button>
                      </div>
                    )}

                    {w.status === "APPROVED" && (
                      <div className="inline-flex items-center gap-1.5 rounded-full bg-[#e9f5eb] border border-[#485735]/25 px-3 py-1 text-[11px] font-medium text-[#292f21]">
                        <CheckCircle2 className="h-3.5 w-3.5 text-[#485735]" aria-hidden="true" />
                        <span>
                          {w.is_early_emergency_request
                            ? "Verified & approved — customer can now withdraw from Emergency Fund"
                            : "Both admin approvals complete — unlocked for customer withdrawal"}
                        </span>
                      </div>
                    )}

                    {w.status === "COOLING_OFF" && (
                      <p className="text-[11px] text-[#686c68]">
                        Cooling-off window active — request will enter Stage 1 review automatically when cooling completes.
                      </p>
                    )}
                  </div>
                ))
              )}
            </div>
          </section>
        )}

        {/* TAB 2: CUSTOMER SEARCH & MASKED OVERVIEW */}
        {tab === "customers" && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <section className="lg:col-span-5 rounded-[24px] bg-white border border-[rgba(30,30,28,0.09)] p-6 shadow-[var(--ss-shadow-card)] space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-lg font-medium text-[#1e1e1c]">Customer Directory (SS-*)</h2>
                <label className="relative flex items-center">
                  <Search className="h-3.5 w-3.5 text-[#686c68] absolute left-3" />
                  <input
                    type="search"
                    value={searchQ}
                    onChange={(e) => setSearchQ(e.target.value)}
                    placeholder="SS-0000000001 or name"
                    className="rounded-full border border-[rgba(30,30,28,0.18)] bg-[#f7f7f5] pl-8 pr-3 py-1.5 text-xs"
                  />
                </label>
              </div>

              <div className="space-y-2 max-h-[480px] overflow-y-auto">
                {(overview?.customers ?? []).map((c) => (
                  <button
                    key={c.customerCode}
                    type="button"
                    onClick={() => setSelectedCode(c.customerCode)}
                    className={`w-full text-left rounded-2xl border p-3.5 text-xs transition-colors ${selectedCode === c.customerCode
                      ? "border-[#485735] bg-[#f4fdf6]"
                      : "border-[rgba(30,30,28,0.08)] bg-[#f7f7f5] hover:bg-white"
                      }`}
                  >
                    <div className="flex items-center justify-between">
                      <strong className="font-mono text-[#1e1e1c]">{c.customerCode}</strong>
                      <span className="rounded-full bg-white px-2 py-0.5 text-[10px] text-[#292f21]">
                        {c.status}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 font-medium text-[#1e1e1c]">
                      <span>{c.fullLegalName}</span>
                      {c.legalNameVerified && <KycVerifiedTick />}
                    </div>
                    <div className="mt-0.5 text-[#686c68]">
                      {c.phoneMasked} · {c.emailMasked}
                    </div>
                  </button>
                ))}
              </div>
            </section>

            <section className="lg:col-span-7 space-y-4">
              {overview?.customerOverview ? (
                <>
                  <div className="rounded-[24px] bg-white border border-[rgba(30,30,28,0.09)] p-6 shadow-[var(--ss-shadow-card)] space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex items-center gap-3.5">
                        {overview.customerOverview.profilePhotoObjectKey &&
                        overview.customerOverview.profilePhotoObjectKey.startsWith("data:image/") ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={overview.customerOverview.profilePhotoObjectKey}
                            alt={overview.customerOverview.fullLegalName}
                            className="h-12 w-12 rounded-2xl border border-black/10 object-cover"
                          />
                        ) : (
                          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#292f21] text-sm font-semibold text-[#ededd2]">
                            {overview.customerOverview.fullLegalName.slice(0, 2).toUpperCase()}
                          </span>
                        )}
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs font-semibold text-[#485735]">
                              {overview.customerOverview.customerCode}
                            </span>
                            {overview.customerOverview.legalNameVerified && (
                              <KycVerifiedTick label="✓ KYC Verified" />
                            )}
                          </div>
                          <h3 className="text-xl font-normal text-[#1e1e1c]">
                            {overview.customerOverview.fullLegalName}
                          </h3>
                          <p className="text-xs text-[#585c58] mt-0.5">
                            {overview.customerOverview.professionGroup || overview.customerOverview.occupation || "Customer"} ·{" "}
                            {overview.customerOverview.incomeRange || "Variable"}
                          </p>
                          <p className="text-[11px] text-[#686c68] mt-0.5">
                            Masked Contacts: {overview.customerOverview.phoneMasked} ·{" "}
                            {overview.customerOverview.emailMasked} ·{" "}
                            {[overview.customerOverview.city, overview.customerOverview.state, overview.customerOverview.pinCode]
                              .filter(Boolean)
                              .join(", ") || "India"}
                          </p>
                        </div>
                      </div>
                      <span className="rounded-full bg-[#f4fdf6] border border-[#485735]/20 px-3 py-1 text-[10.5px] font-semibold text-[#485735]">
                        ADM-04 FULL PORTAL VIEW (READ-ONLY)
                      </span>
                    </div>
                  </div>

                  <SixBalanceTaxonomyGrid
                    balances={overview.customerOverview.sixBalances}
                    environment="ADMIN_INSPECTION"
                    columns={2}
                  />

                  {/* Goals: Money Saved, Remaining & Days Left (ADM-04) */}
                  <div className="rounded-[24px] bg-white border border-[rgba(30,30,28,0.09)] p-5 shadow-sm space-y-3">
                    <h4 className="text-sm font-semibold text-[#1e1e1c]">
                      Customer Goals, Saved Progress &amp; Days Left (ADM-04)
                    </h4>
                    {(overview.customerOverview.goals ?? []).length === 0 ? (
                      <p className="text-xs text-[#585c58]">No active savings goals for this customer.</p>
                    ) : (
                      <div className="space-y-3">
                        {overview.customerOverview.goals.map((g) => (
                          <div key={g.id} className="rounded-2xl border border-black/10 bg-[#f7f7f5] p-4 text-xs space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-semibold text-[#1e1e1c]">{g.goal_name}</span>
                              <span className="rounded-full bg-white px-2.5 py-0.5 font-mono text-[10.5px] text-[#485735]">
                                {g.status} · {g.daysLeft} days left · {g.progressPercent}%
                              </span>
                            </div>
                            <div className="grid grid-cols-3 gap-2 font-mono">
                              <div>
                                <span className="text-[10px] font-sans text-[#585c58]">Target</span>
                                <p className="font-semibold text-[#1e1e1c]">{formatInrPaise(g.target_amount_paise)}</p>
                              </div>
                              <div>
                                <span className="text-[10px] font-sans text-[#585c58]">Saved So Far</span>
                                <p className="font-semibold text-[#485735]">{formatInrPaise(g.savedSoFarPaise)}</p>
                              </div>
                              <div>
                                <span className="text-[10px] font-sans text-[#585c58]">Daily Target</span>
                                <p className="font-semibold text-[#1e1e1c]">{formatInrPaise(g.dailyTargetPaise)}/d</p>
                              </div>
                            </div>
                            {(g.categories?.length ?? 0) > 0 && (
                              <div className="flex flex-wrap gap-1.5 border-t border-black/10 pt-2">
                                {g.categories?.slice(0, 8).map((c) => (
                                  <span key={c.id} className="rounded-full bg-white px-2.5 py-0.5 text-[10.5px] text-[#292f21]">
                                    {c.category_name}: {formatInrPaise(c.allocated_paise)}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Direct Unlock Controls inside Customer View (ADM-05 & ADM-06) */}
                  {(overview.customerOverview.withdrawalRequests?.length ?? 0) > 0 && (
                    <div className="rounded-[24px] bg-white border border-[#485735]/30 p-5 shadow-sm space-y-3">
                      <h4 className="text-sm font-semibold text-[#1e1e1c]">
                        ADM-05 · Customer Unlock Requests (Approve / Notify User)
                      </h4>
                      <div className="space-y-2.5">
                        {overview.customerOverview.withdrawalRequests?.map((w) => (
                          <div key={w.id} className="rounded-2xl border border-black/10 bg-[#f7f7f5] p-3.5 text-xs space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-mono font-semibold">{w.request_reference}</span>
                              <span className="rounded-full bg-white px-2.5 py-0.5 font-medium text-[#292f21]">{w.status}</span>
                            </div>
                            <p>
                              Amount: <strong className="font-mono">{formatInrPaise(w.requested_amount_paise)}</strong> — {w.reason}
                            </p>
                            {!["RELEASED", "REJECTED", "CANCELLED", "APPROVED", "COMPLETED"].includes(w.status) && (
                              <div className="flex flex-wrap gap-2">
                                <button
                                  type="button"
                                  onClick={() => void handleWithdrawalDecision(w.id, "FIRST_APPROVAL")}
                                  className="rounded-full bg-[#485735] px-3.5 py-1 text-[11px] font-medium text-white"
                                >
                                  Sign First Approval
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleWithdrawalDecision(w.id, "SECOND_APPROVAL")}
                                  className="rounded-full bg-[#292f21] px-3.5 py-1 text-[11px] font-medium text-white"
                                >
                                  Unlock &amp; Notify Customer (2nd Signoff)
                                </button>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Recent Daily Saves + Receivables Summary */}
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="rounded-2xl border border-black/10 bg-white p-4 text-xs space-y-2">
                      <h4 className="font-semibold text-[#1e1e1c]">Recent Calendar Marks</h4>
                      {(overview.customerOverview.calendarEntries?.length ?? 0) === 0 ? (
                        <p className="text-[#585c58]">No daily marks recorded yet.</p>
                      ) : (
                        overview.customerOverview.calendarEntries?.slice(0, 5).map((ce) => (
                          <div key={ce.id} className="flex justify-between text-[11px]">
                            <span>{ce.entry_date} · {ce.category_name}</span>
                            <span className="font-mono font-medium">{formatInrPaise(ce.amount_paise)}</span>
                          </div>
                        ))
                      )}
                    </div>
                    <div className="rounded-2xl border border-black/10 bg-white p-4 text-xs space-y-2">
                      <h4 className="font-semibold text-[#1e1e1c]">Emergency Pockets &amp; Money to Collect</h4>
                      {(overview.customerOverview.emergencyPockets ?? []).map((ep) => (
                        <div key={ep.id} className="text-[11px] text-[#2f5d24]">
                          Emergency Reserve: <strong>{ep.pocket_name}</strong> ({ep.contribution_frequency})
                        </div>
                      ))}
                      <div className="border-t border-black/10 pt-2 text-[11px] text-[#585c58]">
                        Money to Collect Payers: <strong>{overview.customerOverview.receivablesSummary?.active_count ?? "0"}</strong> ·{" "}
                        Outstanding:{" "}
                        <strong className="font-mono text-[#1e1e1c]">
                          {formatInrPaise(overview.customerOverview.receivablesSummary?.outstanding_paise ?? "0")}
                        </strong>
                      </div>
                    </div>
                  </div>
                </>
              ) : (
                <div className="rounded-[24px] bg-white border border-[rgba(30,30,28,0.09)] p-6 text-sm text-[#585c58]">
                  Search by Customer ID or select a customer from the directory to view their full savings portal, money saved, and days left.
                </div>
              )}
            </section>
          </div>
        )}

        {/* TAB 3: KYC REVIEW */}
        {tab === "kyc" && (
          <section className="rounded-[24px] bg-white border border-[rgba(30,30,28,0.09)] p-6 shadow-[var(--ss-shadow-card)] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-medium text-[#1e1e1c]">
                  KYC Verification Queue (Admin-Only Protected Gov ID Review)
                </h2>
                <p className="text-xs text-[#585c58]">
                  Supporting government ID documents uploaded by users are AES-256-GCM encrypted and
                  viewable <strong>exclusively here</strong> inside the watermarked, anti-capture viewer.
                  Downloads, printing, and capture shortcuts are blocked; every view is logged to the SHA-256 Audit Chain.
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#485735]/30 bg-[#f4fdf6] px-3 py-1 text-[11px] font-semibold text-[#292f21]">
                <Lock className="h-3 w-3 text-[#485735]" aria-hidden="true" />
                <span>View-Only · No Screenshot Mode</span>
              </span>
            </div>

            <div className="space-y-3">
              {(overview?.kycCases ?? []).map((k) => (
                <div
                  key={k.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[rgba(30,30,28,0.08)] bg-[#f7f7f5] p-4 text-xs"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 font-medium text-[#1e1e1c]">
                      <span>
                        {k.customer_code} · {k.full_legal_name} ({k.document_type})
                      </span>
                      {k.status === "VERIFIED" ? (
                        <KycVerifiedTick label="✓ VERIFIED" />
                      ) : (
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            k.status === "UNDER_REVIEW" || k.status === "SUBMITTED"
                              ? "bg-amber-100 text-amber-900"
                              : "bg-red-100 text-red-800"
                          }`}
                        >
                          {k.status}
                        </span>
                      )}
                    </div>
                    <div className="text-[#585c58]">
                      Ref:{" "}
                      <span className="font-mono">
                        {k.has_pan_document && k.has_identity_document
                          ? `PAN ${k.pan_number_masked || "MASKED"} · ${k.identity_doc_type || "ID"}`
                          : k.document_number_masked || k.masked_identifier || k.provider_case_reference}
                      </span>{" "}
                      · Method: {k.verification_method}
                      {k.has_pan_document ? (
                        <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-white border border-[#485735]/25 px-2 py-0.5 text-[10px] font-semibold text-[#292f21]">
                          <Lock className="h-2.5 w-2.5 text-[#485735]" aria-hidden="true" />
                          PAN Card
                        </span>
                      ) : null}
                      {k.has_identity_document ? (
                        <span className="ml-1.5 inline-flex items-center gap-1 rounded-full bg-white border border-[#485735]/25 px-2 py-0.5 text-[10px] font-semibold text-[#292f21]">
                          <Lock className="h-2.5 w-2.5 text-[#485735]" aria-hidden="true" />
                          {k.identity_doc_type || "Identity Card"}
                        </span>
                      ) : null}
                      {!k.has_pan_document && !k.has_identity_document && k.has_uploaded_document ? (
                        <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-white border border-[#485735]/25 px-2 py-0.5 text-[10px] font-semibold text-[#292f21]">
                          <Lock className="h-2.5 w-2.5 text-[#485735]" aria-hidden="true" />
                          Encrypted Doc ({k.uploaded_doc_mime?.replace("image/", "").replace("application/", "").toUpperCase()}
                          {k.uploaded_doc_size ? ` · ${Math.max(1, Math.round(k.uploaded_doc_size / 1024))} KB` : ""})
                        </span>
                      ) : null}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {k.has_pan_document && (
                      <button
                        type="button"
                        onClick={() => openKycViewer(k, "PAN_CARD")}
                        className="inline-flex items-center gap-1.5 rounded-full border border-[#485735] bg-[#eef5e6] px-3.5 py-1.5 font-semibold text-[#292f21] hover:bg-[#dfeacc]"
                      >
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>View PAN Card</span>
                      </button>
                    )}
                    {k.has_identity_document && (
                      <button
                        type="button"
                        onClick={() => openKycViewer(k, "IDENTITY_CARD")}
                        className="inline-flex items-center gap-1.5 rounded-full border border-[#233754]/40 bg-[#edf2fa] px-3.5 py-1.5 font-semibold text-[#233754] hover:bg-[#dce6f5]"
                      >
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>View Identity Card</span>
                      </button>
                    )}
                    {!k.has_pan_document && !k.has_identity_document && k.has_uploaded_document && (
                      <button
                        type="button"
                        onClick={() => openKycViewer(k, "IDENTITY_CARD")}
                        className="inline-flex items-center gap-1.5 rounded-full border border-[#485735] bg-[#eef5e6] px-3.5 py-1.5 font-semibold text-[#292f21] hover:bg-[#dfeacc]"
                      >
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>View Protected ID</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        void postOverviewAction(
                          {
                            action: "KYC_DECISION",
                            caseId: k.id,
                            decision: "VERIFIED",
                            reason: opNote,
                          },
                          `Marked KYC verified with ✓ badge for ${k.customer_code}.`,
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-full bg-[#292f21] px-3.5 py-1.5 font-medium text-white hover:bg-[#1f5c2d]"
                    >
                      <BadgeCheck className="h-3.5 w-3.5 text-[#86efac]" aria-hidden="true" />
                      <span>Approve KYC</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void postOverviewAction(
                          {
                            action: "KYC_DECISION",
                            caseId: k.id,
                            decision: "CORRECTION_REQUIRED",
                            reason: opNote,
                          },
                          `Requested KYC correction for ${k.customer_code}.`,
                        )
                      }
                      className="rounded-full border border-[rgba(30,30,28,0.2)] bg-white px-3.5 py-1.5 text-[#1e1e1c]"
                    >
                      Correction Needed
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* TAB 4: RECONCILIATION & OUTBOX WORKERS */}
        {tab === "recon" && (
          <section className="rounded-[24px] bg-white border border-[rgba(30,30,28,0.09)] p-6 shadow-[var(--ss-shadow-card)] space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-medium text-[#1e1e1c]">
                  Provider Reconciliation &amp; Scheduled Workers
                </h2>
                <p className="text-xs text-[#585c58]">
                  Trigger IST daily target rollover, receivable due-date carry-forward, and SLA expiry
                  escalation workers on demand.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  void postOverviewAction(
                    { action: "RUN_WORKERS" },
                    "Executed scheduled outbox, IST rollover, receivables carry-forward, and SLA checks.",
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-full bg-[#292f21] px-4 py-2 text-xs font-medium text-white hover:bg-[#485735]"
              >
                <Play className="h-3.5 w-3.5" />
                Run Scheduled Workers Now
              </button>
            </div>

            <div className="space-y-2.5">
              {(overview?.reconciliationCases ?? []).map((rc) => (
                <div
                  key={rc.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[rgba(30,30,28,0.08)] bg-[#f7f7f5] p-4 text-xs"
                >
                  <div>
                    <div className="font-mono font-medium text-[#1e1e1c]">
                      {rc.provider_name} · {rc.provider_transaction_reference} ({rc.status})
                    </div>
                    <div className="text-[#585c58]">
                      Expected {formatInrPaise(rc.expected_amount_paise)} vs Provider{" "}
                      {formatInrPaise(rc.provider_amount_paise)} · {rc.reconciliation_result}
                    </div>
                  </div>
                  {rc.status === "OPEN" && (
                    <button
                      type="button"
                      onClick={() =>
                        void postOverviewAction(
                          {
                            action: "RESOLVE_RECONCILIATION",
                            caseId: rc.id,
                            resolutionNotes: opNote,
                          },
                          `Resolved reconciliation case ${rc.provider_transaction_reference}.`,
                        )
                      }
                      className="rounded-full bg-[#292f21] px-3.5 py-1.5 text-white"
                    >
                      Resolve Mismatch
                    </button>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}

        {/* TAB 5: SUPPORT TICKETS */}
        {tab === "support" && (
          <section className="rounded-[24px] bg-white border border-[rgba(30,30,28,0.09)] p-6 shadow-[var(--ss-shadow-card)] space-y-4">
            <h2 className="text-lg font-medium text-[#1e1e1c]">Customer Support Escalations</h2>
            <div className="space-y-3">
              {(overview?.supportTickets ?? []).map((st) => (
                <div
                  key={st.id}
                  className="rounded-2xl border border-[rgba(30,30,28,0.08)] bg-[#f7f7f5] p-4 text-xs space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono font-medium text-[#1e1e1c]">
                      {st.ticket_reference} · {st.customer_code} · {st.category_label}
                    </span>
                    <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#292f21]">
                      {st.status} ({st.priority})
                    </span>
                  </div>
                  <p className="text-[#585c58]">{st.description}</p>
                  {st.status !== "RESOLVED" && (
                    <button
                      type="button"
                      onClick={() =>
                        void postOverviewAction(
                          {
                            action: "RESOLVE_SUPPORT_TICKET",
                            ticketId: st.id,
                            resolutionSummary: opNote,
                          },
                          `Resolved ticket ${st.ticket_reference}.`,
                        )
                      }
                      className="rounded-full bg-[#292f21] px-3.5 py-1.5 text-white"
                    >
                      Mark Resolved with Note
                    </button>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}

        {/* TAB 6: SHA-256 HASH-CHAINED AUDIT LOGS */}
        {tab === "audit" && (
          <section className="rounded-[24px] bg-white border border-[rgba(30,30,28,0.09)] p-6 shadow-[var(--ss-shadow-card)] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <DatabaseZap className="h-4 w-4 text-[#485735]" />
                <h2 className="text-lg font-medium text-[#1e1e1c]">Tamper-Evident Audit Chain</h2>
              </div>
              {overview && (
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ${overview.auditIntegrity.valid
                    ? "bg-[#e9f5eb] text-[#292f21]"
                    : "bg-[#fdecec] text-[#8b2828]"
                    }`}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {overview.auditIntegrity.valid
                    ? `SHA-256 Chain Intact (${overview.auditIntegrity.checkedCount} entries)`
                    : `Broken at seq ${overview.auditIntegrity.brokenAtSequence}`}
                </span>
              )}
            </div>

            <div className="ss-table-wrapper ss-responsive-table">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[rgba(30,30,28,0.1)] text-[10px] uppercase tracking-[0.14em] text-[#686c68]">
                    <th className="py-2 pr-2">Seq #</th>
                    <th className="py-2 px-2">Actor</th>
                    <th className="py-2 px-2">Action / Resource</th>
                    <th className="py-2 px-2">Record Hash (prefix)</th>
                    <th className="py-2 pl-2 text-right">Timestamp</th>
                  </tr>
                </thead>
                <tbody>
                  {(overview?.auditLogs ?? []).map((row) => (
                    <tr key={row.id} className="border-b border-[rgba(30,30,28,0.06)]">
                      <td data-label="Seq #" className="py-2 pr-2 font-mono">{row.sequence_number}</td>
                      <td data-label="Actor" className="py-2 px-2">{row.actor_type}</td>
                      <td data-label="Action" className="py-2 px-2">
                        <strong>{row.action}</strong> ({row.resource_type})
                      </td>
                      <td data-label="Hash" className="py-2 px-2 font-mono text-[11px] text-[#585c58]">
                        {row.record_hash_hex?.slice(0, 20)}…
                      </td>
                      <td data-label="Time" className="py-2 pl-2 text-right text-[#686c68]">
                        {new Date(row.occurred_at).toLocaleString("en-IN")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* TAB 7: 7-ACTIVE-ADMIN SEAT GOVERNANCE */}
        {tab === "governance" && (
          <section className="rounded-[24px] bg-white border border-[rgba(30,30,28,0.09)] p-6 shadow-[var(--ss-shadow-card)] space-y-5">
            {govForbidden ? (
              <div className="flex items-start gap-3 rounded-2xl bg-[#fff5e4] border border-[#c5ac87]/60 p-4 text-xs text-[#5c4322]">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <div>
                  <strong>SUPER_ADMIN Role Required:</strong> Only seat ADM-001 (Super Admin) can
                  view or modify the 7-seat governance table. Use Switch Operator to test with{" "}
                  <code>superadmin@suresavings.in</code>.
                </div>
              </div>
            ) : governance ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-medium text-[#1e1e1c]">
                      PostgreSQL Enforced 7-Active-Admin Seat Governance
                    </h2>
                    <p className="text-xs text-[#585c58]">
                      Trigger <code className="text-[11px]">enforce_admin_seat_limit()</code> acquires
                      advisory lock 740027 and strictly blocks activating an 8th seat at the database
                      layer.
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#292f21] px-4 py-1.5 text-xs font-medium text-white">
                    <Users className="h-3.5 w-3.5 text-[#a9b77f]" />
                    {governance.activeSeats} / {governance.maxSeats} Active Seats ({governance.availableSeats}{" "}
                    open)
                  </span>
                </div>

                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const ok = await postGovernanceAction(
                      {
                        action: "INVITE_AND_ACTIVATE",
                        displayName: newAdmName,
                        email: newAdmEmail,
                        roleCode: newAdmRole,
                        activateImmediately: true,
                      },
                      `Provisioned and activated ${newAdmName} (${newAdmRole}).`,
                    );
                    if (ok) {
                      setNewAdmName("");
                      setNewAdmEmail("");
                    }
                  }}
                  className="grid grid-cols-1 gap-3 sm:grid-cols-4 rounded-2xl bg-[#f7f7f5] border border-[rgba(30,30,28,0.08)] p-4"
                >
                  <input
                    aria-label="New admin display name"
                    required
                    value={newAdmName}
                    onChange={(e) => setNewAdmName(e.target.value)}
                    placeholder="Full Name"
                    className="rounded-xl border border-[rgba(30,30,28,0.18)] bg-white px-3 py-2 text-xs"
                  />
                  <input
                    aria-label="New admin institutional email"
                    type="email"
                    required
                    value={newAdmEmail}
                    onChange={(e) => setNewAdmEmail(e.target.value)}
                    placeholder="operator@suresavings.in"
                    className="rounded-xl border border-[rgba(30,30,28,0.18)] bg-white px-3 py-2 text-xs"
                  />
                  <select
                    aria-label="Admin role"
                    value={newAdmRole}
                    onChange={(e) => setNewAdmRole(e.target.value as typeof newAdmRole)}
                    className="rounded-xl border border-[rgba(30,30,28,0.18)] bg-white px-3 py-2 text-xs"
                  >
                    <option value="FINANCIAL_APPROVER">FINANCIAL_APPROVER</option>
                    <option value="KYC_REVIEWER">KYC_REVIEWER</option>
                    <option value="OPERATIONS_REVIEWER">OPERATIONS_REVIEWER</option>
                    <option value="SUPPORT_AGENT">SUPPORT_AGENT</option>
                    <option value="SUPER_ADMIN">SUPER_ADMIN</option>
                  </select>
                  <button
                    type="submit"
                    className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[#292f21] px-4 py-2 text-xs font-medium text-white hover:bg-[#485735]"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    Provision Seat
                  </button>
                </form>

                <div className="space-y-2">
                  {governance.accounts.map((acc) => (
                    <div
                      key={acc.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[rgba(30,30,28,0.08)] bg-[#f7f7f5] px-4 py-3 text-xs"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-semibold text-[#1e1e1c]">
                            {acc.admin_code}
                          </span>
                          <span className="font-medium text-[#1e1e1c]">{acc.display_name}</span>
                          <span className="rounded-full bg-white px-2 py-0.5 text-[10px] text-[#485735]">
                            {acc.roles.join(", ")}
                          </span>
                        </div>
                        <div className="text-[#686c68]">
                          {acc.email} · Seat #{acc.seat_number ?? "Unassigned"} ·{" "}
                          <strong>{acc.status}</strong>
                        </div>
                      </div>
                      <div className="flex gap-2">
                        {acc.status !== "ACTIVE" ? (
                          <button
                            type="button"
                            onClick={() =>
                              void postGovernanceAction(
                                { action: "ACTIVATE_ADMIN", adminId: acc.id },
                                `Activated seat for ${acc.admin_code}.`,
                              )
                            }
                            className="rounded-full bg-[#292f21] px-3.5 py-1.5 text-white"
                          >
                            Activate Seat
                          </button>
                        ) : (
                          acc.admin_code !== "ADM-001" && (
                            <button
                              type="button"
                              onClick={() =>
                                void postGovernanceAction(
                                  {
                                    action: "SUSPEND_ADMIN",
                                    adminId: acc.id,
                                    reason: "Seat rotation by SuperAdmin",
                                  },
                                  `Suspended ${acc.admin_code}; seat freed inside 7-seat pool.`,
                                )
                              }
                              className="rounded-full border border-[#b43c3c]/30 bg-white px-3.5 py-1.5 text-[#8b2828]"
                            >
                              Suspend Seat
                            </button>
                          )
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </>
            ) : null}
          </section>
        )}

        {/* TAB 8: ADMIN ACCOUNT SETTINGS & PERMANENT ACCOUNT DELETION */}
        {tab === "settings" && (
          <section className="rounded-[24px] bg-white border border-[rgba(30,30,28,0.09)] p-6 shadow-[var(--ss-shadow-card)] space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[rgba(30,30,28,0.08)] pb-4">
              <div className="flex items-center gap-3.5">
                {adminAccount?.profilePhotoDataUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={adminAccount.profilePhotoDataUrl}
                    alt={adminAccount.displayName}
                    className="h-14 w-14 rounded-2xl border border-[#485735]/30 object-cover"
                  />
                ) : (
                  <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#292f21] text-base font-semibold text-[#ededd2]">
                    {adminAccount?.displayName?.slice(0, 2).toUpperCase() ?? "AD"}
                  </span>
                )}
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-[#485735]">
                      {adminAccount?.adminCode ?? "ADM"}
                    </span>
                    <span className="rounded-full bg-[#e9f5eb] px-2.5 py-0.5 text-[10px] font-semibold text-[#292f21]">
                      Seat #{adminAccount?.seatNumber ?? "—"} of {adminAccount?.maxSeats ?? 7}
                    </span>
                  </div>
                  <h2 className="text-lg font-medium text-[#1e1e1c]">
                    {adminAccount?.displayName ?? "Administrator"} — Account Settings
                  </h2>
                  <p className="text-xs text-[#585c58]">
                    Roles: {(adminAccount?.roles ?? []).join(", ") || "Active Governance"}
                  </p>
                </div>
              </div>
            </div>

            {/* Verified Identity & Permanent Email Overview */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="rounded-2xl border border-[rgba(30,30,28,0.08)] bg-[#f7f7f5] p-5 space-y-3">
                <h3 className="text-sm font-semibold text-[#1e1e1c]">
                  Profile &amp; Permanent Email Settings
                </h3>

                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <label htmlFor="adm-set-email" className="text-xs font-semibold text-[#1e1e1c]">
                      Registered Admin Email ID
                    </label>
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#e9f5eb] px-2 py-0.5 text-[10px] font-semibold text-[#292f21]">
                      <Lock className="h-3 w-3" />
                      Permanent · Cannot Be Changed
                    </span>
                  </div>
                  <input
                    id="adm-set-email"
                    type="email"
                    disabled
                    value={adminAccount?.email ?? ""}
                    className="w-full rounded-xl border border-black/10 bg-[#eef1ea] px-3 py-2 text-xs text-[#494e47]"
                  />
                </div>

                <div>
                  <label htmlFor="adm-set-name" className="mb-1 block text-xs font-semibold text-[#1e1e1c]">
                    Full Name
                  </label>
                  <input
                    id="adm-set-name"
                    value={admEditName}
                    onChange={(e) => setAdmEditName(e.target.value)}
                    className="w-full rounded-xl border border-black/15 bg-white px-3 py-2 text-xs"
                  />
                </div>

                <div>
                  <label htmlFor="adm-set-phone" className="mb-1 block text-xs font-semibold text-[#1e1e1c]">
                    Mobile Number (+91 · Editable &amp; Unique)
                  </label>
                  <input
                    id="adm-set-phone"
                    value={admEditPhone}
                    onChange={(e) => setAdmEditPhone(e.target.value)}
                    placeholder="+91 98XXXXXXXX"
                    className="w-full rounded-xl border border-black/15 bg-white px-3 py-2 text-xs"
                  />
                </div>

                <button
                  type="button"
                  onClick={async () => {
                    setFeedback(null);
                    const res = await fetch("/api/v1/admin/account", {
                      method: "PATCH",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({
                        displayName: admEditName.trim(),
                        ...(admEditPhone.trim() ? { phone: admEditPhone.trim() } : {}),
                      }),
                    });
                    const json = await res.json();
                    if (!json.success) {
                      setFeedback({ kind: "err", msg: json.error?.message || "Update failed." });
                      return;
                    }
                    setFeedback({
                      kind: "ok",
                      msg: "Admin profile updated. Registered email remains permanent.",
                    });
                    await loadAll();
                  }}
                  className="rounded-full bg-[#292f21] px-4 py-2 text-xs font-semibold text-white hover:bg-[#485735]"
                >
                  Save Profile Changes
                </button>
              </div>

              <div className="rounded-2xl border border-[rgba(30,30,28,0.08)] bg-[#f7f7f5] p-5 space-y-3 text-xs">
                <h3 className="text-sm font-semibold text-[#1e1e1c]">
                  Verified KYC &amp; Portal Credential Records
                </h3>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div className="rounded-xl bg-white p-3 border border-black/[0.06]">
                    <p className="text-[10px] uppercase tracking-[0.12em] text-[#686c68]">
                      Admin Portal Login ID
                    </p>
                    <p className="mt-1 font-mono font-semibold text-[#1e1e1c]">
                      {adminAccount?.portalLoginIdLabel ?? adminAccount?.adminCode ?? "—"}
                    </p>
                  </div>
                  <div className="rounded-xl bg-white p-3 border border-black/[0.06]">
                    <p className="text-[10px] uppercase tracking-[0.12em] text-[#686c68]">
                      Registered Phone
                    </p>
                    <p className="mt-1 font-mono font-semibold text-[#1e1e1c]">
                      {adminAccount?.phoneMasked || "Not added"}
                    </p>
                  </div>
                  <div className="rounded-xl bg-white p-3 border border-black/[0.06]">
                    <p className="text-[10px] uppercase tracking-[0.12em] text-[#686c68]">
                      Government ID ({adminAccount?.govIdType || "Unrecorded"})
                    </p>
                    <p className="mt-1 font-mono font-semibold text-[#1e1e1c]">
                      {adminAccount?.govIdNumberMasked || "Masked / On File"}
                    </p>
                  </div>
                  <div className="rounded-xl bg-white p-3 border border-black/[0.06]">
                    <p className="text-[10px] uppercase tracking-[0.12em] text-[#686c68]">
                      Supporting Identification Document
                    </p>
                    <p className="mt-1 font-mono font-semibold text-[#1e1e1c]">
                      {adminAccount?.supportingDocNumberMasked ? "Uploaded & Verified" : "On File"}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Danger Zone: Permanently Delete Admin Account */}
            <div className="rounded-2xl border border-[#b43c3c]/35 bg-[#fff5f5] p-5 space-y-4">
              <div className="flex items-start gap-3">
                <AlertTriangle className="h-5 w-5 shrink-0 text-[#8b2828] mt-0.5" />
                <div>
                  <h3 className="text-sm font-semibold text-[#8b2828]">
                    Permanently Delete Admin Account
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-[#6b2626]">
                    Deleting your admin account permanently removes your login credentials, profile, email binding, and revokes active admin sessions. Seat #{adminAccount?.seatNumber ?? "—"} will be immediately freed inside the {adminAccount?.maxSeats ?? 7}-seat governance pool so another administrator can register. Existing immutable SHA-256 audit logs remain intact for regulatory traceability.
                  </p>
                </div>
              </div>

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setFeedback(null);
                  setDeleteBusy(true);
                  try {
                    const res = await fetch("/api/v1/admin/account", {
                      method: "DELETE",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({
                        confirmPhrase: deleteConfirmPhrase.trim(),
                        password: deletePassword,
                      }),
                    });
                    const json = await res.json();
                    if (!res.ok || !json.success) {
                      setFeedback({
                        kind: "err",
                        msg: json.error?.message || "Could not permanently delete admin account.",
                      });
                      return;
                    }
                    router.push("/admin");
                  } finally {
                    setDeleteBusy(false);
                  }
                }}
                className="grid grid-cols-1 gap-3 sm:grid-cols-3 items-end"
              >
                <div>
                  <label htmlFor="adm-del-phrase" className="mb-1 block text-xs font-semibold text-[#6b2626]">
                    Type <code className="font-mono">DELETE</code> to confirm
                  </label>
                  <input
                    id="adm-del-phrase"
                    required
                    value={deleteConfirmPhrase}
                    onChange={(e) => setDeleteConfirmPhrase(e.target.value)}
                    placeholder="DELETE"
                    className="w-full rounded-xl border border-[#b43c3c]/35 bg-white px-3 py-2 font-mono text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="adm-del-pass" className="mb-1 block text-xs font-semibold text-[#6b2626]">
                    Current Vault Password
                  </label>
                  <input
                    id="adm-del-pass"
                    type="password"
                    required
                    value={deletePassword}
                    onChange={(e) => setDeletePassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full rounded-xl border border-[#b43c3c]/35 bg-white px-3 py-2 text-xs"
                  />
                </div>
                <button
                  type="submit"
                  disabled={deleteBusy || deleteConfirmPhrase.trim() !== "DELETE" || !deletePassword}
                  className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-full bg-[#8b2828] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#6d1c1c] disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{deleteBusy ? "Deleting Account..." : "Permanently Delete Admin Account"}</span>
                </button>
              </form>
            </div>
          </section>
        )}
      </div>

      {activeKycDoc && (
        <ProtectedKycDocumentViewer
          caseId={activeKycDoc.row.id}
          customerCode={activeKycDoc.row.customer_code}
          customerName={activeKycDoc.row.full_legal_name}
          availableSlots={activeKycDoc.availableSlots}
          initialSlot={activeKycDoc.initialSlot}
          adminCode={adminAccount?.adminCode || "ADMIN"}
          adminEmail={adminAccount?.email || "kyc-desk@suresavings.in"}
          onClose={() => setActiveKycDoc(null)}
          onApprove={async () => {
            await postOverviewAction(
              {
                action: "KYC_DECISION",
                caseId: activeKycDoc.row.id,
                decision: "VERIFIED",
                reason: opNote,
              },
              `Approved PAN Card & Identity Card and granted ✓ Verified badge to ${activeKycDoc.row.customer_code}.`,
            );
          }}
          onRequestCorrection={async () => {
            await postOverviewAction(
              {
                action: "KYC_DECISION",
                caseId: activeKycDoc.row.id,
                decision: "CORRECTION_REQUIRED",
                reason: opNote,
              },
              `Requested KYC document correction for ${activeKycDoc.row.customer_code}.`,
            );
          }}
        />
      )}
    </div>
  );
}
