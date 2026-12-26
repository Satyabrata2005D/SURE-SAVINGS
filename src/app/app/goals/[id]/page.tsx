"use client";

import React, { use, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Calendar as CalendarIcon,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Trash2,
  Users,
} from "lucide-react";
import { formatInrPaise, parseDecimalRupeesToPaise } from "@/domain/money/money";
import { RiveStatePulseBadge } from "@/components/motion/RiveStatePulseBadge";

interface CategoryRow {
  id: string;
  parent_category_id: string | null;
  category_name: string;
  priority_rank: number | null;
  priority_tier: "ESSENTIAL" | "IMPORTANT" | "DESIRABLE" | null;
  is_bill_linked: boolean;
  bill_due_date: string | null;
  allocated_amount_paise?: string;
  allocatedAmountPaise?: string;
}

interface CalendarDayEntry {
  entryId: string;
  categoryId: string;
  categoryName: string;
  amountPaise: string;
  entryType: string;
  notes: string | null;
}

interface CalendarDay {
  date: string;
  selfReportedPaise: string;
  verifiedPaise: string;
  totalPaise?: string;
  dailyTargetReferencePaise: string;
  status: string;
  entries?: CalendarDayEntry[];
}

interface CategoryGuidanceRow {
  categoryId: string;
  categoryName: string;
  allocatedPaise: string;
  savedPaise: string;
  remainingPaise: string;
  suggestedDailyPaise: string;
}

interface CalendarSummary {
  targetPaise: string;
  totalSelfReportedPaise: string;
  totalVerifiedPaise: string;
  totalSavedPaise: string;
  remainingPaise: string;
  remainingDays: number;
  requiredDailyPaise: string;
  completed: boolean;
  progressPercent: number;
}

interface GoalDetailPayload {
  goal: {
    id: string;
    goal_name: string;
    description: string | null;
    target_amount_paise: string;
    start_date: string;
    end_date: string;
    status: string;
    completed_at?: string | null;
  };
  categories: CategoryRow[];
  allocationValidation: {
    status: string;
    targetPaise: string;
    allocatedPaise: string;
    remainingPaise: string;
    canActivate: boolean;
    message: string;
  } | null;
  metrics: {
    selfReportedPaise: string;
    verifiedPaise: string;
    remainingPaise: string;
    remainingDays: number;
    requiredDailyPaise: string;
    affordableDailyPaise: string;
    dailyGapPaise: string;
    feasibility: string;
  };
  recoveryOptions: Array<{
    option: string;
    proposedDays: number;
    proposedDailyPaise: string;
    remainingDailyGapPaise: string;
    feasibleWithinSurplus: boolean;
  }>;
}

export default function GoalDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [detail, setDetail] = useState<GoalDetailPayload | null>(null);
  const [days, setDays] = useState<CalendarDay[]>([]);
  const [categoryGuidance, setCategoryGuidance] = useState<CategoryGuidanceRow[]>([]);
  const [calendarSummary, setCalendarSummary] = useState<CalendarSummary | null>(null);
  const [leafDrafts, setLeafDrafts] = useState<Record<string, string>>({});
  const [participants, setParticipants] = useState<
    Array<{ id: string; display_name: string; relationship_label: string | null; notes: string | null }>
  >([]);
  const [newParticipantName, setNewParticipantName] = useState("");
  const [newParticipantRel, setNewParticipantRel] = useState("");
  const [renamingCatId, setRenamingCatId] = useState<string | null>(null);
  const [renameCatName, setRenameCatName] = useState("");

  // Add category form
  const [newCatName, setNewCatName] = useState("");
  const [newParentId, setNewParentId] = useState("");
  const [newTier, setNewTier] = useState<"ESSENTIAL" | "IMPORTANT" | "DESIRABLE">("ESSENTIAL");
  const [newBillDate, setNewBillDate] = useState("");

  // Calendar entry & real monthly calendar state
  const istToday = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  const [entryDate, setEntryDate] = useState(istToday);
  const [calendarMonth, setCalendarMonth] = useState(() => istToday.slice(0, 7)); // YYYY-MM
  const [entryCatId, setEntryCatId] = useState("");
  const [entryRupees, setEntryRupees] = useState("");
  const [entryNotes, setEntryNotes] = useState("");
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [calendarBusy, setCalendarBusy] = useState(false);

  // Deadline Extend
  const [extendDate, setExtendDate] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);

  async function loadAll() {
    const [dRes, cRes, pRes] = await Promise.all([
      fetch(`/api/v1/goals/${id}`, { cache: "no-store" }),
      fetch(`/api/v1/goals/${id}/calendar`, { cache: "no-store" }),
      fetch(`/api/v1/goals/${id}/participants`, { cache: "no-store" }),
    ]);
    const dJson = await dRes.json();
    const cJson = await cRes.json();
    const pJson = await pRes.json();
    if (pJson.success) {
      setParticipants(pJson.data.participants ?? []);
    }

    if (dJson.success) {
      const payload: GoalDetailPayload = dJson.data;
      setDetail(payload);
      setExtendDate(payload.goal.end_date);
      const drafts: Record<string, string> = {};
      for (const c of payload.categories) {
        const rawPaise = c.allocatedAmountPaise ?? c.allocated_amount_paise ?? "0";
        const parsed = Number(rawPaise);
        drafts[c.id] = Number.isFinite(parsed) ? (parsed / 100).toString() : "0";
      }
      setLeafDrafts(drafts);
      const leaves = payload.categories.filter(
        (c) => !payload.categories.some((other) => other.parent_category_id === c.id),
      );
      if (!entryCatId && leaves.length > 0) setEntryCatId(leaves[0].id);
    }
    if (cJson.success) {
      setDays(cJson.data.days ?? []);
      setCategoryGuidance(cJson.data.categoryGuidance ?? []);
      setCalendarSummary(cJson.data.summary ?? null);
    }
  }

  useEffect(() => {
    void loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  if (!detail) {
    return <p className="text-sm text-[#585c58]">Loading goal workspace…</p>;
  }

  const parentSet = new Set(
    detail.categories.map((c) => c.parent_category_id).filter((x): x is string => Boolean(x)),
  );
  const leaves = detail.categories.filter((c) => !parentSet.has(c.id));

  async function handleAddCategory(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    const res = await fetch(`/api/v1/goals/${id}/categories`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        categoryName: newCatName,
        parentCategoryId: newParentId || null,
        priorityTier: newTier,
        isBillLinked: Boolean(newBillDate),
        billDueDate: newBillDate || undefined,
      }),
    });
    const json = await res.json();
    if (!json.success) {
      setFeedback(json.error?.message ?? "Failed to add category.");
      return;
    }
    setNewCatName("");
    setNewBillDate("");
    setFeedback("Category added. Allocate leaf amounts below and save.");
    await loadAll();
  }

  async function handleArchiveCategory(catId: string) {
    setFeedback(null);
    const res = await fetch(`/api/v1/goals/${id}/categories`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ categoryId: catId, archive: true }),
    });
    const json = await res.json();
    if (!json.success) {
      setFeedback(json.error?.message ?? "Cannot archive category.");
      return;
    }
    await loadAll();
  }

  async function handleRenameCategory(catId: string) {
    if (!renameCatName.trim()) return;
    setFeedback(null);
    const res = await fetch(`/api/v1/goals/${id}/categories`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ categoryId: catId, categoryName: renameCatName.trim() }),
    });
    const json = await res.json();
    if (!json.success) {
      setFeedback(json.error?.message ?? "Cannot rename category.");
      return;
    }
    setRenamingCatId(null);
    setRenameCatName("");
    setFeedback("Category renamed.");
    await loadAll();
  }

  async function handleAddParticipant(e: React.FormEvent) {
    e.preventDefault();
    if (!newParticipantName.trim()) return;
    setFeedback(null);
    const res = await fetch(`/api/v1/goals/${id}/participants`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        displayName: newParticipantName.trim(),
        relationshipLabel: newParticipantRel.trim() || undefined,
      }),
    });
    const json = await res.json();
    if (!json.success) {
      setFeedback(json.error?.message ?? "Cannot add participant.");
      return;
    }
    setNewParticipantName("");
    setNewParticipantRel("");
    setFeedback("Goal participant added.");
    await loadAll();
  }

  async function handleRemoveParticipant(participantId: string) {
    setFeedback(null);
    await fetch(`/api/v1/goals/${id}/participants?participantId=${encodeURIComponent(participantId)}`, {
      method: "DELETE",
    });
    await loadAll();
  }

  async function handleSaveAllocations() {
    setFeedback(null);
    try {
      const payload = leaves.map((leaf) => ({
        categoryId: leaf.id,
        amountPaise: parseDecimalRupeesToPaise(leafDrafts[leaf.id] || "0").toString(),
      }));
      const res = await fetch(`/api/v1/goals/${id}/allocations`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ allocations: payload }),
      });
      const json = await res.json();
      if (!json.success) {
        setFeedback(json.error?.message ?? "Allocation rejected.");
        return;
      }
      setFeedback(
        `Allocations saved (v${json.data.allocationVersion}): ${json.data.validation.message}`,
      );
      await loadAll();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Invalid allocation amount.");
    }
  }

  async function handleGoalAction(action: string, extra?: Record<string, unknown>) {
    setFeedback(null);
    const res = await fetch(`/api/v1/goals/${id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, ...extra }),
    });
    const json = await res.json();
    if (!json.success) {
      setFeedback(json.error?.message ?? "Action blocked.");
      return;
    }
    setFeedback(`Goal updated: ${action}`);
    await loadAll();
  }

  async function handleLogCalendar(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setCalendarBusy(true);
    try {
      const amountPaise = parseDecimalRupeesToPaise(entryRupees).toString();
      const isEditing = Boolean(editingEntryId);
      const res = await fetch(`/api/v1/goals/${id}/calendar`, {
        method: isEditing ? "PATCH" : "POST",
        headers: {
          "Content-Type": "application/json",
          ...(isEditing ? {} : { "Idempotency-Key": `CAL-${id}-${entryDate}-${Date.now()}` }),
        },
        body: JSON.stringify({
          ...(isEditing ? { entryId: editingEntryId } : {}),
          categoryId: entryCatId,
          entryDate,
          amountPaise,
          notes: entryNotes || undefined,
        }),
      });
      const json = await res.json();
      if (!json.success) {
        setFeedback(json.error?.message ?? "Failed to record calendar save.");
        return;
      }
      setEditingEntryId(null);
      setEntryRupees("");
      setEntryNotes("");
      setFeedback(
        `${isEditing ? "Updated" : "Saved"} ${formatInrPaise(amountPaise)} for ${entryDate} (Overall saved: ${formatInrPaise(json.data.totalSavedPaise ?? "0")} · Updated daily target: ${formatInrPaise(json.data.requiredDailyPaise)}).`,
      );
      await loadAll();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Invalid amount.");
    } finally {
      setCalendarBusy(false);
    }
  }

  async function handleClearCalendarEntry(entry: CalendarDayEntry, dateStr: string) {
    setFeedback(null);
    setCalendarBusy(true);
    try {
      const res = await fetch(`/api/v1/goals/${id}/calendar`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          entryId: entry.entryId,
          categoryId: entry.categoryId,
          entryDate: dateStr,
          amountPaise: "0",
        }),
      });
      const json = await res.json();
      if (!json.success) {
        setFeedback(json.error?.message ?? "Failed to clear entry.");
        return;
      }
      setEditingEntryId(null);
      setFeedback(`Removed entry on ${dateStr}. Overall goal progress & daily target recalculated.`);
      await loadAll();
    } finally {
      setCalendarBusy(false);
    }
  }

  function renderCategoryTree(parentId: string | null = null, depth = 0): React.ReactNode {
    const children = detail!.categories.filter((c) => c.parent_category_id === parentId);
    if (children.length === 0) return null;

    return (
      <ul className={`space-y-2 ${depth > 0 ? "mt-2 border-l-2 border-[#a9b77f]/50 pl-4" : ""}`}>
        {children.map((cat) => {
          const isLeaf = !parentSet.has(cat.id);
          return (
            <li key={cat.id} className="rounded-xl border border-black/10 bg-[#fcfdfd] p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  {renamingCatId === cat.id ? (
                    <div className="flex items-center gap-1.5">
                      <input
                        value={renameCatName}
                        onChange={(e) => setRenameCatName(e.target.value)}
                        className="rounded-lg border border-black/20 bg-white px-2 py-1 text-xs font-medium"
                      />
                      <button
                        type="button"
                        onClick={() => handleRenameCategory(cat.id)}
                        className="rounded-full bg-[#292f21] px-2.5 py-1 text-[10px] font-semibold text-white"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setRenamingCatId(null)}
                        className="text-[10px] text-[#686c68] underline"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1.5">
                      <span className="text-sm font-semibold text-[#1e1e1c]">{cat.category_name}</span>
                      <button
                        type="button"
                        onClick={() => {
                          setRenamingCatId(cat.id);
                          setRenameCatName(cat.category_name);
                        }}
                        aria-label={`Rename ${cat.category_name}`}
                        className="rounded p-1 text-[#686c68] hover:bg-black/5 hover:text-[#1e1e1c]"
                      >
                        <Pencil className="h-3 w-3" />
                      </button>
                    </div>
                  )}
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px]">
                    {cat.priority_tier && (
                      <span className="rounded bg-[#ededd2] px-1.5 py-0.5 font-medium text-[#292f21]">
                        {cat.priority_tier}
                      </span>
                    )}
                    {cat.is_bill_linked && (
                      <span className="rounded bg-[#eef3f8] px-1.5 py-0.5 font-medium text-[#2d405d]">
                        Bill Due: {cat.bill_due_date}
                      </span>
                    )}
                    {!isLeaf && (
                      <span className="text-[#686c68]">Parent subtotal derived from subcategories</span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {isLeaf ? (
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs text-[#686c68]">₹</span>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        aria-label={`Allocation for ${cat.category_name}`}
                        value={leafDrafts[cat.id] ?? "0"}
                        onChange={(e) =>
                          setLeafDrafts((prev) => ({ ...prev, [cat.id]: e.target.value }))
                        }
                        className="w-28 rounded-lg border border-black/15 bg-white px-2.5 py-1.5 font-mono text-xs"
                      />
                    </div>
                  ) : (
                    <span className="font-mono text-xs font-semibold text-[#485735]">
                      Parent Group
                    </span>
                  )}

                  {isLeaf && (
                    <button
                      type="button"
                      onClick={() => handleArchiveCategory(cat.id)}
                      aria-label={`Archive ${cat.category_name}`}
                      className="rounded-lg p-1.5 text-[#686c68] hover:bg-black/5 hover:text-red-700"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
              {renderCategoryTree(cat.id, depth + 1)}
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <Link href="/app/goals" className="inline-flex items-center gap-1 text-xs font-medium text-[#485735] hover:underline">
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> Back to Goals
          </Link>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">{detail.goal.goal_name}</h1>
          <p className="text-xs text-[#585c58]">
            Target {formatInrPaise(detail.goal.target_amount_paise)} · {detail.goal.start_date} → {detail.goal.end_date} ·{" "}
            <strong>{detail.goal.status === "COMPLETED" ? "COMPLETED · EXPIRED" : detail.goal.status}</strong>
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <a
            href={`/api/v1/goals/${id}/report-pdf`}
            download
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-[#485735]/35 bg-[#f4fdf6] px-4 text-xs font-semibold text-[#292f21] hover:bg-[#e5f3df]"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Export PDF Report</span>
          </a>
          {detail.goal.status === "DRAFT" && (
            <button
              type="button"
              onClick={() => handleGoalAction("ACTIVATE")}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-[#292f21] px-4 text-xs font-semibold text-white hover:bg-[#485735]"
            >
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Activate Goal</span>
            </button>
          )}
          {detail.goal.status === "ACTIVE" && (
            <button
              type="button"
              onClick={() => handleGoalAction("PAUSE")}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-black/15 bg-white px-4 text-xs font-semibold"
            >
              <Pause className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Pause</span>
            </button>
          )}
          {detail.goal.status === "PAUSED" && (
            <button
              type="button"
              onClick={() => handleGoalAction("RESUME")}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-[#292f21] px-4 text-xs font-semibold text-white"
            >
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Resume</span>
            </button>
          )}
        </div>
      </div>

      {(detail.goal.status === "COMPLETED" || calendarSummary?.completed) && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#485735]/35 bg-[#eff7e8] px-5 py-4">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#485735]" aria-hidden="true" />
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#485735]">
                Goal Completed &amp; Automatically Expired
              </p>
              <p className="mt-0.5 text-xs text-[#292f21]">
                You reached the full target of {formatInrPaise(detail.goal.target_amount_paise)}. New deposits are now locked. Download the PDF statement to review every date, amount, and purpose.
              </p>
            </div>
          </div>
          <a
            href={`/api/v1/goals/${id}/report-pdf`}
            download
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-[#1e1e1c] px-5 text-xs font-semibold text-white hover:bg-[#292f21]"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Download PDF Report</span>
          </a>
        </div>
      )}

      {feedback && (
        <div role="status" className="rounded-2xl border border-[#485735]/30 bg-[#f4fdf6] px-4 py-3 text-xs font-medium text-[#292f21]">
          {feedback}
        </div>
      )}

      {/* Metrics Strip */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="rounded-2xl border border-black/10 bg-white p-4">
          <p className="text-[11px] text-[#686c68]">Self-Reported Progress</p>
          <p className="mt-1 font-mono text-xl font-semibold text-[#2c3d55]">
            {formatInrPaise(detail.metrics.selfReportedPaise)}
          </p>
        </div>
        <div className="rounded-2xl border border-black/10 bg-white p-4">
          <p className="text-[11px] text-[#686c68]">Verified Goal Deposits</p>
          <p className="mt-1 font-mono text-xl font-semibold text-[#292f21]">
            {formatInrPaise(detail.metrics.verifiedPaise)}
          </p>
        </div>
        <div className="rounded-2xl border border-black/10 bg-white p-4">
          <p className="text-[11px] text-[#686c68]">Required Daily Target</p>
          <p className="mt-1 font-mono text-xl font-semibold text-[#1e1e1c]">
            {formatInrPaise(detail.metrics.requiredDailyPaise)}
          </p>
        </div>
        <div className="rounded-2xl border border-black/10 bg-white p-4">
          <p className="text-[11px] text-[#686c68]">70% Affordable Daily</p>
          <p className="mt-1 font-mono text-xl font-semibold text-[#485735]">
            {formatInrPaise(detail.metrics.affordableDailyPaise)}
          </p>
        </div>
      </div>

      {/* Section A: Recursive Dynamic Category Tree + Allocation Validator */}
      <section className="rounded-2xl border border-black/10 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold">Recursive Category Tree &amp; Allocations (M-07 / M-08)</h2>
            {detail.allocationValidation && (
              <p className="mt-0.5 text-xs text-[#585c58]">
                Status: <strong>{detail.allocationValidation.status}</strong> · Allocated{" "}
                <span className="font-mono">{formatInrPaise(detail.allocationValidation.allocatedPaise)}</span> /{" "}
                <span className="font-mono">{formatInrPaise(detail.allocationValidation.targetPaise)}</span> (Remaining:{" "}
                <span className="font-mono">{formatInrPaise(detail.allocationValidation.remainingPaise)}</span>)
              </p>
            )}
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleSaveAllocations}
              className="rounded-full bg-[#1e1e1c] px-4 py-2 text-xs font-semibold text-white hover:bg-[#292f21]"
            >
              Validate &amp; Save Allocations
            </button>
          </div>
        </div>

        <div className="mt-5">
          {detail.categories.length === 0 ? (
            <div className="rounded-xl border border-dashed border-black/15 bg-[#f8faf7] p-5 text-xs text-[#585c58]">
              No categories defined yet. Add your first custom category below (for example: Healthcare, School Fees, or Reserve Cushion) to split and track this goal.
            </div>
          ) : (
            renderCategoryTree(null)
          )}
        </div>

        {/* Add Category / Subcategory Form */}
        <form onSubmit={handleAddCategory} className="mt-6 grid grid-cols-1 gap-3 border-t border-black/10 pt-5 sm:grid-cols-5">
          <input
            required
            value={newCatName}
            onChange={(e) => setNewCatName(e.target.value)}
            placeholder="New category / subcategory name"
            className="rounded-xl border border-black/15 bg-[#fcfdfd] px-3 py-2 text-xs sm:col-span-2"
          />
          <select
            value={newParentId}
            onChange={(e) => setNewParentId(e.target.value)}
            aria-label="Parent category"
            className="rounded-xl border border-black/15 bg-[#fcfdfd] px-3 py-2 text-xs"
          >
            <option value="">Root Category</option>
            {detail.categories.map((c) => (
              <option key={c.id} value={c.id}>
                Child of: {c.category_name}
              </option>
            ))}
          </select>
          <select
            value={newTier}
            onChange={(e) => setNewTier(e.target.value as typeof newTier)}
            aria-label="Priority tier"
            className="rounded-xl border border-black/15 bg-[#fcfdfd] px-3 py-2 text-xs"
          >
            <option value="ESSENTIAL">Essential (Rank 1)</option>
            <option value="IMPORTANT">Important (Rank 2)</option>
            <option value="DESIRABLE">Desirable (Rank 3)</option>
          </select>
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1 rounded-full bg-[#485735] px-4 py-2 text-xs font-semibold text-white hover:bg-[#292f21]"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Add Node</span>
          </button>
        </form>

        {/* Customer-Defined Family / Goal Participants */}
        <div className="mt-6 border-t border-black/10 pt-5">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-[#485735]" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-[#1e1e1c]">Family &amp; Goal Participants (Optional)</h3>
          </div>
          <p className="mt-0.5 text-xs text-[#585c58]">
            Add only the family members or beneficiaries you want tracked against this goal.
          </p>
          {participants.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {participants.map((p) => (
                <span
                  key={p.id}
                  className="inline-flex items-center gap-2 rounded-full border border-black/10 bg-[#f8faf7] px-3 py-1 text-xs"
                >
                  <strong className="text-[#1e1e1c]">{p.display_name}</strong>
                  {p.relationship_label && <span className="text-[#686c68]">({p.relationship_label})</span>}
                  <button
                    type="button"
                    aria-label={`Remove ${p.display_name}`}
                    onClick={() => handleRemoveParticipant(p.id)}
                    className="text-[#686c68] hover:text-red-700"
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          )}
          <form onSubmit={handleAddParticipant} className="mt-3 flex flex-wrap gap-2">
            <input
              value={newParticipantName}
              onChange={(e) => setNewParticipantName(e.target.value)}
              placeholder="Participant display name"
              className="rounded-xl border border-black/15 bg-[#fcfdfd] px-3 py-1.5 text-xs"
            />
            <input
              value={newParticipantRel}
              onChange={(e) => setNewParticipantRel(e.target.value)}
              placeholder="Relationship (optional)"
              className="rounded-xl border border-black/15 bg-[#fcfdfd] px-3 py-1.5 text-xs"
            />
            <button
              type="submit"
              className="rounded-full border border-black/15 px-3.5 py-1.5 text-xs font-semibold text-[#1e1e1c] hover:bg-[#ededd2]"
            >
              Add Participant
            </button>
          </form>
        </div>
      </section>

      {/* Section B: Original Monthly Daily Savings Calendar & Date-Click Updater */}
      <section className="rounded-2xl border border-black/10 bg-white p-6 shadow-sm space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold">
              <CalendarIcon className="h-4 w-4 text-[#485735]" aria-hidden="true" />
              Daily Savings Calendar (M-10 · Asia/Kolkata)
            </h2>
            <p className="text-xs text-[#585c58]">
              Click any date on the monthly calendar to log or update how much you saved and for which purpose. Overall progress and daily targets recalculate automatically.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <RiveStatePulseBadge mode="SELF_REPORTED" label="PROVENANCE ENFORCED" />
          </div>
        </div>

        {/* Live Auto-Calculated Overall Money Progress Banner */}
        {(() => {
          const totalTarget = BigInt(calendarSummary?.targetPaise ?? detail.goal.target_amount_paise);
          const totalSaved =
            calendarSummary !== null
              ? BigInt(calendarSummary.totalSavedPaise)
              : BigInt(detail.metrics.selfReportedPaise) + BigInt(detail.metrics.verifiedPaise);
          const remaining = totalTarget > totalSaved ? totalTarget - totalSaved : 0n;
          const pct = totalTarget > 0n ? Math.min(100, Number((totalSaved * 100n) / totalTarget)) : 0;
          const dailyTargetStr = formatInrPaise(
            calendarSummary?.requiredDailyPaise ?? detail.metrics.requiredDailyPaise,
          );
          const isCompleted = remaining === 0n && totalTarget > 0n;

          return (
            <div
              className={`rounded-2xl border p-4 space-y-3 ${
                isCompleted
                  ? "border-[#485735] bg-[#eef7ea]"
                  : "border-black/[0.08] bg-[#f8faf7]"
              }`}
            >
              {isCompleted && (
                <div className="flex items-center gap-2 text-xs font-semibold text-[#292f21]">
                  <CheckCircle2 className="h-4 w-4 text-[#485735]" />
                  <span>Congratulations! You have reached 100% of this goal target ({formatInrPaise(totalTarget.toString())}).</span>
                </div>
              )}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
                <div>
                  <p className="text-[10px] uppercase tracking-[0.1em] text-[#686c68]">Overall Goal</p>
                  <p className="mt-0.5 font-mono text-sm font-semibold text-[#1e1e1c]">
                    {formatInrPaise(totalTarget.toString())}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-[0.1em] text-[#686c68]">Total Saved So Far</p>
                  <p className="mt-0.5 font-mono text-sm font-semibold text-[#292f21]">
                    {formatInrPaise(totalSaved.toString())} ({pct}%)
                  </p>
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-[0.1em] text-[#686c68]">Remaining Needed</p>
                  <p className="mt-0.5 font-mono text-sm font-semibold text-[#1e1e1c]">
                    {formatInrPaise(remaining.toString())}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-[0.1em] text-[#686c68]">Required Today / Day</p>
                  <p className="mt-0.5 font-mono text-sm font-semibold text-[#485735]">
                    {dailyTargetStr} / day
                  </p>
                </div>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-black/[0.08]">
                <div
                  className="h-full rounded-full bg-[#485735] transition-all duration-300"
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          );
        })()}

        {leaves.length === 0 ? (
          <p className="rounded-xl border border-dashed border-black/15 bg-[#f8faf7] p-4 text-xs text-[#585c58]">
            Add at least one category node above before recording daily calendar entries for this goal.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Left/Main: Original Mon-Sun Monthly Calendar Grid */}
            <div className="lg:col-span-7 space-y-3">
              {(() => {
                const [yearStr, monthStr] = calendarMonth.split("-");
                const y = Number(yearStr) || Number(istToday.slice(0, 4));
                const m = (Number(monthStr) || Number(istToday.slice(5, 7))) - 1; // 0-indexed
                const firstDay = new Date(Date.UTC(y, m, 1));
                const daysInMonth = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
                // Monday=0 .. Sunday=6
                const startOffset = (firstDay.getUTCDay() + 6) % 7;
                const monthTitle = new Intl.DateTimeFormat("en-IN", {
                  month: "long",
                  year: "numeric",
                  timeZone: "UTC",
                }).format(firstDay);

                const dayByIso = new Map(days.map((d) => [d.date, d]));
                const requiredDailyPaise =
                  calendarSummary?.requiredDailyPaise ?? detail.metrics.requiredDailyPaise;

                const shiftMonth = (delta: number) => {
                  const next = new Date(Date.UTC(y, m + delta, 1));
                  setCalendarMonth(next.toISOString().slice(0, 7));
                };

                const gridCells: Array<{ iso: string | null; dayNum: number | null }> = [];
                for (let i = 0; i < startOffset; i++) gridCells.push({ iso: null, dayNum: null });
                for (let d = 1; d <= daysInMonth; d++) {
                  const iso = `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
                  gridCells.push({ iso, dayNum: d });
                }

                return (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-black/10 bg-[#f8faf7] px-3.5 py-2.5">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          aria-label="Previous month"
                          onClick={() => shiftMonth(-1)}
                          className="rounded-lg border border-black/10 bg-white p-1.5 hover:bg-[#ededd2]"
                        >
                          <ChevronLeft className="h-4 w-4" />
                        </button>
                        <span className="min-w-[140px] text-center text-sm font-semibold text-[#1e1e1c]">
                          {monthTitle}
                        </span>
                        <button
                          type="button"
                          aria-label="Next month"
                          onClick={() => shiftMonth(1)}
                          className="rounded-lg border border-black/10 bg-white p-1.5 hover:bg-[#ededd2]"
                        >
                          <ChevronRight className="h-4 w-4" />
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setCalendarMonth(istToday.slice(0, 7));
                          setEntryDate(istToday);
                          setEditingEntryId(null);
                        }}
                        className="rounded-full border border-[#485735]/30 bg-white px-3 py-1 text-[11px] font-semibold text-[#292f21] hover:bg-[#f4fdf6]"
                      >
                        Today ({istToday.slice(8, 10)}/{istToday.slice(5, 7)})
                      </button>
                    </div>

                    <div className="grid grid-cols-7 gap-1.5 text-center text-[10px] font-semibold uppercase tracking-[0.12em] text-[#686c68]">
                      {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((w) => (
                        <div key={w} className="py-1">
                          {w}
                        </div>
                      ))}
                    </div>

                    <div className="grid grid-cols-7 gap-1.5">
                      {gridCells.map((cell, idx) => {
                        if (!cell.iso || !cell.dayNum) {
                          return (
                            <div
                              key={`pad-${idx}`}
                              className="min-h-[76px] rounded-xl border border-transparent bg-[#fafaf8]"
                            />
                          );
                        }
                        const iso = cell.iso;
                        const rec = dayByIso.get(iso);
                        const inGoalWindow =
                          iso >= detail.goal.start_date && iso <= detail.goal.end_date;
                        const isSelected = entryDate === iso;
                        const isToday = iso === istToday;
                        const savedPaise = rec
                          ? BigInt(rec.selfReportedPaise) + BigInt(rec.verifiedPaise)
                          : 0n;
                        const firstCat = rec?.entries?.[0]?.categoryName;

                        let tileStyle = "border-black/[0.08] bg-white hover:border-[#485735]/50";
                        if (!inGoalWindow && savedPaise === 0n) {
                          tileStyle = "border-black/[0.05] bg-[#f7f7f5] opacity-60 hover:opacity-100";
                        } else if (rec?.status === "ABOVE_TARGET") {
                          tileStyle = "border-[#485735] bg-[#ededd2]";
                        } else if (rec?.status === "SAVED") {
                          tileStyle = "border-[#75864d] bg-[#e9f5eb]";
                        } else if (rec?.status === "PARTIALLY_SAVED") {
                          tileStyle = "border-[#b7b1a7] bg-[#f9f6ef]";
                        } else if (rec?.status === "MISSED") {
                          tileStyle = "border-black/15 bg-[#f4f4f2]";
                        }

                        return (
                          <button
                            key={iso}
                            type="button"
                            onClick={() => {
                              setEntryDate(iso);
                              setEditingEntryId(null);
                              if (rec?.entries && rec.entries.length > 0 && rec.entries[0].entryType === "SELF_REPORTED") {
                                setEntryCatId(rec.entries[0].categoryId);
                                setEditingEntryId(rec.entries[0].entryId);
                                setEntryRupees((Number(rec.entries[0].amountPaise) / 100).toString());
                                setEntryNotes(rec.entries[0].notes || "");
                              } else {
                                setEntryRupees("");
                                setEntryNotes("");
                              }
                            }}
                            className={`flex min-h-[76px] flex-col justify-between rounded-xl border p-1.5 text-left transition ${tileStyle} ${
                              isSelected ? "ring-2 ring-[#292f21] ring-offset-1" : ""
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span
                                className={`inline-flex h-5 min-w-[20px] items-center justify-center rounded-md px-1 font-mono text-[11px] font-semibold ${
                                  isToday ? "bg-[#292f21] text-white" : "text-[#1e1e1c]"
                                }`}
                              >
                                {cell.dayNum}
                              </span>
                              {isToday && (
                                <span className="text-[8px] font-bold uppercase tracking-wider text-[#485735]">
                                  Today
                                </span>
                              )}
                            </div>

                            <div className="mt-1">
                              {savedPaise > 0n ? (
                                <>
                                  <p className="font-mono text-[11px] font-bold text-[#1e1e1c]">
                                    {formatInrPaise(savedPaise.toString())}
                                  </p>
                                  {firstCat && (
                                    <p className="truncate text-[9px] text-[#485735]">{firstCat}</p>
                                  )}
                                </>
                              ) : inGoalWindow ? (
                                <>
                                  <p className="font-mono text-[10px] font-medium text-[#686c68]">₹0</p>
                                  {iso >= istToday && BigInt(requiredDailyPaise) > 0n && (
                                    <p className="truncate text-[8.5px] text-[#485735]">
                                      Need {formatInrPaise(requiredDailyPaise)}
                                    </p>
                                  )}
                                </>
                              ) : null}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </>
                );
              })()}
            </div>

            {/* Right: Selected Date Deposit/Update Form + Per-Purpose Guide */}
            <div className="lg:col-span-5 space-y-4">
              {(() => {
                const selectedDay = days.find((d) => d.date === entryDate);
                const selectedDayEntries = selectedDay?.entries ?? [];
                const reqDailyPaise =
                  calendarSummary?.requiredDailyPaise ?? detail.metrics.requiredDailyPaise;

                return (
                  <div className="rounded-2xl border border-[#485735]/25 bg-[#f8faf7] p-4 space-y-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#485735]">
                          {editingEntryId ? "Update Saved Amount for Date" : "Log / Deposit for Selected Date"}
                        </p>
                        <p className="font-mono text-sm font-semibold text-[#1e1e1c]">
                          {entryDate} {entryDate === istToday ? "(Today)" : ""}
                        </p>
                      </div>
                      {BigInt(reqDailyPaise) > 0n && (
                        <button
                          type="button"
                          onClick={() => setEntryRupees((Number(reqDailyPaise) / 100).toFixed(2))}
                          className="rounded-full bg-[#ededd2] px-3 py-1 font-mono text-[10px] font-semibold text-[#292f21] hover:bg-[#dce3b8]"
                        >
                          Fill Daily Target: {formatInrPaise(reqDailyPaise)}
                        </button>
                      )}
                    </div>

                    <form onSubmit={handleLogCalendar} className="space-y-3">
                      <div>
                        <label htmlFor="cal-cat" className="mb-1 block text-[11px] font-semibold text-[#1e1e1c]">
                          Purpose / Goal Category
                        </label>
                        <select
                          id="cal-cat"
                          value={entryCatId}
                          onChange={(e) => setEntryCatId(e.target.value)}
                          aria-label="Category for savings entry"
                          className="w-full rounded-xl border border-black/15 bg-white px-3 py-2 text-xs"
                        >
                          {leaves.map((l) => (
                            <option key={l.id} value={l.id}>
                              {l.category_name}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label htmlFor="cal-date" className="mb-1 block text-[11px] font-semibold text-[#1e1e1c]">
                            Calendar Date
                          </label>
                          <input
                            id="cal-date"
                            type="date"
                            value={entryDate}
                            onChange={(e) => {
                              const val = e.target.value;
                              setEntryDate(val);
                              if (val.length >= 7) setCalendarMonth(val.slice(0, 7));
                              setEditingEntryId(null);
                            }}
                            aria-label="Saving date"
                            className="w-full rounded-xl border border-black/15 bg-white px-3 py-2 text-xs"
                          />
                        </div>
                        <div>
                          <label htmlFor="cal-amt" className="mb-1 block text-[11px] font-semibold text-[#1e1e1c]">
                            Amount Saved (₹)
                          </label>
                          <input
                            id="cal-amt"
                            type="number"
                            min="0"
                            step="0.01"
                            required
                            value={entryRupees}
                            onChange={(e) => setEntryRupees(e.target.value)}
                            placeholder="e.g. 43.42"
                            aria-label="Amount saved in rupees"
                            className="w-full rounded-xl border border-black/15 bg-white px-3 py-2 font-mono text-xs"
                          />
                        </div>
                      </div>

                      <input
                        value={entryNotes}
                        onChange={(e) => setEntryNotes(e.target.value)}
                        placeholder="Optional note (e.g. Today's delivery shift savings)"
                        className="w-full rounded-xl border border-black/15 bg-white px-3 py-2 text-xs"
                      />

                      <div className="flex flex-wrap gap-2">
                        <button
                          type="submit"
                          disabled={
                            calendarBusy ||
                            (!editingEntryId &&
                              (detail.goal.status === "COMPLETED" || Boolean(calendarSummary?.completed)))
                          }
                          className="flex-1 rounded-full bg-[#1e1e1c] px-4 py-2 text-xs font-semibold text-white hover:bg-[#292f21] disabled:opacity-55"
                        >
                          {calendarBusy
                            ? "Updating Calendar..."
                            : editingEntryId
                              ? "Update Date Amount"
                              : detail.goal.status === "COMPLETED" || calendarSummary?.completed
                                ? "Goal Completed (Expired)"
                                : "Save Daily Entry"}
                        </button>
                        {editingEntryId && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingEntryId(null);
                              setEntryRupees("");
                              setEntryNotes("");
                            }}
                            className="rounded-full border border-black/15 bg-white px-3 py-2 text-xs font-medium text-[#585c58]"
                          >
                            New Entry
                          </button>
                        )}
                      </div>
                    </form>

                    {/* Entries recorded on the selected date */}
                    {selectedDayEntries.length > 0 && (
                      <div className="border-t border-black/10 pt-3 space-y-1.5">
                        <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#686c68]">
                          Recorded on {entryDate}
                        </p>
                        {selectedDayEntries.map((ent) => (
                          <div
                            key={ent.entryId}
                            className="flex items-center justify-between gap-2 rounded-xl border border-black/10 bg-white px-3 py-2 text-xs"
                          >
                            <div className="min-w-0">
                              <p className="font-semibold text-[#1e1e1c] truncate">{ent.categoryName}</p>
                              <p className="font-mono text-[11px] text-[#485735]">
                                {formatInrPaise(ent.amountPaise)} · {ent.entryType}
                              </p>
                            </div>
                            {ent.entryType === "SELF_REPORTED" && (
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingEntryId(ent.entryId);
                                    setEntryCatId(ent.categoryId);
                                    setEntryRupees((Number(ent.amountPaise) / 100).toString());
                                    setEntryNotes(ent.notes || "");
                                  }}
                                  className="rounded-full border border-black/15 px-2.5 py-1 text-[10px] font-semibold hover:bg-[#f4fdf6]"
                                >
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  aria-label={`Remove ${ent.categoryName} entry`}
                                  onClick={() => void handleClearCalendarEntry(ent, entryDate)}
                                  className="rounded-full p-1 text-[#686c68] hover:bg-red-50 hover:text-red-700"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Per-Purpose Daily Contribution Guide for Selected Date */}
              {categoryGuidance.length > 0 && (
                <div className="rounded-2xl border border-black/10 bg-white p-4 space-y-2.5">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#485735]">
                    How Much to Save Per Purpose ({entryDate})
                  </p>
                  <div className="space-y-2">
                    {categoryGuidance.map((cg) => (
                      <div
                        key={cg.categoryId}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-black/[0.07] bg-[#f8faf7] px-3 py-2 text-xs"
                      >
                        <div>
                          <p className="font-semibold text-[#1e1e1c]">{cg.categoryName}</p>
                          <p className="text-[11px] text-[#585c58]">
                            Saved {formatInrPaise(cg.savedPaise)} / {formatInrPaise(cg.allocatedPaise)} ·{" "}
                            <strong className="text-[#485735]">
                              Daily needed: {formatInrPaise(cg.suggestedDailyPaise)}
                            </strong>
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingEntryId(null);
                            setEntryCatId(cg.categoryId);
                            const usePaise =
                              BigInt(cg.suggestedDailyPaise) > 0n
                                ? cg.suggestedDailyPaise
                                : (calendarSummary?.requiredDailyPaise ?? detail.metrics.requiredDailyPaise);
                            setEntryRupees((Number(usePaise) / 100).toFixed(2));
                          }}
                          className="rounded-full bg-[#292f21] px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-[#485735]"
                        >
                          Use Amount
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Section C: ADV-04 Recovery Mode & Deadline Extension */}
      <section className="rounded-2xl border border-black/10 bg-white p-6 shadow-sm">
        <div className="flex items-center gap-2">
          <RefreshCw className="h-4 w-4 text-[#485735]" aria-hidden="true" />
          <h2 className="text-base font-semibold">Recovery Mode &amp; Deadline Control (ADV-04 / Q-04)</h2>
        </div>
        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
          {detail.recoveryOptions.map((opt) => (
            <div key={opt.option} className="rounded-xl border border-black/10 bg-[#f7f7f5] p-4 text-xs">
              <p className="font-semibold text-[#1e1e1c]">
                {opt.option === "KEEP_DEADLINE_INCREASE_TARGET"
                  ? "Option A — Keep Current Deadline"
                  : "Option B — Extend Remaining Duration"}
              </p>
              <p className="mt-1 text-[#585c58]">
                Proposed Horizon: <strong>{opt.proposedDays} days</strong> · Daily Target:{" "}
                <strong className="font-mono">{formatInrPaise(opt.proposedDailyPaise)}</strong> · Gap:{" "}
                <strong className="font-mono">{formatInrPaise(opt.remainingDailyGapPaise)}</strong>
              </p>
            </div>
          ))}
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <input
            type="date"
            aria-label="New extended end date"
            value={extendDate}
            onChange={(e) => setExtendDate(e.target.value)}
            className="rounded-xl border border-black/15 bg-[#fcfdfd] px-3 py-2 text-xs"
          />
          <button
            type="button"
            onClick={() => handleGoalAction("EXTEND", { newEndDate: extendDate })}
            className="rounded-full bg-[#485735] px-4 py-2 text-xs font-semibold text-white hover:bg-[#292f21]"
          >
            Approve Deadline Extension
          </button>
        </div>
      </section>
    </div>
  );
}
