import { assertNonNegativePaise, type MoneyPaise } from "../money/money";
import { diffIsoDays } from "../transactions/engine";

export type GoalPriorityLevel = "HIGH" | "MEDIUM" | "LOW" | "FLEXIBLE";

export interface PrioritizableGoal {
  id: string;
  name: string;
  priorityRank: number; // lower = higher priority
  priorityLevel?: GoalPriorityLevel;
  dueDate: string; // YYYY-MM-DD
  targetPaise: MoneyPaise;
  currentSavedPaise: MoneyPaise;
  lockedDailyPaise?: MoneyPaise | null;
  isPaused?: boolean;
  linkedBillId?: string | null;
  linkedBillAlreadyReservedPaise?: MoneyPaise; // subtracted so reserved rent is counted once!
  surplusShareBps?: number | null; // optional share of leftover surplus
}

export interface PrioritizedGoalRow {
  goalId: string;
  goalName: string;
  rank: number;
  priorityRank: number;
  dueDate: string;
  daysLeftInclToday: number;
  isOverdue: boolean;
  isPaused: boolean;
  isLocked: boolean;
  remainingPaise: MoneyPaise; // net of linked bill reserved money
  dailyNeedPaise: MoneyPaise;
  proposedTodayPaise: MoneyPaise;
  shortfallTodayPaise: MoneyPaise;
  progressPercent: number;
  flags: string[]; // e.g., "OVERDUE_DUE_NOW", "IMPOSSIBLE_DEADLINE", "CONFLICTING_LOCK", "BILL_LINKED_DEDUPED"
  reason: string;
}

export interface GoalPrioritizationResult {
  todayIso: string;
  availableTodayPaise: MoneyPaise;
  allocatedTotalPaise: MoneyPaise;
  unallocatedRemainderPaise: MoneyPaise;
  hasConflictingLocks: boolean;
  rows: PrioritizedGoalRow[];
  explanation: string[];
}

/**
 * Intelligent Goal Prioritization extending existing priorityFill() semantics:
 * - Overdue goals treated as due now (daysLeft = 1, remaining needed today).
 * - Linked bill reserved money subtracted so rent is counted once.
 * - Valid locks honored first (flags conflicts if total locks exceed available cash or remaining balance).
 * - Remaining cash funds daily needs in priorityRank order, tie-breaking by earliest dueDate.
 * - Surplus distributed by user surplusShareBps preferences or left unallocated.
 * - At ₹0 available, all existing progress is preserved and every proposed contribution is ₹0.
 */
export function prioritizeGoalsForToday(params: {
  todayIso: string;
  availableTodayPaise: MoneyPaise;
  goals: PrioritizableGoal[];
}): GoalPrioritizationResult {
  assertNonNegativePaise(params.availableTodayPaise, "availableTodayPaise");

  const prepared = params.goals.map((g) => {
    assertNonNegativePaise(g.targetPaise, `goal(${g.id}).target`);
    assertNonNegativePaise(g.currentSavedPaise, `goal(${g.id}).saved`);
    const billReserved = g.linkedBillAlreadyReservedPaise ?? 0n;
    const rawRem = g.targetPaise > g.currentSavedPaise ? g.targetPaise - g.currentSavedPaise : 0n;
    const remainingPaise = rawRem > billReserved ? rawRem - billReserved : 0n;

    const deltaDays = diffIsoDays(params.todayIso, g.dueDate);
    const isOverdue = remainingPaise > 0n && deltaDays < 0;
    const daysLeftInclToday = deltaDays < 0 ? 1 : deltaDays + 1;
    // Ceil division ensures daily need clears the remaining balance on or before deadline
    const dailyNeedPaise =
      g.isPaused || remainingPaise === 0n
        ? 0n
        : isOverdue
          ? remainingPaise
          : (remainingPaise + BigInt(daysLeftInclToday) - 1n) / BigInt(daysLeftInclToday);

    const progressPercent =
      g.targetPaise > 0n
        ? Math.min(100, Number((g.currentSavedPaise * 100n) / g.targetPaise))
        : 100;

    return { g, remainingPaise, billReserved, daysLeftInclToday, isOverdue, dailyNeedPaise, progressPercent };
  });

  // Sort by priorityRank ASC, then earliest dueDate ASC, then name ASC
  prepared.sort((a, b) => {
    if (a.g.priorityRank !== b.g.priorityRank) return a.g.priorityRank - b.g.priorityRank;
    if (a.g.dueDate !== b.g.dueDate) return a.g.dueDate.localeCompare(b.g.dueDate);
    return a.g.name.localeCompare(b.g.name);
  });

  const proposed = new Map<string, MoneyPaise>();
  const flagsMap = new Map<string, string[]>();
  const reasonsMap = new Map<string, string>();
  const addFlag = (id: string, flag: string) => {
    const arr = flagsMap.get(id) ?? [];
    if (!arr.includes(flag)) arr.push(flag);
    flagsMap.set(id, arr);
  };

  for (const item of prepared) {
    proposed.set(item.g.id, 0n);
    if (item.isOverdue) addFlag(item.g.id, "OVERDUE_DUE_NOW");
    if (item.billReserved > 0n) addFlag(item.g.id, "BILL_LINKED_DEDUPED");
    if (item.g.isPaused) {
      addFlag(item.g.id, "PAUSED");
      reasonsMap.set(item.g.id, "Paused by you — existing progress preserved.");
    }
    if (!item.g.isPaused && item.daysLeftInclToday === 1 && item.remainingPaise > params.availableTodayPaise) {
      addFlag(item.g.id, "IMPOSSIBLE_DEADLINE");
    }
  }

  let cashLeft = params.availableTodayPaise;
  let hasConflictingLocks = false;

  // Step 1: Honor valid locks first (capped at remainingPaise)
  for (const item of prepared) {
    if (item.g.isPaused || item.g.lockedDailyPaise === null || item.g.lockedDailyPaise === undefined) continue;
    const requestedLock = item.g.lockedDailyPaise > item.remainingPaise ? item.remainingPaise : item.g.lockedDailyPaise;
    if (requestedLock < item.g.lockedDailyPaise) {
      addFlag(item.g.id, "LOCK_CAPPED_AT_REMAINING");
    }
    if (requestedLock > cashLeft) {
      hasConflictingLocks = true;
      addFlag(item.g.id, "CONFLICTING_LOCK");
      const partial = cashLeft;
      proposed.set(item.g.id, partial);
      cashLeft = 0n;
      reasonsMap.set(item.g.id, "Locked amount exceeds remaining cash today — conflict flagged.");
    } else {
      proposed.set(item.g.id, requestedLock);
      cashLeft -= requestedLock;
      reasonsMap.set(item.g.id, "Funded by your locked override before automatic allocation.");
    }
  }

  // Step 2: Fill daily needs in priority + earliest-deadline order
  for (const item of prepared) {
    if (item.g.isPaused || item.g.lockedDailyPaise !== undefined && item.g.lockedDailyPaise !== null) continue;
    const already = proposed.get(item.g.id) ?? 0n;
    const needLeft = item.dailyNeedPaise > already ? item.dailyNeedPaise - already : 0n;
    const alloc = cashLeft < needLeft ? cashLeft : needLeft;
    if (alloc > 0n) {
      proposed.set(item.g.id, already + alloc);
      cashLeft -= alloc;
    }

    const totalForGoal = proposed.get(item.g.id) ?? 0n;
    if (item.remainingPaise === 0n) {
      reasonsMap.set(item.g.id, "Already fully covered — ₹0 needed today.");
    } else if (totalForGoal >= item.dailyNeedPaise) {
      reasonsMap.set(
        item.g.id,
        `Priority #${item.g.priorityRank} (${item.g.dueDate}) — daily need fully met.`,
      );
    } else if (totalForGoal > 0n) {
      reasonsMap.set(
        item.g.id,
        `Priority #${item.g.priorityRank} (${item.g.dueDate}) — partially funded after higher-urgency goals.`,
      );
    } else {
      reasonsMap.set(
        item.g.id,
        params.availableTodayPaise === 0n
          ? "₹0 available today — existing progress preserved."
          : `Queued behind earlier/higher-priority goals (₹0 left today).`,
      );
    }
  }

  // Step 3: Distribute any surplus according to explicit user surplusShareBps (capped at remaining)
  if (cashLeft > 0n) {
    const shareGoals = prepared.filter(
      (i) => !i.g.isPaused && (i.g.surplusShareBps ?? 0) > 0 && (proposed.get(i.g.id) ?? 0n) < i.remainingPaise,
    );
    const pool = cashLeft;
    for (const item of shareGoals) {
      const share = (pool * BigInt(item.g.surplusShareBps ?? 0)) / 10_000n;
      const room = item.remainingPaise - (proposed.get(item.g.id) ?? 0n);
      const add = share < room ? (share < cashLeft ? share : cashLeft) : (room < cashLeft ? room : cashLeft);
      if (add > 0n) {
        proposed.set(item.g.id, (proposed.get(item.g.id) ?? 0n) + add);
        cashLeft -= add;
      }
    }
  }

  const rows: PrioritizedGoalRow[] = prepared.map((item, idx) => {
    const todayAmt = proposed.get(item.g.id) ?? 0n;
    const shortfall = !item.g.isPaused && item.dailyNeedPaise > todayAmt ? item.dailyNeedPaise - todayAmt : 0n;
    return {
      goalId: item.g.id,
      goalName: item.g.name,
      rank: idx + 1,
      priorityRank: item.g.priorityRank,
      dueDate: item.g.dueDate,
      daysLeftInclToday: item.daysLeftInclToday,
      isOverdue: item.isOverdue,
      isPaused: Boolean(item.g.isPaused),
      isLocked: item.g.lockedDailyPaise !== undefined && item.g.lockedDailyPaise !== null,
      remainingPaise: item.remainingPaise,
      dailyNeedPaise: item.dailyNeedPaise,
      proposedTodayPaise: todayAmt,
      shortfallTodayPaise: shortfall,
      progressPercent: item.progressPercent,
      flags: flagsMap.get(item.g.id) ?? [],
      reason: reasonsMap.get(item.g.id) ?? "",
    };
  });

  const allocatedTotalPaise = rows.reduce((s, r) => s + r.proposedTodayPaise, 0n);
  const explanation = [
    "Valid locked amounts are honored first (flagged if conflicting with available cash).",
    "Remaining cash funds daily needs in priority order, breaking ties by earliest due date.",
    "Overdue goals are treated as due now; bill-linked reserved money is counted once.",
    "Proposals are advisory only and never move funds automatically.",
  ];

  return {
    todayIso: params.todayIso,
    availableTodayPaise: params.availableTodayPaise,
    allocatedTotalPaise,
    unallocatedRemainderPaise: cashLeft,
    hasConflictingLocks,
    rows,
    explanation,
  };
}
