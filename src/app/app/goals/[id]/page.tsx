"use client";

import React, { use, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, Pause, Pencil, Play, Plus, RefreshCw, Trash2, Users } from "lucide-react";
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
  allocated_amount_paise: string;
}

interface CalendarDay {
  date: string;
  selfReportedPaise: string;
  verifiedPaise: string;
  dailyTargetReferencePaise: string;
  status: string;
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

  // Calendar entry form
  const istToday = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  const [entryDate, setEntryDate] = useState(istToday);
  const [entryCatId, setEntryCatId] = useState("");
  const [entryRupees, setEntryRupees] = useState("");
  const [entryNotes, setEntryNotes] = useState("");

  // Priority Fill & Extend
  const [priorityFillResult, setPriorityFillResult] = useState<
    Array<{ categoryName: string; allocatedPaise: string; unfilledPaise: string }>
  >([]);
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
        drafts[c.id] = (Number(c.allocated_amount_paise) / 100).toString();
      }
      setLeafDrafts(drafts);
      const leaves = payload.categories.filter(
        (c) => !payload.categories.some((other) => other.parent_category_id === c.id),
      );
      if (!entryCatId && leaves.length > 0) setEntryCatId(leaves[0].id);
    }
    if (cJson.success) {
      setDays(cJson.data.days ?? []);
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
    if (action === "PRIORITY_FILL") {
      setPriorityFillResult(json.data.priorityFill ?? []);
    } else {
      setFeedback(`Goal updated: ${action}`);
      await loadAll();
    }
  }

  async function handleLogCalendar(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    try {
      const amountPaise = parseDecimalRupeesToPaise(entryRupees).toString();
      const res = await fetch(`/api/v1/goals/${id}/calendar`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": `CAL-${id}-${entryDate}-${Date.now()}`,
        },
        body: JSON.stringify({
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
      setEntryNotes("");
      setFeedback(
        `Saved ${formatInrPaise(amountPaise)} (SELF-REPORTED). Updated dynamic daily target: ${formatInrPaise(json.data.requiredDailyPaise)}.`,
      );
      await loadAll();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Invalid amount.");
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
            <strong>{detail.goal.status}</strong>
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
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
              onClick={() => {
                if (detail.metrics.affordableDailyPaise === "0") {
                  setFeedback("Set your monthly income and expenses in Income & Affordability first to calculate Priority Fill.");
                  return;
                }
                void handleGoalAction("PRIORITY_FILL", {
                  availablePaise: detail.metrics.affordableDailyPaise,
                });
              }}
              className="rounded-full border border-black/15 px-3.5 py-2 text-xs font-medium hover:bg-[#f7f7f5]"
            >
              Run ADV-02 Priority Fill
            </button>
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

        {priorityFillResult.length > 0 && (
          <div className="mt-4 rounded-xl border border-[#485735]/30 bg-[#f4fdf6] p-4 text-xs">
            <p className="font-semibold text-[#292f21]">ADV-02 Priority Fill Preview (Essential → Important → Desirable):</p>
            <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {priorityFillResult.map((f, i) => (
                <div key={i} className="flex justify-between rounded bg-white px-3 py-1.5">
                  <span>{f.categoryName}</span>
                  <span className="font-mono">
                    Filled: {formatInrPaise(f.allocatedPaise)} · Unfilled: {formatInrPaise(f.unfilledPaise)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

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

      {/* Section B: Daily Savings Calendar & Entry Recording */}
      <section className="rounded-2xl border border-black/10 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold">Daily Savings Calendar (M-10 · Asia/Kolkata)</h2>
            <p className="text-xs text-[#585c58]">
              Manual entries create SELF_REPORTED tracking records only (never verified custody).
            </p>
          </div>
          <RiveStatePulseBadge mode="SELF_REPORTED" label="PROVENANCE ENFORCED" />
        </div>

        {leaves.length === 0 ? (
          <p className="mt-4 rounded-xl border border-dashed border-black/15 bg-[#f8faf7] p-4 text-xs text-[#585c58]">
            Add at least one category node above before recording daily calendar entries for this goal.
          </p>
        ) : (
          <form onSubmit={handleLogCalendar} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-5">
            <select
              value={entryCatId}
              onChange={(e) => setEntryCatId(e.target.value)}
              aria-label="Category for savings entry"
              className="rounded-xl border border-black/15 bg-[#fcfdfd] px-3 py-2 text-xs"
            >
              {leaves.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.category_name}
                </option>
              ))}
            </select>
            <input
              type="date"
              value={entryDate}
              onChange={(e) => setEntryDate(e.target.value)}
              aria-label="Saving date"
              className="rounded-xl border border-black/15 bg-[#fcfdfd] px-3 py-2 text-xs"
            />
            <input
              type="number"
              min="1"
              step="0.01"
              required
              value={entryRupees}
              onChange={(e) => setEntryRupees(e.target.value)}
              placeholder="₹ Amount"
              aria-label="Amount saved in rupees"
              className="rounded-xl border border-black/15 bg-[#fcfdfd] px-3 py-2 font-mono text-xs"
            />
            <input
              value={entryNotes}
              onChange={(e) => setEntryNotes(e.target.value)}
              placeholder="Optional note"
              className="rounded-xl border border-black/15 bg-[#fcfdfd] px-3 py-2 text-xs"
            />
            <button
              type="submit"
              className="rounded-full bg-[#1e1e1c] px-4 py-2 text-xs font-semibold text-white hover:bg-[#292f21]"
            >
              Save Daily Entry
            </button>
          </form>
        )}

        {/* Calendar Status Grid */}
        {days.filter((d) => BigInt(d.selfReportedPaise) > 0n || BigInt(d.verifiedPaise) > 0n).length === 0 && (
          <p className="mt-4 rounded-xl border border-dashed border-black/15 bg-[#f8faf7] p-3 text-xs text-[#585c58]">
            Your savings calendar will update as you start recording activity.
          </p>
        )}
        <div className="mt-6 grid grid-cols-2 gap-2 sm:grid-cols-5 lg:grid-cols-7">
          {days.slice(0, 35).map((d) => {
            const bg =
              d.status === "ABOVE_TARGET"
                ? "border-[#485735] bg-[#ededd2]"
                : d.status === "SAVED"
                  ? "border-[#75864d] bg-[#f4fdf6]"
                  : d.status === "PARTIALLY_SAVED"
                    ? "border-[#b7b1a7] bg-[#f9f6ef]"
                    : d.status === "MISSED"
                      ? "border-black/10 bg-[#f4f4f2] opacity-75"
                      : "border-black/10 bg-white";
            return (
              <div key={d.date} className={`rounded-xl border p-2.5 text-[11px] ${bg}`}>
                <div className="flex items-center justify-between font-mono text-[10px] text-[#585c58]">
                  <span>{d.date.slice(5)}</span>
                  <span>{d.status.slice(0, 4)}</span>
                </div>
                <p className="mt-1 font-mono font-semibold text-[#1e1e1c]">
                  {formatInrPaise((BigInt(d.selfReportedPaise) + BigInt(d.verifiedPaise)).toString())}
                </p>
              </div>
            );
          })}
        </div>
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
