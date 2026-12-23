"use client";

import React, { useEffect, useState } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { formatInrPaise, parseDecimalRupeesToPaise } from "@/domain/money/money";
import { RiveStatePulseBadge } from "@/components/motion/RiveStatePulseBadge";

interface EmergencyData {
  pockets: Array<{
    id: string;
    pocket_name: string;
    target_amount_paise: string | null;
    contribution_frequency: string | null;
    description: string | null;
    funded_paise?: string;
  }>;
  availableEmergencyBalancePaise: string;
  history: Array<{
    id: string;
    journal_reference: string;
    journal_type: string;
    description: string;
    transaction_at: string;
    amount_paise: string;
  }>;
  withdrawals: Array<{
    id: string;
    request_reference: string;
    requested_amount_paise: string;
    reason: string;
    status: string;
    provider_release_reference: string | null;
  }>;
}

export default function EmergencyFundPage() {
  const [data, setData] = useState<EmergencyData | null>(null);
  const [pocketName, setPocketName] = useState("");
  const [targetRupees, setTargetRupees] = useState("");
  const [fundOnCreate, setFundOnCreate] = useState(true);
  const [pocketDesc, setPocketDesc] = useState("");
  const [selectedPocket, setSelectedPocket] = useState("");
  const [addRupees, setAddRupees] = useState("");
  const [withdrawRupees, setWithdrawRupees] = useState("");
  const [withdrawReason, setWithdrawReason] = useState("");

  const [editingPocketId, setEditingPocketId] = useState<string | null>(null);
  const [editPocketName, setEditPocketName] = useState("");
  const [editTargetRupees, setEditTargetRupees] = useState("");
  const [runway, setRunway] = useState<{
    monthsTenths: number;
    status: string;
    rationale: string;
    emergSharePct: number;
    goalSharePct: number;
    monthlyEssentialsPaise: string;
  } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  async function refresh() {
    const [res, insRes] = await Promise.all([
      fetch("/api/v1/emergency", { cache: "no-store" }),
      fetch("/api/v1/planning/insights", { cache: "no-store" }),
    ]);
    const json = await res.json();
    if (json.success) {
      setData(json.data);
      if (json.data.pockets.length > 0 && !selectedPocket) {
        setSelectedPocket(json.data.pockets[0].id);
      }
    }
    const insJson = await insRes.json();
    if (insJson.success && insJson.data?.dynamicRate) {
      setRunway({
        monthsTenths: insJson.data.dynamicRate.emergencyRunwayMonthsTenths,
        status: insJson.data.dynamicRate.runwayStatus,
        rationale: insJson.data.dynamicRate.rationale,
        emergSharePct: Math.round(Number(insJson.data.dynamicRate.emergencyAllocationShareBps) / 100),
        goalSharePct: Math.round(Number(insJson.data.dynamicRate.goalAllocationShareBps) / 100),
        monthlyEssentialsPaise: insJson.data.cashflow.monthlyEssentialExpensesPaise,
      });
    }
  }

  useEffect(() => {
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function createPocket(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    const amountPaiseStr = targetRupees ? parseDecimalRupeesToPaise(targetRupees).toString() : undefined;
    const res = await fetch("/api/v1/emergency", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "CREATE_POCKET",
        pocketName,
        targetAmountPaise: amountPaiseStr,
        initialFundingPaise: fundOnCreate && amountPaiseStr ? amountPaiseStr : undefined,
        fundReserveOnCreate: fundOnCreate,
        description: pocketDesc || undefined,
      }),
    });
    const json = await res.json();
    if (!json.success) {
      setMsg(json.error?.message ?? "Failed.");
      return;
    }
    const createdId = json.data?.id;
    if (createdId) setSelectedPocket(createdId);
    setPocketName("");
    setTargetRupees("");
    setPocketDesc("");
    setMsg(
      json.data?.fundedAmountPaise
        ? `Created "${json.data.pocket_name}" and added ${formatInrPaise(json.data.fundedAmountPaise)} to your Available Emergency Reserve.`
        : "Emergency reserve pocket created.",
    );
    await refresh();
  }

  async function addFundsToPocket(pocketId: string, amountPaise: string, customLabel?: string) {
    setMsg(null);
    const res = await fetch("/api/v1/emergency", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "ADD_EMERGENCY_FUNDS",
        pocketId,
        amountPaise,
      }),
    });
    const json = await res.json();
    if (!json.success) {
      setMsg(json.error?.message ?? "Failed to add emergency reserve.");
      return;
    }
    setAddRupees("");
    setMsg(
      customLabel ||
        `Added ${formatInrPaise(amountPaise)} to ${json.data.pocketName}. Available Emergency Reserve updated.`,
    );
    await refresh();
  }

  async function saveEditPocket(pocketId: string) {
    setMsg(null);
    const res = await fetch("/api/v1/emergency", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "EDIT_POCKET",
        pocketId,
        pocketName: editPocketName,
        targetAmountPaise: editTargetRupees ? parseDecimalRupeesToPaise(editTargetRupees).toString() : null,
      }),
    });
    const json = await res.json();
    if (!json.success) {
      setMsg(json.error?.message ?? "Failed to update pocket.");
      return;
    }
    setEditingPocketId(null);
    setMsg("Emergency pocket updated.");
    await refresh();
  }

  async function archivePocket(pocketId: string) {
    setMsg(null);
    const res = await fetch("/api/v1/emergency", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "ARCHIVE_POCKET", pocketId }),
    });
    const json = await res.json();
    if (!json.success) {
      setMsg(json.error?.message ?? "Failed to archive pocket.");
      return;
    }
    setSelectedPocket("");
    setMsg("Emergency pocket archived.");
    await refresh();
  }

  async function withdrawNow(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    if (!selectedPocket || !withdrawRupees) return;
    const res = await fetch("/api/v1/emergency", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "WITHDRAW_EMERGENCY",
        pocketId: selectedPocket,
        amountPaise: parseDecimalRupeesToPaise(withdrawRupees).toString(),
        reason: withdrawReason,
      }),
    });
    const json = await res.json();
    if (!json.success) {
      setMsg(json.error?.message ?? "Withdrawal blocked.");
      return;
    }
    setWithdrawRupees("");
    setWithdrawReason("");
    setMsg(`Instant emergency release completed via journal ${json.data.journalReference}.`);
    await refresh();
  }

  const hasPockets = (data?.pockets.length ?? 0) > 0;

  return (
    <div className="space-y-8">
      <div>
        <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-[#686c68]">
          M-11 SEPARATE EMERGENCY RESERVE
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">
          Emergency Fund Pockets
        </h1>
        <p className="mt-1 text-xs text-[#585c58]">
          Your emergency reserve stays strictly isolated from locked goal commitments and never requires admin approval.
        </p>
      </div>

      {msg && (
        <div role="status" className="rounded-2xl border border-[#485735]/30 bg-[#f4fdf6] px-4 py-3 text-xs font-medium text-[#292f21]">
          {msg}
        </div>
      )}

      <div className="ss-botanical-card ss-card-hover relative overflow-hidden rounded-[26px] p-6 text-white">
        <div
          aria-hidden="true"
          className="ss-specular-sheen absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/25 to-transparent opacity-0"
        />
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-medium text-[#ededd2]/85">Available Emergency Reserve</span>
          <RiveStatePulseBadge mode="ACTIVE" label="NO LOCK-IN · INSTANT ACCESS" />
        </div>
        <p className="relative z-10 mt-2 font-mono text-3xl font-semibold text-white sm:text-4xl tabular-nums">
          {formatInrPaise(data?.availableEmergencyBalancePaise ?? "0", true)}
        </p>
        {runway && (
          <div className="relative z-10 mt-4 rounded-2xl border border-white/15 bg-black/20 p-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-medium text-[#ededd2]">
                Runway: <strong>{(runway.monthsTenths / 10).toFixed(1)} months</strong> of essential expenses (
                {formatInrPaise(runway.monthlyEssentialsPaise)}/mo)
              </span>
              <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-[10px] font-semibold">
                {runway.status} · Suggested Split: {runway.emergSharePct}% Emerg / {runway.goalSharePct}% Goals
              </span>
            </div>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-white/15">
              <div
                className="h-full rounded-full bg-[#c9df96]"
                style={{ width: `${Math.min(100, Math.round((runway.monthsTenths / 60) * 100))}%` }}
              />
            </div>
            <p className="mt-1.5 text-[11px] text-[#ededd2]/80">{runway.rationale}</p>
          </div>
        )}
      </div>

      {/* Customer Pockets List */}
      <section className="rounded-2xl border border-black/10 bg-white p-6 shadow-sm">
        <h2 className="text-base font-semibold">Your Emergency Pockets</h2>
        {!data ? (
          <p className="mt-3 text-xs text-[#686c68]">Loading emergency pockets…</p>
        ) : !hasPockets ? (
          <p className="mt-3 rounded-xl border border-dashed border-black/15 bg-[#f8faf7] p-4 text-xs text-[#585c58]">
            Create your own emergency savings pocket.
          </p>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
            {data.pockets.map((p) => (
              <div key={p.id} className="rounded-xl border border-black/10 bg-[#f8faf7] p-4 text-xs">
                {editingPocketId === p.id ? (
                  <div className="space-y-2">
                    <input
                      value={editPocketName}
                      onChange={(e) => setEditPocketName(e.target.value)}
                      className="w-full rounded-lg border border-black/15 bg-white px-2.5 py-1.5 text-xs"
                    />
                    <input
                      type="number"
                      min="0"
                      value={editTargetRupees}
                      onChange={(e) => setEditTargetRupees(e.target.value)}
                      placeholder="Optional target (₹)"
                      className="w-full rounded-lg border border-black/15 bg-white px-2.5 py-1.5 font-mono text-xs"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => saveEditPocket(p.id)}
                        className="rounded-full bg-[#292f21] px-3 py-1 text-[11px] font-semibold text-white"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingPocketId(null)}
                        className="text-[11px] text-[#686c68] underline"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold text-[#1e1e1c]">{p.pocket_name}</p>
                      <p className="mt-0.5 text-[#585c58]">
                        {p.target_amount_paise
                          ? `Target: ${formatInrPaise(p.target_amount_paise)}`
                          : "Open reserve target"}
                        {" · "}
                        <span className="font-semibold text-[#292f21]">
                          Added to Reserve: {formatInrPaise(p.funded_paise ?? "0")}
                        </span>
                      </p>
                      {p.description && <p className="mt-1 text-[11px] text-[#686c68]">{p.description}</p>}
                      {p.target_amount_paise &&
                        BigInt(p.target_amount_paise) > BigInt(p.funded_paise ?? "0") && (
                          <button
                            type="button"
                            onClick={() =>
                              void addFundsToPocket(
                                p.id,
                                (BigInt(p.target_amount_paise!) - BigInt(p.funded_paise ?? "0")).toString(),
                              )
                            }
                            className="mt-2 inline-flex items-center gap-1 rounded-full bg-[#292f21] px-3 py-1 text-[11px] font-semibold text-white hover:bg-[#485735]"
                          >
                            + Add{" "}
                            {formatInrPaise(
                              (BigInt(p.target_amount_paise) - BigInt(p.funded_paise ?? "0")).toString(),
                            )}{" "}
                            to Reserve
                          </button>
                        )}
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label={`Edit ${p.pocket_name}`}
                        onClick={() => {
                          setEditingPocketId(p.id);
                          setEditPocketName(p.pocket_name);
                          setEditTargetRupees(
                            p.target_amount_paise ? (Number(p.target_amount_paise) / 100).toString() : "",
                          );
                        }}
                        className="rounded-lg p-1 text-[#686c68] hover:bg-black/5 hover:text-[#1e1e1c]"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Archive ${p.pocket_name}`}
                        onClick={() => archivePocket(p.id)}
                        className="rounded-lg p-1 text-[#686c68] hover:bg-red-50 hover:text-red-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!selectedPocket || !addRupees) return;
            void addFundsToPocket(selectedPocket, parseDecimalRupeesToPaise(addRupees).toString());
          }}
          className="space-y-3 rounded-2xl border border-black/10 bg-white p-6 shadow-sm"
        >
          <h2 className="text-base font-semibold">Add Money to Emergency Reserve</h2>
          <select
            value={selectedPocket}
            onChange={(e) => setSelectedPocket(e.target.value)}
            aria-label="Pocket to fund"
            disabled={!hasPockets}
            className="w-full rounded-xl border border-black/15 px-3 py-2 text-xs disabled:opacity-50"
          >
            {!hasPockets ? (
              <option value="">Create an emergency pocket first</option>
            ) : (
              data?.pockets.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.pocket_name}
                </option>
              ))
            )}
          </select>
          <div className="flex flex-wrap gap-1.5">
            {[20, 100, 500, 1000].map((amt) => (
              <button
                key={amt}
                type="button"
                disabled={!hasPockets}
                onClick={() => selectedPocket && void addFundsToPocket(selectedPocket, String(amt * 100))}
                className="rounded-full border border-[#485735]/30 bg-[#f4fdf6] px-2.5 py-1 text-[11px] font-semibold text-[#292f21] hover:bg-[#e5f3df] disabled:opacity-45"
              >
                +₹{amt}
              </button>
            ))}
          </div>
          <input
            type="number"
            min="1"
            step="0.01"
            required
            value={addRupees}
            onChange={(e) => setAddRupees(e.target.value)}
            placeholder="Custom amount to add (₹)"
            aria-label="Add emergency amount in rupees"
            className="w-full rounded-xl border border-black/15 px-3 py-2 font-mono text-xs"
          />
          <button
            type="submit"
            disabled={!hasPockets}
            className="w-full rounded-full bg-[#485735] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#292f21] disabled:opacity-45"
          >
            {addRupees ? `Add ₹${addRupees} to Reserve` : "Add to Emergency Reserve"}
          </button>
        </form>

        <form onSubmit={withdrawNow} className="space-y-3 rounded-2xl border border-black/10 bg-white p-6 shadow-sm">
          <h2 className="text-base font-semibold">Instant Emergency Withdrawal</h2>
          <select
            value={selectedPocket}
            onChange={(e) => setSelectedPocket(e.target.value)}
            aria-label="Emergency pocket"
            disabled={!hasPockets}
            className="w-full rounded-xl border border-black/15 px-3 py-2 text-xs disabled:opacity-50"
          >
            {!hasPockets ? (
              <option value="">Create an emergency pocket first</option>
            ) : (
              data?.pockets.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.pocket_name}
                </option>
              ))
            )}
          </select>
          <input
            type="number"
            min="1"
            step="0.01"
            required
            value={withdrawRupees}
            onChange={(e) => setWithdrawRupees(e.target.value)}
            placeholder="Withdrawal amount (₹)"
            aria-label="Withdrawal amount in rupees"
            className="w-full rounded-xl border border-black/15 px-3 py-2 font-mono text-xs"
          />
          <input
            required
            value={withdrawReason}
            onChange={(e) => setWithdrawReason(e.target.value)}
            placeholder="Reason for emergency withdrawal"
            className="w-full rounded-xl border border-black/15 px-3 py-2 text-xs"
          />
          <button
            type="submit"
            disabled={!hasPockets}
            className="w-full rounded-full bg-[#292f21] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#485735] disabled:opacity-45"
          >
            {withdrawRupees ? `Withdraw ₹${withdrawRupees} Immediately` : "Withdraw Immediately"}
          </button>
        </form>

        <form onSubmit={createPocket} className="space-y-3 rounded-2xl border border-black/10 bg-white p-6 shadow-sm">
          <h2 className="text-base font-semibold">Create Custom Emergency Pocket</h2>
          <input
            required
            value={pocketName}
            onChange={(e) => setPocketName(e.target.value)}
            placeholder="Pocket name (e.g. Clinic & Rain Buffer)"
            className="w-full rounded-xl border border-black/15 px-3 py-2 text-xs"
          />
          <input
            type="number"
            min="0"
            step="0.01"
            value={targetRupees}
            onChange={(e) => setTargetRupees(e.target.value)}
            placeholder="Reserve amount / target (₹)"
            className="w-full rounded-xl border border-black/15 px-3 py-2 font-mono text-xs"
          />
          <label className="flex items-start gap-2 rounded-xl border border-[#485735]/20 bg-[#f4fdf6] p-2.5 text-[11px] text-[#292f21] cursor-pointer">
            <input
              type="checkbox"
              checked={fundOnCreate}
              onChange={(e) => setFundOnCreate(e.target.checked)}
              className="mt-0.5 accent-[#485735]"
            />
            <span>Add this amount directly to Available Emergency Reserve on creation</span>
          </label>
          <input
            value={pocketDesc}
            onChange={(e) => setPocketDesc(e.target.value)}
            placeholder="Optional description"
            className="w-full rounded-xl border border-black/15 px-3 py-2 text-xs"
          />
          <button
            type="submit"
            className="w-full rounded-full border border-black/15 px-4 py-2.5 text-xs font-semibold hover:bg-[#ededd2]"
          >
            Create Emergency Pocket
          </button>
        </form>
      </div>

      {/* History */}
      <section className="rounded-2xl border border-black/10 bg-white p-6 shadow-sm">
        <h2 className="text-base font-semibold">Emergency Reserve Ledger Activity</h2>
        <div className="mt-4 space-y-2 text-xs">
          {(data?.history.length ?? 0) === 0 ? (
            <p className="text-[#686c68]">No emergency reserve transactions posted yet.</p>
          ) : (
            data?.history.map((h) => (
              <div key={h.id} className="flex flex-wrap items-center justify-between border-b border-black/5 py-2">
                <div>
                  <span className="font-mono font-semibold text-[#485735]">{h.journal_reference}</span>
                  <span className="ml-2 text-[#585c58]">{h.description}</span>
                </div>
                <span className="font-mono font-semibold">{formatInrPaise(h.amount_paise)}</span>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
