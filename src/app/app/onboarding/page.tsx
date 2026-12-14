"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  FolderTree,
  HeartPulse,
  Lock,
  Plus,
  ReceiptText,
  Save,
  ShieldCheck,
  Sparkles,
  Target,
  Trash2,
  UserCheck,
  Users,
  Wallet,
} from "lucide-react";
import { formatInrPaise, parseDecimalRupeesToPaise } from "@/domain/money/money";
import { useLocale } from "@/components/providers/LocaleProvider";
import type { SupportedLocale } from "@/i18n/messages";

const STEP_META = [
  { num: 1, title: "Personal Profile", icon: UserCheck },
  { num: 2, title: "Identity Verification", icon: ShieldCheck },
  { num: 3, title: "Income Sources", icon: Wallet },
  { num: 4, title: "Expenses", icon: ReceiptText },
  { num: 5, title: "Protected Cash Floor", icon: Lock },
  { num: 6, title: "Savings Goals", icon: Target },
  { num: 7, title: "Categories & Tree", icon: FolderTree },
  { num: 8, title: "Family & Participants", icon: Users },
  { num: 9, title: "Emergency Fund", icon: HeartPulse },
  { num: 10, title: "Money to Receive", icon: ReceiptText },
  { num: 11, title: "Review & Activate", icon: Sparkles },
] as const;

const PROFESSION_CATEGORIES = [
  "Delivery partner",
  "Private-sector salaried employee",
  "Doctor",
  "Business owner",
  "Entrepreneur",
  "Other",
];

interface OnboardingData {
  profile: {
    customer_code: string;
    full_legal_name: string;
    profession_group_label: string | null;
    occupation_label: string | null;
    income_range_label: string | null;
    preferred_language: string;
    city: string | null;
    district: string | null;
    state: string | null;
    pin_code: string | null;
  };
  isCompleted: boolean;
  currentStep: number;
  hasCurrentIncome: boolean | null;
  draft: Record<string, unknown>;
  kyc: Array<{ id: string; document_type: string; status: string; masked_identifier: string | null }>;
  incomeSources: Array<{
    id: string;
    source_name: string;
    income_frequency: string;
    expected_amount_paise: string | null;
    is_variable: boolean;
    started_on: string | null;
    notes: string | null;
  }>;
  totalIncomeEstimatePaise: string;
  expenses: Array<{
    id: string;
    expense_label: string;
    amount_paise: string;
    expense_frequency: string;
    payment_date: string | null;
    recurring: boolean;
    description: string | null;
  }>;
  totalExpensesPaise: string;
  affordabilityProfile: {
    committed_obligations_paise: string;
    protected_cash_floor_paise: string;
    period_days: number;
  };
  affordabilityPreview: {
    availableSurplusPaise: string;
    savingCeilingPaise: string;
    affordableDailyPaise: string;
  };
  goals: Array<{
    id: string;
    goal_name: string;
    description: string | null;
    target_amount_paise: string;
    start_date: string;
    end_date: string;
    status: string;
    priority_rank: number | null;
  }>;
  categories: Array<{
    id: string;
    goal_id: string;
    parent_category_id: string | null;
    category_name: string;
    priority_tier: string | null;
    allocated_amount_paise: string;
  }>;
  participants: Array<{
    id: string;
    goal_id: string;
    display_name: string;
    relationship_label: string | null;
    notes: string | null;
  }>;
  emergencyPockets: Array<{
    id: string;
    pocket_name: string;
    target_amount_paise: string | null;
    contribution_frequency: string | null;
    description: string | null;
  }>;
  receivables: Array<{
    id: string;
    receivable_code: string;
    payer_name: string;
    payment_purpose: string;
    expected_amount_paise: string | null;
    frequency: string | null;
    next_due_date: string | null;
  }>;
}

export default function ProgressiveOnboardingPage() {
  const router = useRouter();
  const { setLocale } = useLocale();
  const todayIso = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());

  const [step, setStep] = useState(1);
  const [data, setData] = useState<OnboardingData | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  // Step 1: Personal profile
  const [profGroup, setProfGroup] = useState("");
  const [occupation, setOccupation] = useState("");
  const [lang, setLang] = useState<SupportedLocale>("en");
  const [city, setCity] = useState("");
  const [stateName, setStateName] = useState("");
  const [pinCode, setPinCode] = useState("");

  // Step 2: KYC
  const [kycDocType, setKycDocType] = useState<
    "PAN" | "VOTER_ID" | "DRIVING_LICENCE" | "PASSPORT" | "DIGILOCKER_TOKEN" | "AADHAAR_OFFLINE_TOKEN"
  >("PAN");
  const [kycRef, setKycRef] = useState("");

  // Step 3: Income source form (blank user-driven defaults)
  const [hasIncome, setHasIncome] = useState<boolean | null>(null);
  const [srcName, setSrcName] = useState("");
  const [srcFreq, setSrcFreq] = useState<"DAILY" | "WEEKLY" | "MONTHLY" | "QUARTERLY" | "YEARLY" | "IRREGULAR">("DAILY");
  const [srcVariable, setSrcVariable] = useState(true);
  const [srcAmount, setSrcAmount] = useState("");
  const [srcStartDate, setSrcStartDate] = useState(todayIso);
  const [srcNotes, setSrcNotes] = useState("");

  // Step 4: Expense form (blank user-driven)
  const [expName, setExpName] = useState("");
  const [expAmount, setExpAmount] = useState("");
  const [expFreq, setExpFreq] = useState<"DAILY" | "WEEKLY" | "MONTHLY" | "QUARTERLY" | "YEARLY" | "IRREGULAR">("MONTHLY");
  const [expDate, setExpDate] = useState(todayIso);
  const [expRecurring, setExpRecurring] = useState(true);
  const [expDesc, setExpDesc] = useState("");

  // Step 5: Cash Floor (blank until customer enters)
  const [cashFloorRupees, setCashFloorRupees] = useState("");
  const [obligationsRupees, setObligationsRupees] = useState("");
  const [periodDays, setPeriodDays] = useState("30");

  // Step 6: Savings Goal (blank until customer enters)
  const [goalName, setGoalName] = useState("");
  const [goalDesc, setGoalDesc] = useState("");
  const [goalTarget, setGoalTarget] = useState("");
  const [goalStart, setGoalStart] = useState(todayIso);
  const [goalEnd, setGoalEnd] = useState("");
  const [goalPriority, setGoalPriority] = useState("1");

  // Step 7: Dynamic Category & Allocation (per customer's selected goal)
  const [activeGoalId, setActiveGoalId] = useState("");
  const [catName, setCatName] = useState("");
  const [catParentId, setCatParentId] = useState("");
  const [catTier, setCatTier] = useState<"ESSENTIAL" | "IMPORTANT" | "DESIRABLE">("ESSENTIAL");
  const [catDueDate, setCatDueDate] = useState("");
  const [allocDraft, setAllocDraft] = useState<Record<string, string>>({});

  // Step 8: Family / Participant
  const [partName, setPartName] = useState("");
  const [partRel, setPartRel] = useState("");
  const [partNotes, setPartNotes] = useState("");

  // Step 9: Emergency Pocket
  const [pocketName, setPocketName] = useState("");
  const [pocketTarget, setPocketTarget] = useState("");
  const [pocketFreq, setPocketFreq] = useState<"DAILY" | "WEEKLY" | "MONTHLY" | "IRREGULAR">("DAILY");
  const [pocketDesc, setPocketDesc] = useState("");

  // Step 10: Money to Receive
  const [recPayer, setRecPayer] = useState("");
  const [recPurpose, setRecPurpose] = useState("");
  const [recAmount, setRecAmount] = useState("");
  const [recFreq, setRecFreq] = useState<"ONE_TIME" | "DAILY" | "WEEKLY" | "MONTHLY" | "QUARTERLY" | "YEARLY">("MONTHLY");
  const [recDueDate, setRecDueDate] = useState(todayIso);
  const [recPhone, setRecPhone] = useState("");
  const [recIsMinor, setRecIsMinor] = useState(false);
  const [recGuardianName, setRecGuardianName] = useState("");
  const [recGuardianPhone, setRecGuardianPhone] = useState("");
  const [recNotes, setRecNotes] = useState("");

  const loadOnboarding = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/v1/onboarding", { cache: "no-store" });
      if (res.status === 401) {
        router.replace("/auth/login");
        return;
      }
      const json = await res.json();
      if (!json.success) return;
      const d: OnboardingData = json.data;
      setData(d);
      setStep((prev) => (prev === 1 && d.currentStep > 1 && d.currentStep <= 11 ? d.currentStep : prev));
      setProfGroup(d.profile.profession_group_label || "");
      setOccupation(d.profile.occupation_label || "");
      setLang((d.profile.preferred_language as SupportedLocale) || "en");
      setCity(d.profile.city || "");
      setStateName(d.profile.state || "");
      setPinCode(d.profile.pin_code || "");
      setHasIncome(d.hasCurrentIncome);

      if (d.affordabilityProfile) {
        const floorVal = BigInt(d.affordabilityProfile.protected_cash_floor_paise);
        const obligVal = BigInt(d.affordabilityProfile.committed_obligations_paise);
        if (floorVal > 0n) setCashFloorRupees(String(floorVal / 100n));
        if (obligVal > 0n) setObligationsRupees(String(obligVal / 100n));
        setPeriodDays(String(d.affordabilityProfile.period_days || 30));
      }

      if (d.goals[0]) {
        setActiveGoalId((prev) => prev || d.goals[0].id);
        const map: Record<string, string> = {};
        for (const c of d.categories) {
          if (BigInt(c.allocated_amount_paise) > 0n) {
            map[c.id] = String(BigInt(c.allocated_amount_paise) / 100n);
          }
        }
        setAllocDraft(map);
      }
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void loadOnboarding();
  }, [loadOnboarding]);

  async function persistStep(nextStep: number, draftPatch?: Record<string, unknown>, incomeChoice?: boolean | null) {
    await fetch("/api/v1/onboarding", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        onboardingStep: nextStep,
        hasCurrentIncome: incomeChoice !== undefined ? incomeChoice : hasIncome,
        draft: draftPatch,
      }),
    }).catch(() => undefined);
  }

  async function goToStep(nextStep: number) {
    setMsg(null);
    setStep(nextStep);
    await persistStep(nextStep);
  }

  async function handleSaveStep1(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/v1/profile/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          professionGroupLabel: profGroup || undefined,
          occupationLabel: occupation || undefined,
          preferredLanguage: lang,
          city: city || undefined,
          state: stateName || undefined,
          pinCode: pinCode || undefined,
        }),
      }).then((r) => r.json());
      if (!res.success) {
        setMsg({ kind: "err", text: res.error?.message || "Could not update profile." });
        return;
      }
      setLocale(lang);
      await persistStep(2);
      setStep(2);
      await loadOnboarding();
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmitKyc(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/v1/profile/me", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          documentType: kycDocType,
          verificationMethod:
            kycDocType === "DIGILOCKER_TOKEN"
              ? "DIGILOCKER"
              : kycDocType === "AADHAAR_OFFLINE_TOKEN"
                ? "OFFLINE_XML_TOKEN"
                : "DOCUMENT_TOKEN",
          referenceHint: kycRef,
        }),
      }).then((r) => r.json());
      if (!res.success) {
        setMsg({ kind: "err", text: res.error?.message || "KYC verification check rejected." });
        return;
      }
      setKycRef("");
      setMsg({ kind: "ok", text: `Tokenized KYC submitted (${res.data.masked_identifier}).` });
      await persistStep(3);
      await loadOnboarding();
    } finally {
      setBusy(false);
    }
  }

  async function handleAddIncomeSource(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const expectedPaise = srcAmount.trim() ? parseDecimalRupeesToPaise(srcAmount).toString() : "0";
      const srcRes = await fetch("/api/v1/income", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "SOURCE",
          sourceName: srcName,
          incomeFrequency: srcFreq,
          expectedAmountPaise: expectedPaise,
          isVariable: srcVariable,
          startedOn: srcStartDate || undefined,
          notes: srcNotes || undefined,
        }),
      }).then((r) => r.json());

      if (!srcRes.success) {
        setMsg({ kind: "err", text: srcRes.error?.message || "Could not add income source." });
        return;
      }

      if (BigInt(expectedPaise) > 0n) {
        await fetch("/api/v1/income", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            type: "ENTRY",
            incomeSourceId: srcRes.data.id,
            amountPaise: expectedPaise,
            earningDate: srcStartDate || todayIso,
            notes: `Initial earning for ${srcName}`,
          }),
        });
      }

      setHasIncome(true);
      await persistStep(3, undefined, true);
      setSrcName("");
      setSrcAmount("");
      setSrcNotes("");
      setMsg({ kind: "ok", text: `Added income source "${srcRes.data.source_name}".` });
      await loadOnboarding();
    } finally {
      setBusy(false);
    }
  }

  async function handleArchiveSource(sourceId: string) {
    await fetch("/api/v1/income", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "ARCHIVE_SOURCE", sourceId }),
    });
    await loadOnboarding();
  }

  async function handleAddExpense(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const amountPaise = parseDecimalRupeesToPaise(expAmount).toString();
      const res = await fetch("/api/v1/income", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "EXPENSE",
          expenseLabel: expName,
          amountPaise,
          expenseFrequency: expFreq,
          paymentDate: expDate || undefined,
          periodStart: expDate || todayIso,
          periodEnd: expDate || todayIso,
          recurring: expRecurring,
          description: expDesc || undefined,
        }),
      }).then((r) => r.json());
      if (!res.success) {
        setMsg({ kind: "err", text: res.error?.message || "Could not add expense." });
        return;
      }
      setExpName("");
      setExpAmount("");
      setExpDesc("");
      setMsg({ kind: "ok", text: `Added expense "${res.data.expense_label}".` });
      await loadOnboarding();
    } finally {
      setBusy(false);
    }
  }

  async function handleArchiveExpense(expenseId: string) {
    await fetch("/api/v1/income", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "ARCHIVE_EXPENSE", expenseId }),
    });
    await loadOnboarding();
  }

  async function handleSaveCashFloor(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const floorPaise = cashFloorRupees.trim() ? parseDecimalRupeesToPaise(cashFloorRupees).toString() : "0";
      const obligPaise = obligationsRupees.trim() ? parseDecimalRupeesToPaise(obligationsRupees).toString() : "0";
      const res = await fetch("/api/v1/income", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "AFFORDABILITY_PROFILE",
          protectedCashFloorPaise: floorPaise,
          committedObligationsPaise: obligPaise,
          periodDays: Math.max(1, Math.min(365, Number(periodDays) || 30)),
        }),
      }).then((r) => r.json());
      if (!res.success) {
        setMsg({ kind: "err", text: res.error?.message || "Failed to update cash floor." });
        return;
      }
      setMsg({ kind: "ok", text: "Saved protected cash floor to your affordability engine." });
      await loadOnboarding();
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateGoal(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const targetAmountPaise = parseDecimalRupeesToPaise(goalTarget).toString();
      const res = await fetch("/api/v1/goals", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": `ob-goal-${Date.now()}`,
        },
        body: JSON.stringify({
          goalName,
          description: goalDesc || undefined,
          targetAmountPaise,
          startDate: goalStart,
          endDate: goalEnd,
          priorityRank: Math.max(1, Number(goalPriority) || 1),
          allowUnallocatedActivation: true,
        }),
      }).then((r) => r.json());

      if (!res.success) {
        setMsg({ kind: "err", text: res.error?.message || "Could not create savings goal." });
        return;
      }
      setActiveGoalId(res.data.id);
      setGoalName("");
      setGoalDesc("");
      setGoalTarget("");
      setMsg({ kind: "ok", text: `Created goal "${res.data.goal_name}". Now define categories in Step 7.` });
      await loadOnboarding();
    } finally {
      setBusy(false);
    }
  }

  async function handleAddCategory(e: React.FormEvent) {
    e.preventDefault();
    if (!activeGoalId) {
      setMsg({ kind: "err", text: "Create a goal in Step 6 before adding categories." });
      return;
    }
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch(`/api/v1/goals/${activeGoalId}/categories`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          categoryName: catName,
          parentCategoryId: catParentId || null,
          priorityTier: catTier,
          isBillLinked: Boolean(catDueDate),
          billDueDate: catDueDate || undefined,
        }),
      }).then((r) => r.json());
      if (!res.success) {
        setMsg({ kind: "err", text: res.error?.message || "Could not create category." });
        return;
      }
      setCatName("");
      setCatDueDate("");
      setMsg({ kind: "ok", text: `Created category "${res.data.category_name}".` });
      await loadOnboarding();
    } finally {
      setBusy(false);
    }
  }

  async function handleArchiveCategory(goalId: string, categoryId: string) {
    const res = await fetch(`/api/v1/goals/${goalId}/categories`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ categoryId, archive: true }),
    }).then((r) => r.json());
    if (!res.success) {
      setMsg({ kind: "err", text: res.error?.message || "Archive child categories first." });
      return;
    }
    await loadOnboarding();
  }

  async function handleSaveAllocations() {
    if (!activeGoalId || !data) return;
    setBusy(true);
    setMsg(null);
    try {
      const goalCats = data.categories.filter((c) => c.goal_id === activeGoalId);
      const allocations = goalCats.map((c) => ({
        categoryId: c.id,
        amountPaise: allocDraft[c.id]?.trim() ? parseDecimalRupeesToPaise(allocDraft[c.id]).toString() : "0",
      }));
      const res = await fetch(`/api/v1/goals/${activeGoalId}/allocations`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ allocations }),
      }).then((r) => r.json());
      if (!res.success) {
        setMsg({ kind: "err", text: res.error?.message || "Allocation validation failed." });
        return;
      }
      setMsg({ kind: "ok", text: res.data.validation?.message || "Category allocations validated and saved." });
      await loadOnboarding();
    } finally {
      setBusy(false);
    }
  }

  async function handleAddParticipant(e: React.FormEvent) {
    e.preventDefault();
    if (!activeGoalId) {
      setMsg({ kind: "err", text: "Create a goal in Step 6 first, or skip family tracking." });
      return;
    }
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch(`/api/v1/goals/${activeGoalId}/participants`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName: partName,
          relationshipLabel: partRel || undefined,
          notes: partNotes || undefined,
        }),
      }).then((r) => r.json());
      if (!res.success) {
        setMsg({ kind: "err", text: res.error?.message || "Could not add participant." });
        return;
      }
      setPartName("");
      setPartRel("");
      setPartNotes("");
      setMsg({ kind: "ok", text: `Added participant "${res.data.display_name}".` });
      await loadOnboarding();
    } finally {
      setBusy(false);
    }
  }

  async function handleAddEmergencyPocket(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/v1/emergency", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "CREATE_POCKET",
          pocketName,
          targetAmountPaise: pocketTarget.trim() ? parseDecimalRupeesToPaise(pocketTarget).toString() : undefined,
          contributionFrequency: pocketFreq,
          description: pocketDesc || undefined,
        }),
      }).then((r) => r.json());
      if (!res.success) {
        setMsg({ kind: "err", text: res.error?.message || "Could not create emergency pocket." });
        return;
      }
      setPocketName("");
      setPocketTarget("");
      setPocketDesc("");
      setMsg({ kind: "ok", text: `Created emergency pocket "${res.data.pocket_name}".` });
      await loadOnboarding();
    } finally {
      setBusy(false);
    }
  }

  async function handleAddReceivable(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/v1/receivables", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "CREATE_RECEIVABLE",
          payerName: recPayer,
          payerPhone: recIsMinor ? undefined : recPhone || undefined,
          paymentPurpose: recPurpose,
          isMinorOrStudent: recIsMinor,
          guardianName: recIsMinor ? recGuardianName || undefined : undefined,
          guardianPhone: recIsMinor ? recGuardianPhone || undefined : undefined,
          expectedAmountPaise: parseDecimalRupeesToPaise(recAmount).toString(),
          frequency: recFreq,
          startDate: recDueDate,
          notes: recNotes || undefined,
        }),
      }).then((r) => r.json());
      if (!res.success) {
        setMsg({ kind: "err", text: res.error?.message || "Could not add receivable." });
        return;
      }
      setRecPayer("");
      setRecPurpose("");
      setRecAmount("");
      setRecPhone("");
      setRecGuardianName("");
      setRecGuardianPhone("");
      setRecNotes("");
      setMsg({ kind: "ok", text: `Added payer ${res.data.receivableCode}.` });
      await loadOnboarding();
    } finally {
      setBusy(false);
    }
  }

  async function handleActivateWorkspace() {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/v1/onboarding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "ACTIVATE", hasCurrentIncome: hasIncome ?? undefined }),
      }).then((r) => r.json());
      if (res.success) {
        router.push("/app/dashboard");
      }
    } finally {
      setBusy(false);
    }
  }

  const goalCats = data ? data.categories.filter((c) => c.goal_id === activeGoalId) : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#485735]">
            GUIDED CUSTOMER SETUP · STEP {step} OF 11
          </p>
          <h1 className="mt-1 text-2xl font-normal tracking-[-0.02em] text-[#181b16] sm:text-3xl">
            Build Your Personalized SURE SAVINGS Workspace
          </h1>
          <p className="mt-1 text-xs text-[#585c58]">
            Every number starts strictly from your own input — zero pre-filled sample balances or fictional family accounts.
          </p>
        </div>

        <button
          type="button"
          onClick={async () => {
            await persistStep(step);
            router.push("/app/dashboard");
          }}
          className="inline-flex min-h-[40px] items-center gap-2 rounded-full border border-black/15 bg-white px-4 text-xs font-medium text-[#1e1e1c] hover:bg-[#ededd2]"
        >
          <Save className="h-3.5 w-3.5 text-[#485735]" />
          <span>Save &amp; Continue Later</span>
        </button>
      </div>

      {/* Stepper Progress Pills */}
      <div className="overflow-x-auto pb-1">
        <div className="flex min-w-max gap-1.5 rounded-2xl border border-black/[0.07] bg-white/90 p-2">
          {STEP_META.map((s) => {
            const Icon = s.icon;
            const active = step === s.num;
            const done = step > s.num;
            return (
              <button
                key={s.num}
                type="button"
                onClick={() => void goToStep(s.num)}
                className={`flex items-center gap-1.5 rounded-xl px-3 py-2 text-[11px] font-medium transition ${
                  active
                    ? "bg-[#292f21] text-white shadow-sm"
                    : done
                      ? "bg-[#eef5e6] text-[#292f21]"
                      : "text-[#585c58] hover:bg-[#f7f7f5]"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>
                  {s.num}. {s.title}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {msg && (
        <div
          role={msg.kind === "err" ? "alert" : "status"}
          className={`rounded-2xl border px-4 py-3 text-xs ${
            msg.kind === "err" ? "border-red-200 bg-red-50 text-red-800" : "border-[#485735]/30 bg-[#f4fdf6] text-[#292f21]"
          }`}
        >
          {msg.text}
        </div>
      )}

      <section className="rounded-[28px] border border-black/[0.08] bg-white p-6 shadow-sm space-y-5">
        {loading && !data ? (
          <p className="text-sm text-[#585c58]">Restoring your onboarding progress…</p>
        ) : (
          <>
            {/* STEP 1 */}
            {step === 1 && data && (
              <form onSubmit={handleSaveStep1} className="space-y-4">
                <div>
                  <h2 className="text-lg font-medium text-[#1e1e1c]">Step 1 — Personal Profile &amp; Classification</h2>
                  <p className="text-xs text-[#585c58]">
                    Welcome, <strong>{data.profile.full_legal_name}</strong> ({data.profile.customer_code}). Profession categories classify your profile only — they never dictate your savings buckets.
                  </p>
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 text-xs">
                  <div>
                    <label htmlFor="ob-prof" className="block font-medium">
                      Profession Category
                    </label>
                    <select
                      id="ob-prof"
                      value={profGroup}
                      onChange={(e) => setProfGroup(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-black/15 bg-[#fcfdfd] px-3 py-2"
                    >
                      <option value="">Select profession category…</option>
                      {PROFESSION_CATEGORIES.map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="ob-occ" className="block font-medium">
                      Custom Occupation / Work Role (Optional)
                    </label>
                    <input
                      id="ob-occ"
                      value={occupation}
                      onChange={(e) => setOccupation(e.target.value)}
                      placeholder="e.g. Delivery rider, clinic doctor, shop owner"
                      className="mt-1 w-full rounded-xl border border-black/15 bg-[#fcfdfd] px-3 py-2"
                    />
                  </div>
                  <div>
                    <label htmlFor="ob-lang" className="block font-medium">
                      Preferred Language
                    </label>
                    <select
                      id="ob-lang"
                      value={lang}
                      onChange={(e) => setLang(e.target.value as SupportedLocale)}
                      className="mt-1 w-full rounded-xl border border-black/15 bg-[#fcfdfd] px-3 py-2"
                    >
                      <option value="en">English</option>
                      <option value="bn">বাংলা (Bengali)</option>
                      <option value="hi">हिन्दी (Hindi)</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="ob-city" className="block font-medium">
                      City / Town &amp; PIN
                    </label>
                    <div className="mt-1 flex gap-2">
                      <input
                        id="ob-city"
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        placeholder="City"
                        className="flex-1 rounded-xl border border-black/15 bg-[#fcfdfd] px-3 py-2"
                      />
                      <input
                        aria-label="PIN code"
                        pattern="[0-9]{6}"
                        value={pinCode}
                        onChange={(e) => setPinCode(e.target.value)}
                        placeholder="PIN"
                        className="w-28 rounded-xl border border-black/15 bg-[#fcfdfd] px-3 py-2"
                      />
                    </div>
                  </div>
                </div>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={busy}
                    className="inline-flex items-center gap-2 rounded-full bg-[#1e1e1c] px-5 py-2.5 text-xs font-semibold text-white"
                  >
                    <span>Save &amp; Next: Identity</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </form>
            )}

            {/* STEP 2 */}
            {step === 2 && data && (
              <div className="space-y-4">
                <div>
                  <h2 className="text-lg font-medium text-[#1e1e1c]">Step 2 — Identity Verification (Optional for Planning)</h2>
                  <p className="text-xs text-[#585c58]">
                    Approved tokenized KYC workflow only. Raw Aadhaar photocopies and raw 12-digit Aadhaar numbers are rejected. Basic savings planning works without blocking you if you skip or verify later.
                  </p>
                </div>

                {data.kyc.length > 0 && (
                  <div className="rounded-2xl border border-[#485735]/20 bg-[#f4fdf6] p-3.5 text-xs">
                    <strong>Latest KYC Status:</strong> {data.kyc[0].document_type} ({data.kyc[0].masked_identifier}) —{" "}
                    <span className="font-semibold">{data.kyc[0].status}</span>
                  </div>
                )}

                <form onSubmit={handleSubmitKyc} className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
                  <div>
                    <label htmlFor="ob-kyc-doc" className="block font-medium">
                      Document Type
                    </label>
                    <select
                      id="ob-kyc-doc"
                      value={kycDocType}
                      onChange={(e) => setKycDocType(e.target.value as typeof kycDocType)}
                      className="mt-1 w-full rounded-xl border border-black/15 px-3 py-2"
                    >
                      <option value="PAN">PAN Card Token</option>
                      <option value="VOTER_ID">Voter ID</option>
                      <option value="DRIVING_LICENCE">Driving Licence</option>
                      <option value="PASSPORT">Passport</option>
                      <option value="DIGILOCKER_TOKEN">DigiLocker Token</option>
                      <option value="AADHAAR_OFFLINE_TOKEN">Aadhaar Offline XML Token</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="ob-kyc-ref" className="block font-medium">
                      Masked Reference / Token
                    </label>
                    <input
                      id="ob-kyc-ref"
                      required
                      value={kycRef}
                      onChange={(e) => setKycRef(e.target.value)}
                      placeholder="e.g. PAN-XXXX1234K"
                      className="mt-1 w-full rounded-xl border border-black/15 px-3 py-2"
                    />
                  </div>
                  <div className="flex items-end">
                    <button
                      type="submit"
                      disabled={busy}
                      className="w-full rounded-xl bg-[#485735] py-2 font-semibold text-white"
                    >
                      Submit Tokenized KYC
                    </button>
                  </div>
                </form>

                <div className="flex justify-between border-t border-black/10 pt-4">
                  <button type="button" onClick={() => void goToStep(1)} className="inline-flex items-center gap-1 text-xs text-[#585c58]">
                    <ArrowLeft className="h-3.5 w-3.5" /> Back
                  </button>
                  <button type="button" onClick={() => void goToStep(3)} className="inline-flex items-center gap-2 rounded-full bg-[#1e1e1c] px-5 py-2 text-xs font-semibold text-white">
                    <span>Continue to Income</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}

            {/* STEP 3 */}
            {step === 3 && data && (
              <div className="space-y-4">
                <div>
                  <h2 className="text-lg font-medium text-[#1e1e1c]">Step 3 — Income Configuration</h2>
                  <p className="text-xs text-[#585c58]">
                    Examples for inspiration only (not created automatically): daily delivery shifts, weekly payouts, monthly salary, clinic fees, or business receipts.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-black/10 bg-[#f7f7f5] p-3.5 text-xs">
                  <span className="font-medium text-[#1e1e1c]">Do you currently earn income?</span>
                  <button
                    type="button"
                    onClick={() => {
                      setHasIncome(true);
                      void persistStep(3, undefined, true);
                    }}
                    className={`rounded-full px-4 py-1.5 font-medium ${hasIncome === true ? "bg-[#292f21] text-white" : "bg-white border border-black/15"}`}
                  >
                    Yes, I have income sources
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setHasIncome(false);
                      void persistStep(3, undefined, false);
                    }}
                    className={`rounded-full px-4 py-1.5 font-medium ${hasIncome === false ? "bg-[#292f21] text-white" : "bg-white border border-black/15"}`}
                  >
                    No current income yet (₹0)
                  </button>
                </div>

                {hasIncome !== false && (
                  <form onSubmit={handleAddIncomeSource} className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
                    <div>
                      <label htmlFor="ob-src-name" className="block font-medium">
                        Source Name *
                      </label>
                      <input
                        id="ob-src-name"
                        required
                        value={srcName}
                        onChange={(e) => setSrcName(e.target.value)}
                        placeholder="e.g. Delivery shifts or Salary"
                        className="mt-1 w-full rounded-xl border border-black/15 px-3 py-2"
                      />
                    </div>
                    <div>
                      <label htmlFor="ob-src-freq" className="block font-medium">
                        Payment Frequency
                      </label>
                      <select
                        id="ob-src-freq"
                        value={srcFreq}
                        onChange={(e) => setSrcFreq(e.target.value as typeof srcFreq)}
                        className="mt-1 w-full rounded-xl border border-black/15 px-3 py-2"
                      >
                        <option value="DAILY">Daily</option>
                        <option value="WEEKLY">Weekly</option>
                        <option value="MONTHLY">Monthly</option>
                        <option value="QUARTERLY">Quarterly</option>
                        <option value="YEARLY">Yearly</option>
                        <option value="IRREGULAR">Irregular / Variable</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="ob-src-amt" className="block font-medium">
                        Expected Period Income (₹)
                      </label>
                      <input
                        id="ob-src-amt"
                        type="number"
                        min="0"
                        value={srcAmount}
                        onChange={(e) => setSrcAmount(e.target.value)}
                        placeholder="Enter amount (₹)"
                        className="mt-1 w-full rounded-xl border border-black/15 px-3 py-2 font-mono"
                      />
                    </div>
                    <div>
                      <label htmlFor="ob-src-start" className="block font-medium">
                        Started On
                      </label>
                      <input
                        id="ob-src-start"
                        type="date"
                        value={srcStartDate}
                        onChange={(e) => setSrcStartDate(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-black/15 px-3 py-2"
                      />
                    </div>
                    <div>
                      <label htmlFor="ob-src-notes" className="block font-medium">
                        Incentives / Notes
                      </label>
                      <input
                        id="ob-src-notes"
                        value={srcNotes}
                        onChange={(e) => setSrcNotes(e.target.value)}
                        placeholder="Optional weekend bonus notes"
                        className="mt-1 w-full rounded-xl border border-black/15 px-3 py-2"
                      />
                    </div>
                    <div className="flex items-end justify-between gap-2">
                      <label className="flex items-center gap-1.5">
                        <input type="checkbox" checked={srcVariable} onChange={(e) => setSrcVariable(e.target.checked)} />
                        <span>Variable</span>
                      </label>
                      <button type="submit" disabled={busy} className="inline-flex items-center gap-1 rounded-full bg-[#485735] px-4 py-2 font-semibold text-white">
                        <Plus className="h-3.5 w-3.5" /> Add Income Source
                      </button>
                    </div>
                  </form>
                )}

                {data.incomeSources.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-black/15 p-4 text-center text-xs text-[#585c58]">
                    You haven&apos;t added any income sources yet.
                  </p>
                ) : (
                  <div className="space-y-2 text-xs">
                    {data.incomeSources.map((s) => (
                      <div key={s.id} className="flex items-center justify-between rounded-xl border border-black/10 bg-[#f7f7f5] px-4 py-2.5">
                        <div>
                          <strong className="text-[#1e1e1c]">{s.source_name}</strong> · {s.income_frequency} ({s.is_variable ? "Variable" : "Fixed"})
                          {s.expected_amount_paise && ` · ${formatInrPaise(s.expected_amount_paise)}`}
                        </div>
                        <button type="button" onClick={() => void handleArchiveSource(s.id)} className="text-[#8b2828] hover:underline">
                          Archive
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex justify-between border-t border-black/10 pt-4">
                  <button type="button" onClick={() => void goToStep(2)} className="inline-flex items-center gap-1 text-xs text-[#585c58]">
                    <ArrowLeft className="h-3.5 w-3.5" /> Back
                  </button>
                  <button type="button" onClick={() => void goToStep(4)} className="inline-flex items-center gap-2 rounded-full bg-[#1e1e1c] px-5 py-2 text-xs font-semibold text-white">
                    <span>Next: Expenses</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}

            {/* STEP 4 */}
            {step === 4 && data && (
              <div className="space-y-4">
                <div>
                  <h2 className="text-lg font-medium text-[#1e1e1c]">Step 4 — User-Defined Expenses</h2>
                  <p className="text-xs text-[#585c58]">Add unlimited custom expense labels with amount, frequency, date, recurring status, and notes.</p>
                </div>

                <form onSubmit={handleAddExpense} className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
                  <div>
                    <label htmlFor="ob-exp-name" className="block font-medium">
                      Expense Label *
                    </label>
                    <input
                      id="ob-exp-name"
                      required
                      value={expName}
                      onChange={(e) => setExpName(e.target.value)}
                      placeholder="Enter your expense name"
                      className="mt-1 w-full rounded-xl border border-black/15 px-3 py-2"
                    />
                  </div>
                  <div>
                    <label htmlFor="ob-exp-amt" className="block font-medium">
                      Amount (₹) *
                    </label>
                    <input
                      id="ob-exp-amt"
                      type="number"
                      min="0"
                      required
                      value={expAmount}
                      onChange={(e) => setExpAmount(e.target.value)}
                      placeholder="0"
                      className="mt-1 w-full rounded-xl border border-black/15 px-3 py-2 font-mono"
                    />
                  </div>
                  <div>
                    <label htmlFor="ob-exp-freq" className="block font-medium">
                      Frequency
                    </label>
                    <select
                      id="ob-exp-freq"
                      value={expFreq}
                      onChange={(e) => setExpFreq(e.target.value as typeof expFreq)}
                      className="mt-1 w-full rounded-xl border border-black/15 px-3 py-2"
                    >
                      <option value="DAILY">Daily</option>
                      <option value="WEEKLY">Weekly</option>
                      <option value="MONTHLY">Monthly</option>
                      <option value="QUARTERLY">Quarterly</option>
                      <option value="YEARLY">Yearly</option>
                      <option value="IRREGULAR">One-time / Irregular</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="ob-exp-dt" className="block font-medium">
                      Payment Date
                    </label>
                    <input
                      id="ob-exp-dt"
                      type="date"
                      value={expDate}
                      onChange={(e) => setExpDate(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-black/15 px-3 py-2"
                    />
                  </div>
                  <div>
                    <label htmlFor="ob-exp-desc" className="block font-medium">
                      Description (Optional)
                    </label>
                    <input
                      id="ob-exp-desc"
                      value={expDesc}
                      onChange={(e) => setExpDesc(e.target.value)}
                      placeholder="Notes"
                      className="mt-1 w-full rounded-xl border border-black/15 px-3 py-2"
                    />
                  </div>
                  <div className="flex items-end justify-between gap-2">
                    <label className="flex items-center gap-1.5">
                      <input type="checkbox" checked={expRecurring} onChange={(e) => setExpRecurring(e.target.checked)} />
                      <span>Recurring</span>
                    </label>
                    <button type="submit" disabled={busy} className="inline-flex items-center gap-1 rounded-full bg-[#485735] px-4 py-2 font-semibold text-white">
                      <Plus className="h-3.5 w-3.5" /> Add Expense
                    </button>
                  </div>
                </form>

                {data.expenses.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-black/15 p-4 text-center text-xs text-[#585c58]">
                    No expenses added yet. Add essential living or loan costs so your 70% surplus ceiling stays safe.
                  </p>
                ) : (
                  <div className="space-y-2 text-xs">
                    {data.expenses.map((ex) => (
                      <div key={ex.id} className="flex items-center justify-between rounded-xl border border-black/10 bg-[#f7f7f5] px-4 py-2.5">
                        <div>
                          <strong className="text-[#1e1e1c]">{ex.expense_label}</strong> · {formatInrPaise(ex.amount_paise)} ({ex.expense_frequency})
                        </div>
                        <button type="button" onClick={() => void handleArchiveExpense(ex.id)} className="text-[#8b2828] hover:underline">
                          Archive
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex justify-between border-t border-black/10 pt-4">
                  <button type="button" onClick={() => void goToStep(3)} className="inline-flex items-center gap-1 text-xs text-[#585c58]">
                    <ArrowLeft className="h-3.5 w-3.5" /> Back
                  </button>
                  <button type="button" onClick={() => void goToStep(5)} className="inline-flex items-center gap-2 rounded-full bg-[#1e1e1c] px-5 py-2 text-xs font-semibold text-white">
                    <span>Next: Protected Cash Floor</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}

            {/* STEP 5 */}
            {step === 5 && data && (
              <div className="space-y-4">
                <div>
                  <h2 className="text-lg font-medium text-[#1e1e1c]">Step 5 — Protected Cash Floor</h2>
                  <p className="text-xs text-[#585c58]">
                    Enter how much pocket cash must remain untouched before calculating your 70% affordable daily savings ceiling. Never assumed by default.
                  </p>
                </div>
                <form onSubmit={handleSaveCashFloor} className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
                  <div>
                    <label htmlFor="ob-floor" className="block font-medium">
                      Protected Cash Floor (₹) *
                    </label>
                    <input
                      id="ob-floor"
                      type="number"
                      min="0"
                      required
                      value={cashFloorRupees}
                      onChange={(e) => setCashFloorRupees(e.target.value)}
                      placeholder="Enter amount (₹)"
                      className="mt-1 w-full rounded-xl border border-black/15 px-3 py-2 font-mono"
                    />
                  </div>
                  <div>
                    <label htmlFor="ob-oblig" className="block font-medium">
                      Fixed Committed Obligations (₹)
                    </label>
                    <input
                      id="ob-oblig"
                      type="number"
                      min="0"
                      value={obligationsRupees}
                      onChange={(e) => setObligationsRupees(e.target.value)}
                      placeholder="0"
                      className="mt-1 w-full rounded-xl border border-black/15 px-3 py-2 font-mono"
                    />
                  </div>
                  <div>
                    <label htmlFor="ob-days" className="block font-medium">
                      Planning Period (Days)
                    </label>
                    <div className="mt-1 flex gap-2">
                      <input
                        id="ob-days"
                        type="number"
                        min="1"
                        max="365"
                        value={periodDays}
                        onChange={(e) => setPeriodDays(e.target.value)}
                        className="w-24 rounded-xl border border-black/15 px-3 py-2 font-mono"
                      />
                      <button type="submit" disabled={busy} className="flex-1 rounded-xl bg-[#485735] font-semibold text-white">
                        Save Floor
                      </button>
                    </div>
                  </div>
                </form>

                <div className="rounded-2xl border border-[#485735]/20 bg-[#f4fdf6] p-4 text-xs">
                  <p className="font-semibold text-[#1e1e1c]">Live Impact from Your Inputs:</p>
                  <p className="mt-1 text-[#585c58]">
                    Income {formatInrPaise(data.totalIncomeEstimatePaise)} − Expenses {formatInrPaise(data.totalExpensesPaise)} − Cash Floor{" "}
                    {formatInrPaise(data.affordabilityProfile.protected_cash_floor_paise)} → Safe 70% Ceiling:{" "}
                    <strong className="font-mono text-[#292f21]">{formatInrPaise(data.affordabilityPreview.savingCeilingPaise)}</strong> (
                    <strong className="font-mono text-[#292f21]">{formatInrPaise(data.affordabilityPreview.affordableDailyPaise)}/day</strong>)
                  </p>
                </div>

                <div className="flex justify-between border-t border-black/10 pt-4">
                  <button type="button" onClick={() => void goToStep(4)} className="inline-flex items-center gap-1 text-xs text-[#585c58]">
                    <ArrowLeft className="h-3.5 w-3.5" /> Back
                  </button>
                  <button type="button" onClick={() => void goToStep(6)} className="inline-flex items-center gap-2 rounded-full bg-[#1e1e1c] px-5 py-2 text-xs font-semibold text-white">
                    <span>Next: Create Savings Goal</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}

            {/* STEP 6 */}
            {step === 6 && data && (
              <div className="space-y-4">
                <div>
                  <h2 className="text-lg font-medium text-[#1e1e1c]">Step 6 — Create Your Own Savings Goal</h2>
                  <p className="text-xs text-[#585c58]">Define your personal target amount, timeline, and priority. Multiple independent goals are supported.</p>
                </div>

                <form onSubmit={handleCreateGoal} className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
                  <div>
                    <label htmlFor="ob-gname" className="block font-medium">
                      Goal Name *
                    </label>
                    <input
                      id="ob-gname"
                      required
                      value={goalName}
                      onChange={(e) => setGoalName(e.target.value)}
                      placeholder="Your goal name (e.g. Clinic Rent or Emergency Cushion)"
                      className="mt-1 w-full rounded-xl border border-black/15 px-3 py-2"
                    />
                  </div>
                  <div>
                    <label htmlFor="ob-gtgt" className="block font-medium">
                      Target Amount (₹) *
                    </label>
                    <input
                      id="ob-gtgt"
                      type="number"
                      min="1"
                      required
                      value={goalTarget}
                      onChange={(e) => setGoalTarget(e.target.value)}
                      placeholder="Enter target (₹)"
                      className="mt-1 w-full rounded-xl border border-black/15 px-3 py-2 font-mono"
                    />
                  </div>
                  <div>
                    <label htmlFor="ob-gpri" className="block font-medium">
                      Priority Rank
                    </label>
                    <input
                      id="ob-gpri"
                      type="number"
                      min="1"
                      value={goalPriority}
                      onChange={(e) => setGoalPriority(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-black/15 px-3 py-2 font-mono"
                    />
                  </div>
                  <div>
                    <label htmlFor="ob-gstart" className="block font-medium">
                      Start Date *
                    </label>
                    <input
                      id="ob-gstart"
                      type="date"
                      required
                      value={goalStart}
                      onChange={(e) => setGoalStart(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-black/15 px-3 py-2"
                    />
                  </div>
                  <div>
                    <label htmlFor="ob-gend" className="block font-medium">
                      Target Completion Date *
                    </label>
                    <input
                      id="ob-gend"
                      type="date"
                      required
                      value={goalEnd}
                      onChange={(e) => setGoalEnd(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-black/15 px-3 py-2"
                    />
                  </div>
                  <div>
                    <label htmlFor="ob-gdesc" className="block font-medium">
                      Notes (Optional)
                    </label>
                    <input
                      id="ob-gdesc"
                      value={goalDesc}
                      onChange={(e) => setGoalDesc(e.target.value)}
                      placeholder="Optional note"
                      className="mt-1 w-full rounded-xl border border-black/15 px-3 py-2"
                    />
                  </div>
                  <div className="sm:col-span-3 flex justify-end">
                    <button type="submit" disabled={busy} className="inline-flex items-center gap-2 rounded-full bg-[#485735] px-5 py-2 font-semibold text-white">
                      <Plus className="h-3.5 w-3.5" /> CREATE YOUR FIRST GOAL
                    </button>
                  </div>
                </form>

                {data.goals.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-black/15 p-4 text-center text-xs text-[#585c58]">
                    You haven&apos;t created a savings goal yet.
                  </p>
                ) : (
                  <div className="space-y-2 text-xs">
                    {data.goals.map((g) => (
                      <div key={g.id} className="flex items-center justify-between rounded-xl border border-black/10 bg-[#f7f7f5] px-4 py-2.5">
                        <div>
                          <strong>{g.goal_name}</strong> · Target {formatInrPaise(g.target_amount_paise)} ({g.start_date} → {g.end_date})
                        </div>
                        <span className="font-mono text-[#485735]">{g.status}</span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex justify-between border-t border-black/10 pt-4">
                  <button type="button" onClick={() => void goToStep(5)} className="inline-flex items-center gap-1 text-xs text-[#585c58]">
                    <ArrowLeft className="h-3.5 w-3.5" /> Back
                  </button>
                  <button type="button" onClick={() => void goToStep(7)} className="inline-flex items-center gap-2 rounded-full bg-[#1e1e1c] px-5 py-2 text-xs font-semibold text-white">
                    <span>Next: Categories &amp; Subcategories</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}

            {/* STEP 7 */}
            {step === 7 && data && (
              <div className="space-y-4">
                <div>
                  <h2 className="text-lg font-medium text-[#1e1e1c]">Step 7 — Dynamic Category &amp; Subcategory Tree</h2>
                  <p className="text-xs text-[#585c58]">
                    Build unlimited nested categories and assign allocations. Parent-child allocations never double-count and cannot exceed your goal target.
                  </p>
                </div>

                {data.goals.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-black/15 p-4 text-xs text-[#585c58]">
                    Create a goal in Step 6 first to attach categories.
                  </p>
                ) : (
                  <>
                    <div className="flex items-center gap-3 text-xs">
                      <label htmlFor="ob-cat-goal" className="font-medium">
                        Goal:
                      </label>
                      <select
                        id="ob-cat-goal"
                        value={activeGoalId}
                        onChange={(e) => setActiveGoalId(e.target.value)}
                        className="rounded-xl border border-black/15 px-3 py-1.5"
                      >
                        {data.goals.map((g) => (
                          <option key={g.id} value={g.id}>
                            {g.goal_name} ({formatInrPaise(g.target_amount_paise)})
                          </option>
                        ))}
                      </select>
                    </div>

                    <form onSubmit={handleAddCategory} className="grid grid-cols-1 gap-3 sm:grid-cols-4 text-xs">
                      <input
                        aria-label="Category name"
                        required
                        value={catName}
                        onChange={(e) => setCatName(e.target.value)}
                        placeholder="Category or subcategory name"
                        className="rounded-xl border border-black/15 px-3 py-2"
                      />
                      <select
                        aria-label="Parent category"
                        value={catParentId}
                        onChange={(e) => setCatParentId(e.target.value)}
                        className="rounded-xl border border-black/15 px-3 py-2"
                      >
                        <option value="">Top-Level Category (Root)</option>
                        {goalCats.map((c) => (
                          <option key={c.id} value={c.id}>
                            Subcategory under: {c.category_name}
                          </option>
                        ))}
                      </select>
                      <select
                        aria-label="Priority tier"
                        value={catTier}
                        onChange={(e) => setCatTier(e.target.value as typeof catTier)}
                        className="rounded-xl border border-black/15 px-3 py-2"
                      >
                        <option value="ESSENTIAL">Priority: Essential</option>
                        <option value="IMPORTANT">Priority: Important</option>
                        <option value="DESIRABLE">Priority: Desirable</option>
                      </select>
                      <div className="flex gap-2">
                        <input
                          type="date"
                          aria-label="Optional due date"
                          value={catDueDate}
                          onChange={(e) => setCatDueDate(e.target.value)}
                          className="w-32 rounded-xl border border-black/15 px-2 py-2"
                        />
                        <button type="submit" disabled={busy} className="flex-1 rounded-xl bg-[#485735] px-3 py-2 font-semibold text-white">
                          ADD CATEGORY
                        </button>
                      </div>
                    </form>

                    {goalCats.length > 0 && (
                      <div className="space-y-2 text-xs">
                        {goalCats.map((c) => {
                          const parent = goalCats.find((p) => p.id === c.parent_category_id);
                          return (
                            <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-black/10 bg-[#f7f7f5] px-4 py-2.5">
                              <div>
                                <span className="font-semibold text-[#1e1e1c]">
                                  {parent ? `${parent.category_name} → ` : ""}
                                  {c.category_name}
                                </span>{" "}
                                <span className="text-[#585c58]">({c.priority_tier ?? "ESSENTIAL"})</span>
                              </div>
                              <div className="flex items-center gap-2">
                                <input
                                  aria-label={`Allocation for ${c.category_name}`}
                                  type="number"
                                  min="0"
                                  placeholder="₹ Allocation"
                                  value={allocDraft[c.id] ?? ""}
                                  onChange={(e) => setAllocDraft((prev) => ({ ...prev, [c.id]: e.target.value }))}
                                  className="w-28 rounded-lg border border-black/15 bg-white px-2.5 py-1 font-mono"
                                />
                                <button type="button" onClick={() => void handleArchiveCategory(c.goal_id, c.id)} className="text-[#8b2828]" title="Archive category">
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                        <button
                          type="button"
                          onClick={() => void handleSaveAllocations()}
                          className="rounded-full bg-[#292f21] px-5 py-2 font-semibold text-white"
                        >
                          Validate &amp; Save Allocations
                        </button>
                      </div>
                    )}
                  </>
                )}

                <div className="flex justify-between border-t border-black/10 pt-4">
                  <button type="button" onClick={() => void goToStep(6)} className="inline-flex items-center gap-1 text-xs text-[#585c58]">
                    <ArrowLeft className="h-3.5 w-3.5" /> Back
                  </button>
                  <button type="button" onClick={() => void goToStep(8)} className="inline-flex items-center gap-2 rounded-full bg-[#1e1e1c] px-5 py-2 text-xs font-semibold text-white">
                    <span>Next: Participants (Optional)</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}

            {/* STEP 8 */}
            {step === 8 && data && (
              <div className="space-y-4">
                <div>
                  <h2 className="text-lg font-medium text-[#1e1e1c]">Step 8 — Family &amp; Participants (Optional)</h2>
                  <p className="text-xs text-[#585c58]">Add only if you want family member or shared-goal attribution. Skip anytime if saving for yourself.</p>
                </div>

                {data.goals.length > 0 && (
                  <form onSubmit={handleAddParticipant} className="grid grid-cols-1 gap-3 sm:grid-cols-4 text-xs">
                    <input
                      aria-label="Participant display name"
                      required
                      value={partName}
                      onChange={(e) => setPartName(e.target.value)}
                      placeholder="Member name"
                      className="rounded-xl border border-black/15 px-3 py-2"
                    />
                    <input
                      aria-label="Relationship"
                      value={partRel}
                      onChange={(e) => setPartRel(e.target.value)}
                      placeholder="Relationship (optional)"
                      className="rounded-xl border border-black/15 px-3 py-2"
                    />
                    <input
                      aria-label="Notes"
                      value={partNotes}
                      onChange={(e) => setPartNotes(e.target.value)}
                      placeholder="Responsibility notes"
                      className="rounded-xl border border-black/15 px-3 py-2"
                    />
                    <button type="submit" disabled={busy} className="rounded-xl bg-[#485735] px-4 py-2 font-semibold text-white">
                      Add Participant
                    </button>
                  </form>
                )}

                {data.participants.length > 0 && (
                  <div className="space-y-2 text-xs">
                    {data.participants.map((p) => (
                      <div key={p.id} className="flex justify-between rounded-xl bg-[#f7f7f5] px-4 py-2.5">
                        <span>
                          <strong>{p.display_name}</strong> {p.relationship_label ? `(${p.relationship_label})` : ""}
                        </span>
                        <span className="text-[#585c58]">{p.notes || "Linked to goal"}</span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex justify-between border-t border-black/10 pt-4">
                  <button type="button" onClick={() => void goToStep(7)} className="inline-flex items-center gap-1 text-xs text-[#585c58]">
                    <ArrowLeft className="h-3.5 w-3.5" /> Back
                  </button>
                  <button type="button" onClick={() => void goToStep(9)} className="inline-flex items-center gap-2 rounded-full bg-[#1e1e1c] px-5 py-2 text-xs font-semibold text-white">
                    <span>{data.participants.length === 0 ? "Skip & Next: Emergency Fund" : "Next: Emergency Fund"}</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}

            {/* STEP 9 */}
            {step === 9 && data && (
              <div className="space-y-4">
                <div>
                  <h2 className="text-lg font-medium text-[#1e1e1c]">Step 9 — Separate Emergency Fund Pockets</h2>
                  <p className="text-xs text-[#585c58]">
                    Your emergency fund starts honestly at ₹0.00 until you deposit or track contributions. Untouched by goal locks.
                  </p>
                </div>

                <form onSubmit={handleAddEmergencyPocket} className="grid grid-cols-1 gap-3 sm:grid-cols-4 text-xs">
                  <input
                    aria-label="Pocket name"
                    required
                    value={pocketName}
                    onChange={(e) => setPocketName(e.target.value)}
                    placeholder="Create your own pocket name"
                    className="rounded-xl border border-black/15 px-3 py-2"
                  />
                  <input
                    aria-label="Optional target rupees"
                    type="number"
                    min="0"
                    value={pocketTarget}
                    onChange={(e) => setPocketTarget(e.target.value)}
                    placeholder="Optional target (₹)"
                    className="rounded-xl border border-black/15 px-3 py-2 font-mono"
                  />
                  <select
                    aria-label="Contribution frequency"
                    value={pocketFreq}
                    onChange={(e) => setPocketFreq(e.target.value as typeof pocketFreq)}
                    className="rounded-xl border border-black/15 px-3 py-2"
                  >
                    <option value="DAILY">Daily preference</option>
                    <option value="WEEKLY">Weekly preference</option>
                    <option value="MONTHLY">Monthly preference</option>
                    <option value="IRREGULAR">Irregular</option>
                  </select>
                  <button type="submit" disabled={busy} className="rounded-xl bg-[#485735] px-4 py-2 font-semibold text-white">
                    Create Pocket
                  </button>
                </form>

                {data.emergencyPockets.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-black/15 p-4 text-center text-xs text-[#585c58]">
                    Create your own emergency savings pocket (Current balance: ₹0.00).
                  </p>
                ) : (
                  <div className="space-y-2 text-xs">
                    {data.emergencyPockets.map((ep) => (
                      <div key={ep.id} className="rounded-xl bg-[#f4fdf6] px-4 py-2.5 font-medium text-[#292f21]">
                        {ep.pocket_name} ({ep.contribution_frequency || "DAILY"})
                        {ep.target_amount_paise ? ` · Target ${formatInrPaise(ep.target_amount_paise)}` : ""}
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex justify-between border-t border-black/10 pt-4">
                  <button type="button" onClick={() => void goToStep(8)} className="inline-flex items-center gap-1 text-xs text-[#585c58]">
                    <ArrowLeft className="h-3.5 w-3.5" /> Back
                  </button>
                  <button type="button" onClick={() => void goToStep(10)} className="inline-flex items-center gap-2 rounded-full bg-[#1e1e1c] px-5 py-2 text-xs font-semibold text-white">
                    <span>Next: Money to Receive</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}

            {/* STEP 10 */}
            {step === 10 && data && (
              <div className="space-y-4">
                <div>
                  <h2 className="text-lg font-medium text-[#1e1e1c]">Step 10 — Money to Receive (Optional)</h2>
                  <p className="text-xs text-[#585c58]">Add payers who owe you money (tuition students, tenants, personal repayments).</p>
                </div>

                <form onSubmit={handleAddReceivable} className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
                  <input
                    aria-label="Payer full name"
                    required
                    value={recPayer}
                    onChange={(e) => setRecPayer(e.target.value)}
                    placeholder="Payer name *"
                    className="rounded-xl border border-black/15 px-3 py-2"
                  />
                  <input
                    aria-label="Payment purpose"
                    required
                    value={recPurpose}
                    onChange={(e) => setRecPurpose(e.target.value)}
                    placeholder="Payment purpose *"
                    className="rounded-xl border border-black/15 px-3 py-2"
                  />
                  <input
                    aria-label="Expected amount rupees"
                    type="number"
                    min="1"
                    required
                    value={recAmount}
                    onChange={(e) => setRecAmount(e.target.value)}
                    placeholder="Expected ₹ *"
                    className="rounded-xl border border-black/15 px-3 py-2 font-mono"
                  />
                  <select
                    aria-label="Payment frequency"
                    value={recFreq}
                    onChange={(e) => setRecFreq(e.target.value as typeof recFreq)}
                    className="rounded-xl border border-black/15 px-3 py-2"
                  >
                    <option value="ONE_TIME">One-time</option>
                    <option value="DAILY">Daily</option>
                    <option value="WEEKLY">Weekly</option>
                    <option value="MONTHLY">Monthly</option>
                    <option value="QUARTERLY">Quarterly</option>
                    <option value="YEARLY">Yearly</option>
                  </select>
                  <input
                    aria-label="Due date"
                    type="date"
                    value={recDueDate}
                    onChange={(e) => setRecDueDate(e.target.value)}
                    className="rounded-xl border border-black/15 px-3 py-2"
                  />
                  {!recIsMinor ? (
                    <input
                      aria-label="Payer mobile"
                      type="tel"
                      value={recPhone}
                      onChange={(e) => setRecPhone(e.target.value)}
                      placeholder="Contact phone (+91)"
                      className="rounded-xl border border-black/15 px-3 py-2"
                    />
                  ) : (
                    <input
                      aria-label="Guardian phone"
                      required
                      type="tel"
                      value={recGuardianPhone}
                      onChange={(e) => setRecGuardianPhone(e.target.value)}
                      placeholder="Parent / Guardian phone *"
                      className="rounded-xl border border-[#485735] bg-[#f4fdf6] px-3 py-2"
                    />
                  )}
                  <label className="sm:col-span-2 flex items-center gap-2 text-[#1e1e1c]">
                    <input type="checkbox" checked={recIsMinor} onChange={(e) => setRecIsMinor(e.target.checked)} />
                    <span>Payer is a minor / student (routes reminders only to guardian)</span>
                  </label>
                  <button type="submit" disabled={busy} className="rounded-xl bg-[#485735] px-4 py-2 font-semibold text-white">
                    Add Payer
                  </button>
                </form>

                {data.receivables.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-black/15 p-4 text-center text-xs text-[#585c58]">
                    Add someone who needs to pay you (optional — skip if none).
                  </p>
                ) : (
                  <div className="space-y-2 text-xs">
                    {data.receivables.map((r) => (
                      <div key={r.id} className="rounded-xl bg-[#f7f7f5] px-4 py-2.5">
                        <strong>{r.receivable_code}</strong> · {r.payer_name} — {r.payment_purpose} (
                        {formatInrPaise(r.expected_amount_paise ?? "0")})
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex justify-between border-t border-black/10 pt-4">
                  <button type="button" onClick={() => void goToStep(9)} className="inline-flex items-center gap-1 text-xs text-[#585c58]">
                    <ArrowLeft className="h-3.5 w-3.5" /> Back
                  </button>
                  <button type="button" onClick={() => void goToStep(11)} className="inline-flex items-center gap-2 rounded-full bg-[#1e1e1c] px-5 py-2 text-xs font-semibold text-white">
                    <span>Next: Review &amp; Activate</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}

            {/* STEP 11 */}
            {step === 11 && data && (
              <div className="space-y-5">
                <div>
                  <h2 className="text-lg font-medium text-[#1e1e1c]">Step 11 — Review Your Personalized Setup &amp; Activate</h2>
                  <p className="text-xs text-[#585c58]">
                    Verify everything you entered below. Optional skipped sections remain honestly blank and can be added later inside Settings or their workspace tabs.
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
                  <div className="rounded-2xl border border-black/10 bg-[#f7f7f5] p-4 flex justify-between items-start">
                    <div>
                      <p className="font-semibold text-[#1e1e1c]">1–2. Profile &amp; Identity</p>
                      <p className="mt-1 text-[#585c58]">
                        {data.profile.full_legal_name} · {data.profile.profession_group_label || "Unclassified"} · KYC:{" "}
                        {data.kyc[0]?.status ?? "Not yet submitted"}
                      </p>
                    </div>
                    <button type="button" onClick={() => void goToStep(1)} className="text-[#485735] underline">
                      Edit
                    </button>
                  </div>

                  <div className="rounded-2xl border border-black/10 bg-[#f7f7f5] p-4 flex justify-between items-start">
                    <div>
                      <p className="font-semibold text-[#1e1e1c]">3–5. Income, Expenses &amp; Cash Floor</p>
                      <p className="mt-1 text-[#585c58]">
                        Sources: {data.incomeSources.length} ({formatInrPaise(data.totalIncomeEstimatePaise)}) · Expenses:{" "}
                        {data.expenses.length} ({formatInrPaise(data.totalExpensesPaise)}) · Cash Floor:{" "}
                        {formatInrPaise(data.affordabilityProfile.protected_cash_floor_paise)}
                      </p>
                    </div>
                    <button type="button" onClick={() => void goToStep(3)} className="text-[#485735] underline">
                      Edit
                    </button>
                  </div>

                  <div className="rounded-2xl border border-black/10 bg-[#f7f7f5] p-4 flex justify-between items-start">
                    <div>
                      <p className="font-semibold text-[#1e1e1c]">6–8. Goals, Categories &amp; Participants</p>
                      <p className="mt-1 text-[#585c58]">
                        Goals: {data.goals.length} · Categories: {data.categories.length} · Participants: {data.participants.length}
                      </p>
                    </div>
                    <button type="button" onClick={() => void goToStep(6)} className="text-[#485735] underline">
                      Edit
                    </button>
                  </div>

                  <div className="rounded-2xl border border-black/10 bg-[#f7f7f5] p-4 flex justify-between items-start">
                    <div>
                      <p className="font-semibold text-[#1e1e1c]">9–10. Emergency Fund &amp; Receivables</p>
                      <p className="mt-1 text-[#585c58]">
                        Emergency pockets: {data.emergencyPockets.length} · Receivables payers: {data.receivables.length}
                      </p>
                    </div>
                    <button type="button" onClick={() => void goToStep(9)} className="text-[#485735] underline">
                      Edit
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-black/10 pt-4">
                  <button type="button" onClick={() => void goToStep(10)} className="inline-flex items-center gap-1 text-xs text-[#585c58]">
                    <ArrowLeft className="h-3.5 w-3.5" /> Back
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleActivateWorkspace()}
                    className="inline-flex min-h-[46px] items-center gap-2 rounded-full bg-[#292f21] px-7 text-xs font-semibold text-white hover:bg-black"
                  >
                    <CheckCircle2 className="h-4 w-4 text-[#a9b77f]" />
                    <span>Confirm &amp; Activate My Personalized Dashboard</span>
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
