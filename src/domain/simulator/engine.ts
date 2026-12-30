import { divideRoundHalfEven, type MoneyPaise } from "../money/money";
import { addIsoDays } from "../transactions/engine";

export interface SimulatorGoalBaseline {
  id: string;
  name: string;
  currentSavedPaise: MoneyPaise;
  targetPaise: MoneyPaise;
  plannedDailyContributionPaise: MoneyPaise;
}

export interface SimulatorBillBaseline {
  id: string;
  title: string;
  dueDate: string;
  unpaidAmountPaise: MoneyPaise;
}

export interface SimulatorReceiptBaseline {
  id: string;
  label: string;
  expectedDate: string;
  amountPaise: MoneyPaise;
  isPreviouslyEarned: boolean; // NOT affected by "no work days"
}

export interface SimulatorBaseline {
  startDate: string; // YYYY-MM-DD
  horizonDays: number; // default 30
  availableCashPaise: MoneyPaise;
  emergencyReservePaise: MoneyPaise;
  dailyEssentialExpensePaise: MoneyPaise;
  expectedDailyEarningPaise: MoneyPaise; // affected by income drop & no-work days
  bills: SimulatorBillBaseline[];
  scheduledReceipts: SimulatorReceiptBaseline[];
  goals: SimulatorGoalBaseline[];
}

export interface SimulatorChanges {
  incomeDropPercent?: number; // e.g. 30
  incomeDropStartDate?: string;
  incomeDropDays?: number;

  extraDailySavingPaise?: MoneyPaise; // e.g. 10000n (₹100/day)
  extraDailySavingDays?: number;
  extraDailySavingStartDate?: string;
  targetGoalId?: string | null;

  oneTimeExpensePaise?: MoneyPaise; // e.g. 500000n (₹5,000)
  oneTimeExpenseDate?: string;
  oneTimeExpenseLabel?: string;

  noWorkDays?: number; // e.g. 10
  noWorkStartDate?: string;
}

export interface SimulatorDayPoint {
  dayNumber: number;
  date: string;
  baselineAvailableCashPaise: MoneyPaise;
  scenarioAvailableCashPaise: MoneyPaise;
  baselineGoalTotalPaise: MoneyPaise;
  scenarioGoalTotalPaise: MoneyPaise;
  baselineTotalWealthPaise: MoneyPaise;
  scenarioTotalWealthPaise: MoneyPaise;
  scenarioEarningPaise: MoneyPaise;
  scenarioBillsPaise: MoneyPaise;
  scenarioOneTimeExpensePaise: MoneyPaise;
  scenarioExtraTransferPaise: MoneyPaise;
  unaffordableTransferPaise: MoneyPaise;
  notes: string[];
}

export interface SimulatorGoalImpact {
  goalId: string;
  goalName: string;
  baselineSavedEndPaise: MoneyPaise;
  scenarioSavedEndPaise: MoneyPaise;
  deltaSavedPaise: MoneyPaise;
  baselineEtaDate: string | null;
  scenarioEtaDate: string | null;
}

export interface SimulatorResult {
  points: SimulatorDayPoint[];
  endingAvailableCashDeltaPaise: MoneyPaise;
  endingGoalTotalDeltaPaise: MoneyPaise;
  endingTotalCashDeltaPaise: MoneyPaise; // 0 for pure extra-savings transfer!
  baselineFirstShortfallDate: string | null;
  scenarioFirstShortfallDate: string | null;
  baselineEmergencyCoverageDays: number | null;
  scenarioEmergencyCoverageDays: number | null;
  totalUnaffordableTransferPaise: MoneyPaise;
  oneTimeExpenseChargedCount: number;
  goalImpacts: SimulatorGoalImpact[];
  assumptions: string[];
}

function estimateEtaDate(
  startDate: string,
  remainingPaise: MoneyPaise,
  dailyRatePaise: MoneyPaise,
): string | null {
  if (remainingPaise <= 0n) return startDate;
  if (dailyRatePaise <= 0n) return null;
  const days = Number((remainingPaise + dailyRatePaise - 1n) / dailyRatePaise);
  if (days > 36_500) return null;
  return addIsoDays(startDate, days);
}

/**
 * Pure read-only cloned day-by-day What-If Simulator.
 * - Never mutates actual ledger, streaks, or goal balances.
 * - Extra savings is modeled as a TRANSFER (available cash −X, chosen goal +X, total cash unchanged).
 * - Flags unaffordable transfers and records unmet amount.
 * - One-time expense is charged strictly ONCE on its chosen date.
 * - Missed work applies ONLY to new daily earnings; previously earned receipts remain intact.
 */
export function runWhatIfSimulation(
  baseline: SimulatorBaseline,
  changes: SimulatorChanges,
): SimulatorResult {
  const horizonDays = Math.max(1, Math.min(365, Math.floor(baseline.horizonDays)));
  const dropPct = Math.max(0, Math.min(100, changes.incomeDropPercent ?? 0));
  const dropStart = changes.incomeDropStartDate ?? baseline.startDate;
  const dropDays = changes.incomeDropDays ?? horizonDays;
  const dropEnd = dropDays > 0 ? addIsoDays(dropStart, dropDays - 1) : "";

  const extraStart = changes.extraDailySavingStartDate ?? baseline.startDate;
  const extraDays = changes.extraDailySavingDays ?? horizonDays;
  const extraEnd = extraDays > 0 ? addIsoDays(extraStart, extraDays - 1) : "";
  const extraAmt = changes.extraDailySavingPaise ?? 0n;

  const oneTimeAmt = changes.oneTimeExpensePaise ?? 0n;
  const oneTimeDate = changes.oneTimeExpenseDate ?? addIsoDays(baseline.startDate, Math.min(2, horizonDays - 1));
  let oneTimeCharged = false;
  let oneTimeExpenseChargedCount = 0;

  const noWorkStart = changes.noWorkStartDate ?? baseline.startDate;
  const noWorkDays = Math.max(0, Math.floor(changes.noWorkDays ?? 0));
  const noWorkEnd = noWorkDays > 0 ? addIsoDays(noWorkStart, noWorkDays - 1) : "";

  // Clone goal balances (read-only copy)
  const targetGoalId = changes.targetGoalId ?? baseline.goals[0]?.id ?? null;
  const baseGoals = new Map(baseline.goals.map((g) => [g.id, g.currentSavedPaise]));
  const scenGoals = new Map(baseline.goals.map((g) => [g.id, g.currentSavedPaise]));

  let baseCash = baseline.availableCashPaise;
  let scenCash = baseline.availableCashPaise;
  let baseShortfallDate: string | null = null;
  let scenShortfallDate: string | null = null;
  let totalUnaffordableTransferPaise = 0n;

  const points: SimulatorDayPoint[] = [];

  for (let i = 0; i < horizonDays; i++) {
    const date = addIsoDays(baseline.startDate, i);
    const notes: string[] = [];

    const billsToday = baseline.bills
      .filter((b) => b.dueDate === date)
      .reduce((s, b) => s + b.unpaidAmountPaise, 0n);

    // Previously earned receipts arrive in BOTH baseline & scenario regardless of no-work days
    const earnedReceiptsToday = baseline.scheduledReceipts
      .filter((r) => r.expectedDate === date && r.isPreviouslyEarned)
      .reduce((s, r) => s + r.amountPaise, 0n);

    const otherReceiptsToday = baseline.scheduledReceipts
      .filter((r) => r.expectedDate === date && !r.isPreviouslyEarned)
      .reduce((s, r) => s + r.amountPaise, 0n);

    const baseEarning = baseline.expectedDailyEarningPaise;
    let scenEarning = baseEarning;
    let scenOtherReceipts = otherReceiptsToday;

    if (noWorkDays > 0 && date >= noWorkStart && date <= noWorkEnd) {
      scenEarning = 0n;
      scenOtherReceipts = 0n;
      notes.push("No-work day (past earned receipts preserved)");
    } else if (dropPct > 0 && date >= dropStart && date <= dropEnd) {
      const keepBps = BigInt(Math.round((100 - dropPct) * 100));
      scenEarning = divideRoundHalfEven(baseEarning * keepBps, 10_000n);
      scenOtherReceipts = divideRoundHalfEven(otherReceiptsToday * keepBps, 10_000n);
      notes.push(`Income reduced by ${dropPct}%`);
    }

    // Apply daily baseline cashflow
    baseCash += baseEarning + earnedReceiptsToday + otherReceiptsToday - baseline.dailyEssentialExpensePaise - billsToday;
    scenCash += scenEarning + earnedReceiptsToday + scenOtherReceipts - baseline.dailyEssentialExpensePaise - billsToday;

    // Planned regular goal contributions
    for (const g of baseline.goals) {
      if (g.plannedDailyContributionPaise > 0n) {
        const bContrib = baseCash >= g.plannedDailyContributionPaise ? g.plannedDailyContributionPaise : 0n;
        baseCash -= bContrib;
        baseGoals.set(g.id, (baseGoals.get(g.id) ?? 0n) + bContrib);

        const sContrib = scenCash >= g.plannedDailyContributionPaise ? g.plannedDailyContributionPaise : 0n;
        scenCash -= sContrib;
        scenGoals.set(g.id, (scenGoals.get(g.id) ?? 0n) + sContrib);
      }
    }

    // One-time expense: charged strictly ONCE
    let scenOneTime = 0n;
    if (oneTimeAmt > 0n && !oneTimeCharged && date === oneTimeDate) {
      scenOneTime = oneTimeAmt;
      scenCash -= oneTimeAmt;
      oneTimeCharged = true;
      oneTimeExpenseChargedCount = 1;
      notes.push(`One-time expense: ${changes.oneTimeExpenseLabel || "Unexpected expense"}`);
    }

    // Extra daily savings transfer (available cash -> chosen goal)
    let actualExtraTransfer = 0n;
    let unmetTransfer = 0n;
    if (extraAmt > 0n && extraDays > 0 && date >= extraStart && date <= extraEnd && targetGoalId) {
      if (scenCash >= extraAmt) {
        actualExtraTransfer = extraAmt;
        scenCash -= extraAmt;
        scenGoals.set(targetGoalId, (scenGoals.get(targetGoalId) ?? 0n) + extraAmt);
        notes.push("Extra savings transfer to goal");
      } else if (scenCash > 0n) {
        actualExtraTransfer = scenCash;
        unmetTransfer = extraAmt - scenCash;
        scenCash = 0n;
        scenGoals.set(targetGoalId, (scenGoals.get(targetGoalId) ?? 0n) + actualExtraTransfer);
        totalUnaffordableTransferPaise += unmetTransfer;
        notes.push("Partial transfer — cash shortfall flagged");
      } else {
        unmetTransfer = extraAmt;
        totalUnaffordableTransferPaise += unmetTransfer;
        notes.push("Unaffordable transfer — skipped");
      }
    }

    if (!baseShortfallDate && baseCash < 0n) baseShortfallDate = date;
    if (!scenShortfallDate && scenCash < 0n) scenShortfallDate = date;

    const baseGoalTotal = Array.from(baseGoals.values()).reduce((a, b) => a + b, 0n);
    const scenGoalTotal = Array.from(scenGoals.values()).reduce((a, b) => a + b, 0n);

    points.push({
      dayNumber: i + 1,
      date,
      baselineAvailableCashPaise: baseCash,
      scenarioAvailableCashPaise: scenCash,
      baselineGoalTotalPaise: baseGoalTotal,
      scenarioGoalTotalPaise: scenGoalTotal,
      baselineTotalWealthPaise: baseCash + baseGoalTotal + baseline.emergencyReservePaise,
      scenarioTotalWealthPaise: scenCash + scenGoalTotal + baseline.emergencyReservePaise,
      scenarioEarningPaise: scenEarning,
      scenarioBillsPaise: billsToday,
      scenarioOneTimeExpensePaise: scenOneTime,
      scenarioExtraTransferPaise: actualExtraTransfer,
      unaffordableTransferPaise: unmetTransfer,
      notes,
    });
  }

  const last = points[points.length - 1];
  const covDays =
    baseline.dailyEssentialExpensePaise > 0n
      ? Number(baseline.emergencyReservePaise / baseline.dailyEssentialExpensePaise)
      : null;

  const endDate = addIsoDays(baseline.startDate, horizonDays - 1);
  const goalImpacts: SimulatorGoalImpact[] = baseline.goals.map((g) => {
    const bEnd = baseGoals.get(g.id) ?? g.currentSavedPaise;
    const sEnd = scenGoals.get(g.id) ?? g.currentSavedPaise;
    const bRem = g.targetPaise > bEnd ? g.targetPaise - bEnd : 0n;
    const sRem = g.targetPaise > sEnd ? g.targetPaise - sEnd : 0n;
    const extraDailyForGoal = g.id === targetGoalId ? extraAmt : 0n;
    return {
      goalId: g.id,
      goalName: g.name,
      baselineSavedEndPaise: bEnd,
      scenarioSavedEndPaise: sEnd,
      deltaSavedPaise: sEnd - bEnd,
      baselineEtaDate: estimateEtaDate(endDate, bRem, g.plannedDailyContributionPaise),
      scenarioEtaDate: estimateEtaDate(endDate, sRem, g.plannedDailyContributionPaise + extraDailyForGoal),
    };
  });

  return {
    points,
    endingAvailableCashDeltaPaise: last.scenarioAvailableCashPaise - last.baselineAvailableCashPaise,
    endingGoalTotalDeltaPaise: last.scenarioGoalTotalPaise - last.baselineGoalTotalPaise,
    endingTotalCashDeltaPaise: last.scenarioTotalWealthPaise - last.baselineTotalWealthPaise,
    baselineFirstShortfallDate: baseShortfallDate,
    scenarioFirstShortfallDate: scenShortfallDate,
    baselineEmergencyCoverageDays: covDays,
    scenarioEmergencyCoverageDays: covDays,
    totalUnaffordableTransferPaise,
    oneTimeExpenseChargedCount,
    goalImpacts,
    assumptions: [
      "Simulation runs on a cloned temporary workspace — your actual ledger, goals and streaks are never changed.",
      "Extra daily savings is treated as a transfer from available cash to the chosen goal (total cash stays unchanged).",
      "No-work days affect only new estimated earnings; previously earned client receipts arrive as scheduled.",
      "One-time expenses are charged exactly once on the selected date.",
    ],
  };
}
