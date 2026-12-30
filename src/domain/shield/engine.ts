import { assertNonNegativePaise, divideRoundHalfEven, type MoneyPaise } from "../money/money";

export interface EssentialBudgetRows {
  housingPaise: MoneyPaise;
  groceriesPaise: MoneyPaise;
  utilitiesPaise: MoneyPaise;
  transportPaise: MoneyPaise;
  medicinesPaise: MoneyPaise;
  otherPaise: MoneyPaise;
}

export interface EssentialBillLink {
  id: string;
  label: string;
  monthlyEquivalentPaise: MoneyPaise;
  coveredByCategory?: keyof EssentialBudgetRows | null; // if already counted in budget rows, skip to avoid double-count!
}

export interface EmergencyShieldResult {
  status: "MISSING_ESSENTIALS" | "READY";
  monthlyEssentialsPaise: MoneyPaise;
  dailyEssentialsPaise: MoneyPaise; // disclosed 30-day month
  coverageMonthsTenths: number;
  targetReservePaise: MoneyPaise;
  accessibleReservePaise: MoneyPaise;
  lockedReserveDisclosedPaise: MoneyPaise;
  gapPaise: MoneyPaise;
  wholeDaysCovered: number; // floor(accessibleReserve / dailyEssentials)
  progressPercent: number;
  alertThresholdDays: number;
  alertActive: boolean;
  alertJustTriggered: boolean;
  alertJustCleared: boolean;
  assumptions: string[];
}

export function sumEssentialBudgetRows(rows: Partial<EssentialBudgetRows>): MoneyPaise {
  const keys: Array<keyof EssentialBudgetRows> = [
    "housingPaise",
    "groceriesPaise",
    "utilitiesPaise",
    "transportPaise",
    "medicinesPaise",
    "otherPaise",
  ];
  let sum = 0n;
  for (const k of keys) {
    const val = rows[k] ?? 0n;
    assertNonNegativePaise(val, k);
    sum += val;
  }
  return sum;
}

/**
 * Smart Emergency Shield (disclosed 30-day month).
 * - Counts each essential once (skips bills already represented in a budget row).
 * - Target = monthlyEssentials * coverageMonths (in tenths).
 * - Whole days covered = floor(accessibleReserve * 30 / monthlyEssentials).
 * - If essentials are missing or zero, returns MISSING_ESSENTIALS before estimating coverage.
 * - Fires low-coverage alert once when crossing below threshold; clears after recovery.
 */
export function evaluateEmergencyShield(params: {
  budgetRows: Partial<EssentialBudgetRows> | null;
  completeMonthsAveragePaise?: MoneyPaise | null;
  sourceMode: "MANUAL_BUDGET" | "COMPLETE_MONTHS_AVG";
  essentialBills?: EssentialBillLink[];
  coverageMonthsTenths: number; // e.g. 20 = 2.0 months
  accessibleReservePaise: MoneyPaise;
  lockedReserveDisclosedPaise?: MoneyPaise;
  alertThresholdDays: number;
  previousAlertActive: boolean;
}): EmergencyShieldResult {
  assertNonNegativePaise(params.accessibleReservePaise, "accessibleReservePaise");
  const locked = params.lockedReserveDisclosedPaise ?? 0n;
  assertNonNegativePaise(locked, "lockedReserveDisclosedPaise");

  let baseMonthly = 0n;
  if (params.sourceMode === "COMPLETE_MONTHS_AVG" && params.completeMonthsAveragePaise !== undefined && params.completeMonthsAveragePaise !== null) {
    assertNonNegativePaise(params.completeMonthsAveragePaise, "completeMonthsAveragePaise");
    baseMonthly = params.completeMonthsAveragePaise;
  } else if (params.budgetRows) {
    baseMonthly = sumEssentialBudgetRows(params.budgetRows);
  }

  // Add only essential bills NOT already categorized in the budget rows
  let extraBillMonthly = 0n;
  for (const b of params.essentialBills ?? []) {
    if (!b.coveredByCategory) {
      assertNonNegativePaise(b.monthlyEquivalentPaise, `essentialBill(${b.id})`);
      extraBillMonthly += b.monthlyEquivalentPaise;
    }
  }

  const monthlyEssentialsPaise = baseMonthly + extraBillMonthly;
  if (monthlyEssentialsPaise <= 0n) {
    return {
      status: "MISSING_ESSENTIALS",
      monthlyEssentialsPaise: 0n,
      dailyEssentialsPaise: 0n,
      coverageMonthsTenths: params.coverageMonthsTenths,
      targetReservePaise: 0n,
      accessibleReservePaise: params.accessibleReservePaise,
      lockedReserveDisclosedPaise: locked,
      gapPaise: 0n,
      wholeDaysCovered: 0,
      progressPercent: 0,
      alertThresholdDays: params.alertThresholdDays,
      alertActive: false,
      alertJustTriggered: false,
      alertJustCleared: params.previousAlertActive,
      assumptions: [
        "Essential monthly costs are missing or ₹0. Review and confirm your monthly essentials before coverage can be estimated.",
      ],
    };
  }

  const dailyEssentialsPaise = divideRoundHalfEven(monthlyEssentialsPaise, 30n);
  const targetReservePaise = divideRoundHalfEven(
    monthlyEssentialsPaise * BigInt(params.coverageMonthsTenths),
    10n,
  );
  const gapPaise =
    targetReservePaise > params.accessibleReservePaise
      ? targetReservePaise - params.accessibleReservePaise
      : 0n;

  // Exact whole days covered rounded down: floor(reserve * 30 / monthly)
  const wholeDaysCovered = Number((params.accessibleReservePaise * 30n) / monthlyEssentialsPaise);
  const progressPercent =
    targetReservePaise > 0n
      ? Math.min(100, Number((params.accessibleReservePaise * 100n) / targetReservePaise))
      : 100;

  const isBelowThreshold = wholeDaysCovered < params.alertThresholdDays;
  const alertJustTriggered = isBelowThreshold && !params.previousAlertActive;
  const alertJustCleared = !isBelowThreshold && params.previousAlertActive;

  return {
    status: "READY",
    monthlyEssentialsPaise,
    dailyEssentialsPaise,
    coverageMonthsTenths: params.coverageMonthsTenths,
    targetReservePaise,
    accessibleReservePaise: params.accessibleReservePaise,
    lockedReserveDisclosedPaise: locked,
    gapPaise,
    wholeDaysCovered,
    progressPercent,
    alertThresholdDays: params.alertThresholdDays,
    alertActive: isBelowThreshold,
    alertJustTriggered,
    alertJustCleared,
    assumptions: [
      "Uses a disclosed 30-day month for essential daily cost estimation.",
      "Counts each essential category and bill once.",
      "Counts only accessible money designated for emergencies (locked deposits disclosed separately).",
    ],
  };
}
