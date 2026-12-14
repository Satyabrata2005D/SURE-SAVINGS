export interface CustomCategoryDraft {
  categoryName: string;
  amountRupees: number;
  priorityTier: "ESSENTIAL" | "IMPORTANT" | "DESIRABLE";
}

export interface PlanDraft {
  planHolderName?: string;
  incomeSourceName: string;
  monthlyIncomeRupees: number;
  essentialExpensesRupees: number;
  protectedCashFloorRupees: number;
  goalName: string;
  goalTargetRupees: number;
  goalDays: number;
  categories: CustomCategoryDraft[];
}

const STORAGE_KEY = "sure_savings_plan_draft_v1";

export function loadPlanDraft(): PlanDraft | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as PlanDraft;
  } catch {
    return null;
  }
}

export function savePlanDraft(draft: PlanDraft): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(draft));
  } catch {
    // Ignore storage quota errors in private browsing mode
  }
}

export function clearPlanDraft(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore
  }
}
