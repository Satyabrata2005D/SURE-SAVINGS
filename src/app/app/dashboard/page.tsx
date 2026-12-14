"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  Coins,
  HeartPulse,
  Lock,
  Mic,
  Plus,
  ReceiptText,
  Search,
  ShieldCheck,
  Sparkles,
  Target,
  TrendingUp,
} from "lucide-react";
import { SixBalanceTaxonomyGrid, type SixBalanceData } from "@/components/design-system/CorePrimitives";
import { RiveStatePulseBadge } from "@/components/motion/RiveStatePulseBadge";
import { Spatial3DCard } from "@/components/motion/Spatial3DCard";
import { formatInrPaise, parseDecimalRupeesToPaise } from "@/domain/money/money";
import { parseVoiceSaveUtterance } from "@/domain/goals/voiceParser";

interface CategorySummary {
  id: string;
  category_name: string;
  parent_category_id: string | null;
}

interface GoalRow {
  id: string;
  goalName: string;
  description: string | null;
  targetAmountPaise: string;
  startDate: string;
  endDate: string;
  status: string;
  metrics: {
    selfReportedPaise: string;
    verifiedPaise: string;
    eligibleProgressPaise: string;
    remainingPaise: string;
    remainingDays: number;
    requiredDailyPaise: string;
    affordableDailyPaise: string;
    feasibility: string;
  };
}

interface IncomeSummary {
  affordabilityProfile: {
    committed_obligations_paise: string;
    protected_cash_floor_paise: string;
    period_days: number;
  };
  totals: {
    totalIncomePaise: string;
    totalExpensesPaise: string;
    availableBeforeOptionalSavingsPaise: string;
    availableSurplusPaise: string;
    savingCeilingPaise: string;
    affordableDailyPaise: string;
  };
}

interface ReceivableItem {
  id: string;
  receivable_code: string;
  payer_name: string;
  payment_purpose: string;
  frequency: string | null;
  archived_at: string | null;
  carryForwardNextPaise?: string;
  latestInstallment: {
    id: string;
    due_date: string;
    total_due_paise: string;
    outstanding_amount_paise: string;
    status: string;
  } | null;
}

interface DashboardState {
  customerName: string;
  customerCode: string;
  environment: string;
  sixBalances: SixBalanceData;
  goals: GoalRow[];
  categoriesByGoal: Record<string, CategorySummary[]>;
  income: IncomeSummary | null;
  hasIncomeInputs: boolean;
  hasExpenseInputs: boolean;
  receivables: ReceivableItem[];
  receivablesTotalPaise: string;
  emergencyPocketId: string | null;
  primaryCommitmentId: string | null;
}

function getTimeGreetingIst(): string {
  const hourStr = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "numeric",
    hour12: false,
  }).format(new Date());
  const h = Number(hourStr);
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  return "Good evening";
}

function safeBigInt(val: string | number | bigint | null | undefined): bigint {
  if (typeof val === "bigint") return val;
  if (typeof val === "number") return Number.isFinite(val) ? BigInt(Math.trunc(val)) : 0n;
  if (typeof val === "string" && /^-?\d+$/.test(val.trim())) return BigInt(val.trim());
  return 0n;
}

function addDaysIso(startIso: string, days: number): string {
  const ms = new Date(`${startIso}T00:00:00Z`).getTime() + Math.max(1, days - 1) * 86_400_000;
  return new Date(ms).toISOString().slice(0, 10);
}

export default function CustomerDashboardPage() {
  const todayIso = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());

  const [state, setState] = useState<DashboardState | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyMsg, setBusyMsg] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: "ok" | "err"; msg: string } | null>(null);

  // CAL-03 Daily Calendar Entry (no pre-filled amount)
  const [selectedGoalId, setSelectedGoalId] = useState("");
  const selectedGoalIdRef = useRef("");
  const [selectedCategoryId, setSelectedCategoryId] = useState("");
  const [saveDate, setSaveDate] = useState(todayIso);
  const [saveAmountRupees, setSaveAmountRupees] = useState("");
  const [voiceInputText, setVoiceInputText] = useState("");
  const [voiceListening, setVoiceListening] = useState(false);

  // GOAL-01..07 Plan Builder (100% user-entered, blank defaults)
  const [showSetup, setShowSetup] = useState(false);
  const [planName, setPlanName] = useState("");
  const [planTargetRupees, setPlanTargetRupees] = useState("");
  const [planDays, setPlanDays] = useState("30");
  const [planStartDate, setPlanStartDate] = useState(todayIso);
  const [planIncomeFreq, setPlanIncomeFreq] = useState<"DAILY" | "WEEKLY" | "MONTHLY" | "QUARTERLY" | "YEARLY">("DAILY");
  const [planPeriodIncomeRupees, setPlanPeriodIncomeRupees] = useState("");
  const [planExpensesRupees, setPlanExpensesRupees] = useState("");
  const [planCashFloorRupees, setPlanCashFloorRupees] = useState("");
  const [planCategories, setPlanCategories] = useState<Array<{ name: string; rupees: string }>>([
    { name: "", rupees: "" },
  ]);

  // Money to Collect quick search inline
  const [recQuery, setRecQuery] = useState("");

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [profRes, ledRes, goalsRes, incRes, recRes, emgRes, comRes] = await Promise.all([
        fetch("/api/v1/profile/me", { cache: "no-store" }),
        fetch("/api/v1/ledger", { cache: "no-store" }),
        fetch("/api/v1/goals", { cache: "no-store" }),
        fetch("/api/v1/income", { cache: "no-store" }),
        fetch("/api/v1/receivables", { cache: "no-store" }),
        fetch("/api/v1/emergency", { cache: "no-store" }),
        fetch("/api/v1/commitments", { cache: "no-store" }),
      ]);
      const [profJson, ledJson, goalsJson, incJson, recJson, emgJson, comJson] = await Promise.all([
        profRes.json(),
        ledRes.json(),
        goalsRes.json(),
        incRes.json(),
        recRes.json(),
        emgRes.json(),
        comRes.json(),
      ]);

      const goalsList: GoalRow[] = goalsJson.success ? goalsJson.data.goals : [];
      const activeId = selectedGoalIdRef.current || goalsList[0]?.id || "";
      const categoriesByGoal: Record<string, CategorySummary[]> = {};
      if (activeId) {
        const gDetail = await fetch(`/api/v1/goals/${activeId}`, { cache: "no-store" }).then((r) => r.json());
        if (gDetail.success) {
          categoriesByGoal[activeId] = gDetail.data.categories;
        }
      }

      if (ledJson.success) {
        setState({
          customerName: profJson.success ? profJson.data.full_legal_name : "Customer",
          customerCode: profJson.success ? profJson.data.customer_code : "",
          environment: ledJson.data.environment,
          sixBalances: ledJson.data.sixBalances,
          goals: goalsList,
          categoriesByGoal,
          income: incJson.success ? incJson.data : null,
          hasIncomeInputs: Boolean(incJson.success && incJson.data?.sources?.length > 0),
          hasExpenseInputs: Boolean(incJson.success && incJson.data?.expenses?.length > 0),
          receivables: recJson.success ? recJson.data.receivables : [],
          receivablesTotalPaise: recJson.success ? recJson.data.summary.totalOutstandingPaise : "0",
          emergencyPocketId: emgJson.success ? emgJson.data.pockets[0]?.id ?? null : null,
          primaryCommitmentId: comJson.success ? comJson.data.commitments[0]?.id ?? null : null,
        });

        if (activeId && !selectedGoalIdRef.current) {
          selectedGoalIdRef.current = activeId;
          setSelectedGoalId(activeId);
          const firstCat = categoriesByGoal[activeId]?.[0]?.id ?? "";
          if (firstCat) setSelectedCategoryId(firstCat);
        }
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  async function handleSelectGoal(nextGoalId: string) {
    selectedGoalIdRef.current = nextGoalId;
    setSelectedGoalId(nextGoalId);
    if (!nextGoalId) return;
    if (state?.categoriesByGoal[nextGoalId]) {
      setSelectedCategoryId(state.categoriesByGoal[nextGoalId][0]?.id ?? "");
      return;
    }
    const gDetail = await fetch(`/api/v1/goals/${nextGoalId}`, { cache: "no-store" }).then((r) => r.json());
    if (gDetail.success) {
      setState((prev) =>
        prev
          ? { ...prev, categoriesByGoal: { ...prev.categoriesByGoal, [nextGoalId]: gDetail.data.categories } }
          : prev,
      );
      setSelectedCategoryId(gDetail.data.categories[0]?.id ?? "");
    }
  }

  async function handleQuickDailySave(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    const gid = selectedGoalId || state?.goals[0]?.id;
    const cid = selectedCategoryId || (gid ? state?.categoriesByGoal[gid]?.[0]?.id : "");
    if (!gid || !cid) {
      setFeedback({ kind: "err", msg: "Create a goal and category first to record daily calendar entries." });
      return;
    }
    setBusyMsg("Saving calendar mark…");
    try {
      const amountPaise = parseDecimalRupeesToPaise(saveAmountRupees).toString();
      const res = await fetch(`/api/v1/goals/${gid}/calendar`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": `dash-cal-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        },
        body: JSON.stringify({
          categoryId: cid,
          entryDate: saveDate,
          amountPaise,
          notes: "Daily calendar save from SURE SAVINGS portal",
        }),
      });
      const json = await res.json();
      if (!json.success) {
        setFeedback({ kind: "err", msg: json.error?.message || "Could not record entry." });
        return;
      }
      const nextDaily = json.data?.recalculatedDailyTarget?.requiredDailyPaise;
      const reachedGoal = safeBigInt(json.data?.recalculatedDailyTarget?.remainingPaise ?? "1") === 0n;
      setFeedback({
        kind: "ok",
        msg: reachedGoal
          ? `Recorded ₹${saveAmountRupees} on ${saveDate}! Congratulations — this goal target is now reached (CAL-07).`
          : `Saved ₹${saveAmountRupees} on ${saveDate} (Self-Reported). Updated daily target: ${
              nextDaily ? formatInrPaise(nextDaily) : "Recalculated"
            }.`,
      });
      await loadAll();
    } finally {
      setBusyMsg(null);
    }
  }

  function applyVoicePhrase(phrase: string) {
    setVoiceInputText(phrase);
    const parsed = parseVoiceSaveUtterance(phrase);
    if (parsed.amountRupees) {
      setSaveAmountRupees(parsed.amountRupees);
      setFeedback({
        kind: "ok",
        msg: `Voice parsed ₹${parsed.amountRupees} (${parsed.detectedLanguageHint.toUpperCase()}). Press Enter or Save Today to confirm.`,
      });
    } else {
      setFeedback({
        kind: "err",
        msg: "Say or type an amount such as 'I saved ₹300 today' or 'আজ ৩০০ টাকা জমিয়েছি'.",
      });
    }
  }

  function startBrowserVoiceCapture() {
    type SpeechRecCtor = new () => {
      lang: string;
      interimResults: boolean;
      maxAlternatives: number;
      onresult: (ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
      onerror: () => void;
      onend: () => void;
      start: () => void;
    };
    const win = window as unknown as { SpeechRecognition?: SpeechRecCtor; webkitSpeechRecognition?: SpeechRecCtor };
    const Ctor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Ctor) {
      setFeedback({
        kind: "err",
        msg: "Browser SpeechRecognition unavailable — type your EN/BN/HI phrase into the Voice Entry box below.",
      });
      return;
    }
    const rec = new Ctor();
    rec.lang = "en-IN";
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    setVoiceListening(true);
    rec.onresult = (ev) => {
      const txt = ev.results[0]?.[0]?.transcript || "";
      applyVoicePhrase(txt);
    };
    rec.onerror = () => setVoiceListening(false);
    rec.onend = () => setVoiceListening(false);
    rec.start();
  }

  async function handleQuickEmergencyAdd(rupees: number) {
    setFeedback(null);
    if (!state?.emergencyPocketId) {
      setFeedback({ kind: "err", msg: "Create an emergency pocket inside Emergency Fund first." });
      return;
    }
    setBusyMsg(`Adding ₹${rupees} to emergency reserve…`);
    try {
      const res = await fetch("/api/v1/deposits", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": `emg-add-${Date.now()}`,
        },
        body: JSON.stringify({
          destinationType: "EMERGENCY_POCKET",
          destinationId: state.emergencyPocketId,
          amountPaise: String(rupees * 100),
          providerMode: "SIMULATED",
        }),
      });
      const json = await res.json();
      if (!json.success) {
        setFeedback({ kind: "err", msg: json.error?.message || "Emergency deposit failed." });
        return;
      }
      setFeedback({
        kind: "ok",
        msg: `Added ₹${rupees} to your separate Emergency Reserve (SIMULATED Model A sandbox). Always unlocked with zero fee.`,
      });
      await loadAll();
    } finally {
      setBusyMsg(null);
    }
  }

  async function handleSaveRealFinancialSetup(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setBusyMsg("Saving goal, categories, and income plan…");
    try {
      const periodDaysNum = Math.max(1, Math.min(3650, Number(planDays) || 30));
      const periodIncomePaise = parseDecimalRupeesToPaise(planPeriodIncomeRupees).toString();
      const expensesPaise = parseDecimalRupeesToPaise(planExpensesRupees).toString();
      const cashFloorPaise = parseDecimalRupeesToPaise(planCashFloorRupees).toString();
      const targetPaise = parseDecimalRupeesToPaise(planTargetRupees).toString();
      const endDate = addDaysIso(planStartDate, periodDaysNum);

      const srcRes = await fetch("/api/v1/income", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "SOURCE",
          sourceName: `${planIncomeFreq} Income Stream`,
          incomeFrequency: planIncomeFreq,
          expectedAmountPaise: periodIncomePaise,
          isVariable: true,
        }),
      }).then((r) => r.json());

      if (srcRes.success && safeBigInt(periodIncomePaise) > 0n) {
        await fetch("/api/v1/income", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            type: "ENTRY",
            incomeSourceId: srcRes.data.id,
            amountPaise: periodIncomePaise,
            earningDate: planStartDate,
            notes: `Recorded via Goal Setup (${planIncomeFreq})`,
          }),
        });
      }

      if (safeBigInt(expensesPaise) > 0n) {
        await fetch("/api/v1/income", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            type: "EXPENSE",
            expenseLabel: "Essential Expenses",
            amountPaise: expensesPaise,
            periodStart: planStartDate,
            periodEnd: endDate,
            recurring: true,
          }),
        });
      }

      await fetch("/api/v1/income", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "AFFORDABILITY_PROFILE",
          committedObligationsPaise: "0",
          protectedCashFloorPaise: cashFloorPaise,
          periodDays: Math.min(365, periodDaysNum),
        }),
      });

      const initialCategories = planCategories
        .filter((c) => c.name.trim().length > 0)
        .map((c) => ({
          categoryName: c.name.trim(),
          allocatedAmountPaise: parseDecimalRupeesToPaise(c.rupees).toString(),
        }));

      const gRes = await fetch("/api/v1/goals", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": `setup-${Date.now()}`,
        },
        body: JSON.stringify({
          goalName: planName,
          targetAmountPaise: targetPaise,
          startDate: planStartDate,
          endDate,
          allowUnallocatedActivation: true,
          initialCategories,
        }),
      }).then((r) => r.json());

      if (!gRes.success) {
        setFeedback({ kind: "err", msg: gRes.error?.message || "Could not create goal plan." });
        return;
      }

      setShowSetup(false);
      selectedGoalIdRef.current = gRes.data.id;
      setSelectedGoalId(gRes.data.id);
      setFeedback({
        kind: "ok",
        msg: `Created goal "${planName}" (₹${planTargetRupees} over ${periodDaysNum} days starting ${planStartDate}). Daily target calculated below.`,
      });
      await loadAll();
    } finally {
      setBusyMsg(null);
    }
  }

  async function handleQuickReceivableAction(item: ReceivableItem, action: "YES" | "NO") {
    if (!item.latestInstallment) return;
    setFeedback(null);
    setBusyMsg(action === "YES" ? "Recording received payment…" : "Marking unpaid & sending pending SMS…");
    try {
      const payload =
        action === "YES"
          ? {
              action: "RECORD_PAYMENT",
              installmentId: item.latestInstallment.id,
              amountPaise: item.latestInstallment.outstanding_amount_paise,
              paymentDate: todayIso,
            }
          : {
              action: "MARK_UNPAID",
              installmentId: item.latestInstallment.id,
            };

      const res = await fetch("/api/v1/receivables", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }).then((r) => r.json());

      if (!res.success) {
        setFeedback({ kind: "err", msg: res.error?.message || "Action failed." });
        return;
      }

      if (action === "YES") {
        setFeedback({
          kind: "ok",
          msg: `Marked YES (Received) for ${item.payer_name} and recorded date received. View or export in Money to Collect.`,
        });
      } else {
        setFeedback({
          kind: "ok",
          msg: `Marked NO (Unpaid) for ${item.payer_name}. Pending payment SMS dispatched (${
            res.data?.autoReminder?.recipient_reference_masked ?? "guardian/payer phone"
          }) and carried forward automatically (COL-05 / COL-06).`,
        });
      }
      await loadAll();
    } finally {
      setBusyMsg(null);
    }
  }

  const activeGoal = state?.goals.find((g) => g.id === selectedGoalId) ?? state?.goals[0] ?? null;
  const activeGoalCategories = activeGoal ? state?.categoriesByGoal[activeGoal.id] ?? [] : [];
  const primaryIncome = Number(safeBigInt(state?.income?.totals.totalIncomePaise));
  const primaryExpenses = Number(safeBigInt(state?.income?.totals.totalExpensesPaise));
  const safeCap = Number(safeBigInt(state?.income?.totals.savingCeilingPaise));
  const selfSaved = Number(safeBigInt(state?.sixBalances.selfReportedSavingsPaise));
  const verifiedBal = Number(safeBigInt(state?.sixBalances.verifiedDepositedBalancePaise));
  const emgBal = Number(safeBigInt(state?.sixBalances.availableEmergencyBalancePaise));
  const maxBar = Math.max(primaryIncome, primaryExpenses, safeCap, selfSaved, verifiedBal, emgBal, 100);

  const distBars = [
    { label: "Income", val: primaryIncome, color: "linear-gradient(180deg,#292f21,#485735)" },
    { label: "Expenses", val: primaryExpenses, color: "linear-gradient(180deg,#a9b77f,#75864d)" },
    { label: "70% Cap", val: safeCap, color: "linear-gradient(180deg,#8c9cb7,#5f708d)" },
    { label: "Reported", val: selfSaved, color: "linear-gradient(180deg,#b7c58f,#93a867)" },
    { label: "Verified", val: verifiedBal, color: "linear-gradient(180deg,#485735,#292f21)" },
    { label: "Emergency", val: emgBal, color: "linear-gradient(180deg,#c5b89d,#8f8266)" },
  ];

  const completedGoals = (state?.goals ?? []).filter(
    (g) => g.status === "COMPLETED" || safeBigInt(g.metrics?.remainingPaise ?? "1") === 0n,
  );

  const periodDaysCount = state?.income?.affordabilityProfile?.period_days || 30;
  const avgDailyIncomePaise = safeBigInt(state?.income?.totals.totalIncomePaise) / BigInt(Math.max(1, periodDaysCount));

  const filteredReceivables = (state?.receivables ?? [])
    .filter((r) => !r.archived_at)
    .filter((r) => {
      if (!recQuery.trim()) return true;
      const q = recQuery.toLowerCase();
      return (
        r.receivable_code.toLowerCase().includes(q) ||
        r.payer_name.toLowerCase().includes(q) ||
        r.payment_purpose.toLowerCase().includes(q)
      );
    });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-[#585c58]">
            CUSTOMER FINANCIAL WORKSPACE · PERSONALIZED LIVE LEDGER
          </p>
          <h1 className="mt-1 text-2xl font-normal tracking-[-0.02em] text-[#181b16] sm:text-3xl">
            {getTimeGreetingIst()},{" "}
            <span className="font-semibold text-[#485735]">{state?.customerName || "Customer"}</span>.
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setShowSetup((s) => !s)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-[#485735]/35 bg-white px-4 text-xs font-medium text-[#292f21] shadow-sm transition hover:bg-[#ededd2]"
          >
            <Sparkles className="h-3.5 w-3.5 text-[#485735]" aria-hidden="true" />
            <span>{showSetup ? "Close Goal Builder" : "Create New Goal"}</span>
          </button>
          <Link
            href="/app/goals"
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-[#1e1e1c] px-4 text-xs font-medium text-white shadow-sm transition hover:bg-[#292f21]"
          >
            <Target className="h-3.5 w-3.5" aria-hidden="true" />
            <span>All Goals</span>
          </Link>
        </div>
      </div>

      {(busyMsg || feedback) && (
        <div
          role={feedback?.kind === "err" ? "alert" : "status"}
          className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs ${
            feedback?.kind === "err"
              ? "border-red-200 bg-red-50 text-red-800"
              : "border-[#485735]/25 bg-[#f4fdf6] text-[#292f21]"
          }`}
        >
          <span>{busyMsg || feedback?.msg}</span>
          {feedback && (
            <button type="button" onClick={() => setFeedback(null)} className="underline">
              Dismiss
            </button>
          )}
        </div>
      )}

      {completedGoals.length > 0 && (
        <section className="rounded-[24px] border border-[#485735]/35 bg-gradient-to-r from-[#eff7e8] via-white to-[#f4fdf6] p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#485735] text-white">
                <CheckCircle2 className="h-5 w-5" />
              </span>
              <div>
                <p className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-[#485735]">
                  CAL-07 · CONGRATULATIONS — GOAL REACHED
                </p>
                <h2 className="text-base font-semibold text-[#1e1e1c]">
                  {completedGoals[0].goalName} target of {formatInrPaise(completedGoals[0].targetAmountPaise)} is reached!
                </h2>
                <p className="mt-0.5 text-xs text-[#585c58]">
                  Maturity reached without breaking midway. Initiate a verified payout to your own bank account (Q-02 separation preserved).
                </p>
              </div>
            </div>
            <Link
              href="/app/commitments"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-[#292f21] px-5 text-xs font-semibold text-white hover:bg-black"
            >
              <span>Withdraw Goal Funds</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </section>
      )}

      {showSetup && (
        <section className="rounded-[28px] border border-[#485735]/25 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/10 pb-3">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#485735]">
                USER-DEFINED GOAL &amp; CATEGORY PLANNER
              </p>
              <h2 className="text-lg font-medium text-[#1e1e1c]">
                Enter Your Goal, Income Stream &amp; Categories
              </h2>
              <p className="text-[11px] text-[#585c58]">
                Inspiration examples: medical reserve, monthly house rent, or personal purchase. Define only what applies to you.
              </p>
            </div>
          </div>

          <form onSubmit={handleSaveRealFinancialSetup} className="mt-4 space-y-4">
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label htmlFor="s-gname" className="block text-xs font-medium">
                  GOAL-01 · Goal Name
                </label>
                <input
                  id="s-gname"
                  required
                  value={planName}
                  onChange={(e) => setPlanName(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-black/15 bg-[#fcfdfd] px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label htmlFor="s-target" className="block text-xs font-medium">
                  Goal Amount (₹)
                </label>
                <input
                  id="s-target"
                  type="number"
                  min="1"
                  required
                  value={planTargetRupees}
                  onChange={(e) => setPlanTargetRupees(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-black/15 bg-[#fcfdfd] px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label htmlFor="s-days" className="block text-xs font-medium">
                  GOAL-04 · Days Needed
                </label>
                <input
                  id="s-days"
                  type="number"
                  min="1"
                  max="3650"
                  required
                  value={planDays}
                  onChange={(e) => setPlanDays(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-black/15 bg-[#fcfdfd] px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label htmlFor="s-start" className="block text-xs font-medium">
                  GOAL-05 · Plan Start Date
                </label>
                <input
                  id="s-start"
                  type="date"
                  required
                  value={planStartDate}
                  onChange={(e) => setPlanStartDate(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-black/15 bg-[#fcfdfd] px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label htmlFor="s-freq" className="block text-xs font-medium">
                  GOAL-02 · How You Earn
                </label>
                <select
                  id="s-freq"
                  value={planIncomeFreq}
                  onChange={(e) => setPlanIncomeFreq(e.target.value as typeof planIncomeFreq)}
                  className="mt-1 w-full rounded-xl border border-black/15 bg-[#fcfdfd] px-3 py-2 text-xs"
                >
                  <option value="DAILY">Daily</option>
                  <option value="WEEKLY">Weekly</option>
                  <option value="MONTHLY">Monthly</option>
                  <option value="QUARTERLY">Quarterly</option>
                  <option value="YEARLY">Yearly</option>
                </select>
              </div>
              <div>
                <label htmlFor="s-inc" className="block text-xs font-medium">
                  GOAL-03 · Average Income (₹)
                </label>
                <input
                  id="s-inc"
                  type="number"
                  min="0"
                  value={planPeriodIncomeRupees}
                  onChange={(e) => setPlanPeriodIncomeRupees(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-black/15 bg-[#fcfdfd] px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label htmlFor="s-exp" className="block text-xs font-medium">
                  Essential Expenses (₹)
                </label>
                <input
                  id="s-exp"
                  type="number"
                  min="0"
                  value={planExpensesRupees}
                  onChange={(e) => setPlanExpensesRupees(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-black/15 bg-[#fcfdfd] px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label htmlFor="s-floor" className="block text-xs font-medium">
                  CUR-01 · Protected Cash Floor (₹)
                </label>
                <input
                  id="s-floor"
                  type="number"
                  min="0"
                  value={planCashFloorRupees}
                  onChange={(e) => setPlanCashFloorRupees(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-black/15 bg-[#fcfdfd] px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div className="space-y-2 border-t border-black/10 pt-3">
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium text-[#1e1e1c]">
                  GOAL-06 · Family &amp; Bill Categories (Sum matches Goal Target)
                </p>
                <button
                  type="button"
                  onClick={() => setPlanCategories((prev) => [...prev, { name: "", rupees: "0" }])}
                  className="inline-flex items-center gap-1 rounded-full border border-black/15 bg-white px-3 py-1 text-[11px] font-medium"
                >
                  <Plus className="h-3 w-3" /> Add Category
                </button>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {planCategories.map((c, idx) => (
                  <div key={idx} className="flex gap-1.5">
                    <input
                      value={c.name}
                      placeholder="Category (e.g. Medicine)"
                      onChange={(e) =>
                        setPlanCategories((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, name: e.target.value } : row)),
                        )
                      }
                      className="flex-1 rounded-xl border border-black/15 bg-[#fcfdfd] px-2.5 py-1.5 text-xs"
                    />
                    <input
                      type="number"
                      min="0"
                      value={c.rupees}
                      placeholder="₹"
                      onChange={(e) =>
                        setPlanCategories((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, rupees: e.target.value } : row)),
                        )
                      }
                      className="w-24 rounded-xl border border-black/15 bg-[#fcfdfd] px-2.5 py-1.5 font-mono text-xs"
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-[11px] text-[#585c58]">
                Initial daily pace preview:{" "}
                <strong className="font-mono text-[#1e1e1c]">
                  ₹{Math.ceil((Number(planTargetRupees) || 0) / Math.max(1, Number(planDays) || 1)).toLocaleString("en-IN")}/day
                </strong>
              </p>
              <button
                type="submit"
                className="rounded-full bg-[#1e1e1c] px-6 py-2.5 text-xs font-semibold text-white hover:bg-[#292f21]"
              >
                Save Goal &amp; Activate Calendar (GOAL-07)
              </button>
            </div>
          </form>
        </section>
      )}

      {state && (
        <section className="grid grid-cols-1 gap-5 lg:grid-cols-[1.05fr_0.95fr]">
          <Spatial3DCard
            maxTiltDeg={2.4}
            glowColor="rgba(169, 183, 127, 0.2)"
            className="rounded-[28px]"
          >
            <div className="flex h-full flex-col justify-between rounded-[28px] bg-gradient-to-br from-[#292f21] via-[#344028] to-[#1d2217] p-6 text-white shadow-[0_24px_60px_-14px_rgba(24,31,18,0.45)]">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[10px] font-medium uppercase tracking-[0.16em] text-[#a9b77f]">
                    MODEL A LEDGER MIRROR · CUSTODY SEPARATED (Q-02)
                  </span>
                  <RiveStatePulseBadge mode={state.environment === "PRODUCTION" ? "VERIFIED" : "SIMULATED"} label={state.environment} />
                </div>

                <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <p className="text-xs text-white/70">Verified / Simulated Balance</p>
                    <p className="mt-0.5 font-mono text-3xl font-semibold tracking-tight tabular-nums">
                      {formatInrPaise(state.sixBalances.verifiedDepositedBalancePaise, true)}
                    </p>
                    <p className="mt-1 text-[11px] text-[#ededd2]">
                      Self-Reported Tracking: <strong className="font-mono">{formatInrPaise(state.sixBalances.selfReportedSavingsPaise)}</strong>
                    </p>
                  </div>

                  {activeGoal ? (
                    <div className="rounded-2xl border border-white/15 bg-black/20 p-3.5">
                      <div className="flex items-center justify-between text-[10px] uppercase tracking-[0.12em] text-[#a9b77f]">
                        <span>CAL-01 / CAL-02 DAILY TARGET</span>
                        <span>{activeGoal.metrics.remainingDays}d left</span>
                      </div>
                      <p className="mt-1 font-mono text-2xl font-semibold tabular-nums">
                        {formatInrPaise(activeGoal.metrics.requiredDailyPaise, true)}
                        <span className="text-xs font-normal text-white/70">/day</span>
                      </p>
                      <p className="mt-0.5 text-[11px] text-white/75">
                        {state.hasIncomeInputs
                          ? <>Avg daily income: <strong className="font-mono">{formatInrPaise(avgDailyIncomePaise)}</strong> · Formula: (X − S) ÷ D</>
                          : "Provisional target — add income & cash floor in Income & Affordability."}
                      </p>
                    </div>
                  ) : (
                    <div className="rounded-2xl border border-white/15 bg-black/20 p-3.5 text-xs text-white/85 flex flex-col justify-between">
                      <span>You haven&apos;t created a savings goal yet.</span>
                      <button
                        type="button"
                        onClick={() => setShowSetup(true)}
                        className="mt-2 self-start rounded-full bg-[#a9b77f] px-3.5 py-1 text-[11px] font-semibold text-[#11150f]"
                      >
                        CREATE YOUR FIRST GOAL
                      </button>
                    </div>
                  )}
                </div>
              </div>

              <div className="mt-5 grid grid-cols-2 gap-2 border-t border-white/15 pt-4 sm:grid-cols-4">
                <Link
                  href="/app/goals"
                  className="rounded-xl border border-white/15 bg-white/10 px-3 py-2 text-center text-[11px] font-medium hover:bg-white/20"
                >
                  Goal Calendar
                </Link>
                <Link
                  href="/app/income"
                  className="rounded-xl border border-white/15 bg-white/10 px-3 py-2 text-center text-[11px] font-medium hover:bg-white/20"
                >
                  Income &amp; 70% Rule
                </Link>
                <Link
                  href="/app/emergency"
                  className="rounded-xl border border-white/15 bg-white/10 px-3 py-2 text-center text-[11px] font-medium hover:bg-white/20"
                >
                  Emergency Fund
                </Link>
                <Link
                  href="/app/commitments"
                  className="rounded-xl border border-white/15 bg-white/10 px-3 py-2 text-center text-[11px] font-medium hover:bg-white/20"
                >
                  Locked Fund Rules
                </Link>
              </div>
            </div>
          </Spatial3DCard>

          <div className="flex flex-col gap-4">
            <div className="rounded-[24px] border border-black/[0.08] bg-white/95 p-5 shadow-sm">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-[10px] font-medium uppercase tracking-[0.14em] text-[#585c58]">
                    CUR-01 · 70% SURPLUS BUDGET BREAKDOWN
                  </p>
                  <h2 className="text-base font-medium text-[#1e1e1c]">Your Real Financial Distribution</h2>
                </div>
                <Link href="/app/analytics" className="text-xs font-medium text-[#485735] underline underline-offset-4">
                  What-If Forecast →
                </Link>
              </div>

              <div className="mt-4 grid grid-cols-6 items-end gap-2.5 h-24 pt-2">
                {primaryIncome === 0 && primaryExpenses === 0 && selfSaved === 0 && verifiedBal === 0 && emgBal === 0 ? (
                  <div className="col-span-6 flex h-full items-center justify-center rounded-xl border border-dashed border-black/15 bg-[#f7f7f5] px-4 text-center text-xs text-[#585c58]">
                    You haven&apos;t added income, expenses, or savings records yet. Add records to render your real financial chart.
                  </div>
                ) : (
                  distBars.map((b) => {
                    const pct = b.val === 0 ? 4 : Math.max(12, Math.round((b.val / maxBar) * 100));
                    return (
                      <div key={b.label} className="flex h-full flex-col items-center justify-end gap-1">
                        <div
                          className="w-full max-w-[30px] rounded-t-lg transition-all duration-500"
                          style={{ height: `${pct}%`, background: b.color }}
                          title={`${b.label}: ${formatInrPaise(String(Math.trunc(b.val)))}`}
                        />
                        <span className="text-[10px] text-[#585c58]">{b.label}</span>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 rounded-[24px] border border-[#485735]/20 bg-[#f4fdf6] p-5 shadow-sm">
              <div>
                <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#2f5d24]">
                  <HeartPulse className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>EMG-01 TO EMG-03 · UNLOCKED EMERGENCY FUND</span>
                </div>
                <p className="mt-1 font-mono text-2xl font-semibold text-[#1e1e1c] tabular-nums">
                  {formatInrPaise(state.sixBalances.availableEmergencyBalancePaise)}
                </p>
                <p className="text-[11px] text-[#585c58]">
                  Separate open reserve — withdraw anytime without breaking goals or calling support.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {state.emergencyPocketId ? (
                  <>
                    <button
                      type="button"
                      onClick={() => void handleQuickEmergencyAdd(20)}
                      className="rounded-full border border-[#485735]/30 bg-white px-3 py-1.5 text-xs font-medium text-[#292f21] hover:bg-[#ededd2]"
                    >
                      +₹20
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleQuickEmergencyAdd(100)}
                      className="rounded-full border border-[#485735]/30 bg-white px-3 py-1.5 text-xs font-medium text-[#292f21] hover:bg-[#ededd2]"
                    >
                      +₹100
                    </button>
                  </>
                ) : null}
                <Link
                  href="/app/emergency"
                  className="rounded-full bg-[#292f21] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-black"
                >
                  {state.emergencyPocketId ? "Withdraw Anytime" : "Create Pocket"}
                </Link>
              </div>
            </div>
          </div>
        </section>
      )}

      {state && <SixBalanceTaxonomyGrid balances={state.sixBalances} environment={state.environment} />}

      <section className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="lg:col-span-6 rounded-[26px] border border-black/[0.08] bg-white/95 p-5 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#485735]">
                CAL-03 TO CAL-06 · DAILY SAVINGS CALENDAR MARK
              </p>
              <h2 className="mt-0.5 flex items-center gap-2 text-lg font-medium text-[#1e1e1c]">
                <CalendarDays className="h-4 w-4 text-[#485735]" aria-hidden="true" />
                Save Today — Press Enter to Recalculate Target
              </h2>
            </div>
            <span className="rounded-full bg-[#f4f6f1] px-2.5 py-1 text-[10px] font-medium text-[#585c58]">
              Q-02 · Non-Custodial Tracking
            </span>
          </div>

          <form onSubmit={handleQuickDailySave} className="mt-4 space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="dash-goal" className="block text-[11px] font-medium text-[#585c58]">
                  Active Goal
                </label>
                <select
                  id="dash-goal"
                  value={selectedGoalId}
                  onChange={(e) => void handleSelectGoal(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-black/15 bg-[#fcfdfd] px-3 py-2 text-xs"
                >
                  {(state?.goals ?? []).map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.goalName} ({formatInrPaise(g.targetAmountPaise)})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="dash-cat" className="block text-[11px] font-medium text-[#585c58]">
                  Category Bucket
                </label>
                <select
                  id="dash-cat"
                  value={selectedCategoryId}
                  onChange={(e) => setSelectedCategoryId(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-black/15 bg-[#fcfdfd] px-3 py-2 text-xs"
                >
                  {activeGoalCategories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.category_name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="dash-date" className="block text-[11px] font-medium text-[#585c58]">
                  Calendar Date
                </label>
                <input
                  id="dash-date"
                  type="date"
                  value={saveDate}
                  onChange={(e) => setSaveDate(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-black/15 bg-[#fcfdfd] px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label htmlFor="dash-amt" className="block text-[11px] font-medium text-[#585c58]">
                  Amount Saved Today (₹) — Press Enter
                </label>
                <input
                  id="dash-amt"
                  type="number"
                  min="1"
                  required
                  placeholder="Enter amount saved (₹)"
                  value={saveAmountRupees}
                  onChange={(e) => setSaveAmountRupees(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#485735]/35 bg-[#fcfdfd] px-3 py-2 font-mono text-sm font-semibold"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="submit"
                className="inline-flex min-h-[40px] items-center gap-2 rounded-full bg-[#292f21] px-5 text-xs font-semibold text-white hover:bg-black"
              >
                <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Save Today</span>
              </button>
              {activeGoal && (
                <Link
                  href={`/app/goals/${activeGoal.id}`}
                  className="text-xs font-medium text-[#485735] underline underline-offset-4"
                >
                  Open Full 30-Day Grid &amp; Recovery Mode →
                </Link>
              )}
            </div>
          </form>

          <div className="mt-4 rounded-2xl border border-black/10 bg-[#f7f7f5] p-3.5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-[11px] font-medium text-[#292f21]">
                <Mic className="h-3.5 w-3.5 text-[#485735]" />
                ADV-11 · Voice Quick-Fill (English / বাংলা / हिन्दी)
              </span>
              <button
                type="button"
                onClick={startBrowserVoiceCapture}
                className="rounded-full border border-[#485735]/30 bg-white px-3 py-1 text-[10.5px] font-medium text-[#292f21] hover:bg-[#ededd2]"
              >
                {voiceListening ? "Listening…" : "Speak Amount"}
              </button>
            </div>
            <div className="flex gap-2">
              <input
                aria-label="Voice transcript phrase"
                value={voiceInputText}
                onChange={(e) => setVoiceInputText(e.target.value)}
                placeholder='e.g. "I saved ₹300 today" or "আজ ৩০০ টাকা"'
                className="flex-1 rounded-xl border border-black/15 bg-white px-3 py-1.5 text-xs"
              />
              <button
                type="button"
                onClick={() => applyVoicePhrase(voiceInputText)}
                className="rounded-xl bg-[#485735] px-3 py-1.5 text-[11px] font-medium text-white"
              >
                Parse
              </button>
            </div>
          </div>
        </div>

        <div className="lg:col-span-6 rounded-[26px] border border-black/[0.08] bg-white/95 p-5 shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#585c58]">
                  ACTIVE SAVINGS PLANS &amp; DAILY PACING
                </p>
                <h2 className="mt-0.5 text-lg font-medium text-[#1e1e1c]">Goal Commitment Summary</h2>
              </div>
              <Link
                href="/app/commitments"
                className="inline-flex items-center gap-1 rounded-full border border-black/15 bg-[#f7f7f5] px-3 py-1 text-[11px] font-medium text-[#1e1e1c]"
              >
                <Lock className="h-3 w-3 text-[#485735]" />
                Unlock Rules
              </Link>
            </div>

            <div className="mt-4 space-y-3">
              {loading && !state ? (
                <p className="text-xs text-[#585c58]">Loading active goals…</p>
              ) : (state?.goals ?? []).length === 0 ? (
                <div className="rounded-2xl border border-dashed border-black/15 bg-[#f7f7f5] p-5 text-center space-y-3">
                  <p className="text-xs text-[#585c58]">You haven&apos;t created a savings goal yet.</p>
                  <button
                    type="button"
                    onClick={() => setShowSetup(true)}
                    className="rounded-full bg-[#292f21] px-4 py-2 text-xs font-semibold text-white"
                  >
                    CREATE YOUR FIRST GOAL
                  </button>
                </div>
              ) : (
                (state?.goals ?? []).slice(0, 3).map((g) => {
                  const targetBig = safeBigInt(g.targetAmountPaise);
                  const savedBig = safeBigInt(g.metrics?.eligibleProgressPaise);
                  const pct =
                    targetBig > 0n
                      ? Math.min(100, Number((savedBig * 100n) / targetBig))
                      : 0;
                  return (
                    <Link
                      key={g.id}
                      href={`/app/goals/${g.id}`}
                      className="block rounded-2xl border border-black/10 bg-[#f7f7f5] p-3.5 transition hover:border-[#485735] hover:bg-white"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-medium text-[#1e1e1c]">{g.goalName}</span>
                        <span className="rounded-full bg-white px-2.5 py-0.5 font-mono text-[10.5px] font-medium text-[#292f21]">
                          {pct}% · {g.metrics?.remainingDays ?? 0}d left
                        </span>
                      </div>
                      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-black/10">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-[#485735] to-[#99ad6a]"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <div className="mt-2 flex flex-wrap justify-between text-[11px] text-[#585c58]">
                        <span>
                          Saved: <strong className="font-mono text-[#1e1e1c]">{formatInrPaise(savedBig)}</strong> /{" "}
                          {formatInrPaise(targetBig)}
                        </span>
                        <span>
                          Today&apos;s target:{" "}
                          <strong className="font-mono text-[#292f21]">
                            {formatInrPaise(safeBigInt(g.metrics?.requiredDailyPaise))}/d
                          </strong>
                        </span>
                      </div>
                    </Link>
                  );
                })
              )}
            </div>
          </div>

          <div className="mt-4 flex items-center justify-between gap-3 rounded-2xl border border-[#485735]/20 bg-[#f4fdf6] px-4 py-3 text-xs">
            <div className="flex items-center gap-2 text-[#292f21]">
              <ShieldCheck className="h-4 w-4 shrink-0 text-[#485735]" />
              <span>
                <strong>LOCK-02 / LOCK-06:</strong> Goal reserves stay locked until completion. Emergency unlock goes through Support &amp; Admin approval.
              </span>
            </div>
            <Link href="/app/commitments" className="shrink-0 font-semibold text-[#485735] underline">
              Request Unlock →
            </Link>
          </div>
        </div>
      </section>

      <section className="rounded-[28px] border border-black/[0.08] bg-white/95 p-5 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/10 pb-4">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#485735]">
              SECTION 8 · BELOW GOAL CALENDAR — COL-01 TO COL-10
            </p>
            <h2 className="mt-0.5 flex items-center gap-2 text-xl font-normal text-[#1e1e1c]">
              <ReceiptText className="h-5 w-5 text-[#485735]" aria-hidden="true" />
              Money to Collect{" "}
              <span className="font-mono text-sm text-[#585c58]">
                ({formatInrPaise(state?.receivablesTotalPaise ?? "0")} outstanding)
              </span>
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="relative flex items-center">
              <Search className="absolute left-3 h-3.5 w-3.5 text-[#585c58]" />
              <input
                type="search"
                value={recQuery}
                onChange={(e) => setRecQuery(e.target.value)}
                placeholder="Search ID or name…"
                className="rounded-full border border-black/15 bg-[#f7f7f5] py-1.5 pl-8 pr-3 text-xs"
              />
            </label>
            <Link
              href="/app/receivables"
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full bg-[#1e1e1c] px-4 text-xs font-medium text-white hover:bg-[#292f21]"
            >
              <Coins className="h-3.5 w-3.5" />
              <span>Manage All &amp; Export Excel (.xlsx) →</span>
            </Link>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          {filteredReceivables.length === 0 ? (
            <div className="col-span-full rounded-2xl border border-dashed border-black/15 bg-[#f7f7f5] p-5 text-center space-y-2">
              <p className="text-xs text-[#585c58]">Add someone who needs to pay you.</p>
              <Link href="/app/receivables" className="inline-block text-xs font-semibold text-[#485735] underline">
                Open Money to Collect →
              </Link>
            </div>
          ) : (
            filteredReceivables.slice(0, 6).map((r) => {
              const li = r.latestInstallment;
              const isPaid = li?.status === "PAID";
              return (
                <div
                  key={r.id}
                  className="flex flex-col justify-between rounded-2xl border border-black/10 bg-[#f7f7f5] p-4 text-xs space-y-3"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-semibold text-[#485735]">
                        {r.receivable_code}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                          isPaid ? "bg-[#e6f3e0] text-[#292f21]" : "bg-white text-[#6d4515] border border-black/10"
                        }`}
                      >
                        {li?.status ?? "SCHEDULED"}
                      </span>
                    </div>
                    <p className="mt-1 text-sm font-semibold text-[#1e1e1c]">{r.payer_name}</p>
                    <p className="text-[11px] text-[#585c58]">
                      {r.payment_purpose} · {r.frequency ?? "MONTHLY"}
                    </p>
                    <div className="mt-2 flex items-baseline justify-between font-mono">
                      <span className="text-base font-semibold text-[#1e1e1c]">
                        {formatInrPaise(li?.outstanding_amount_paise ?? "0")}
                      </span>
                      {!isPaid && r.carryForwardNextPaise && (
                        <span className="text-[10.5px] text-[#7a3e28]">
                          If unpaid → {formatInrPaise(r.carryForwardNextPaise)} next
                        </span>
                      )}
                    </div>
                  </div>

                  {!isPaid && li && (
                    <div className="flex gap-2 border-t border-black/10 pt-2.5">
                      <button
                        type="button"
                        onClick={() => void handleQuickReceivableAction(r, "YES")}
                        className="flex-1 rounded-full bg-[#485735] py-1.5 text-[11px] font-semibold text-white hover:bg-[#292f21]"
                      >
                        Yes (Received)
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleQuickReceivableAction(r, "NO")}
                        className="flex-1 rounded-full border border-[#8b2828]/30 bg-white py-1.5 text-[11px] font-semibold text-[#8b2828] hover:bg-[#fdecec]"
                      >
                        No (Unpaid + SMS)
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
}
