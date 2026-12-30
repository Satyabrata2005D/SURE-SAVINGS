import { describe, expect, it } from "vitest";
import { calculateDailySavingsSuggestion } from "../../src/domain/daily-suggestion/engine";
import { explainSuggestionChange } from "../../src/domain/advisor/engine";
import { detectUnusualExpenses } from "../../src/domain/expenses/anomaly";
import { runWhatIfSimulation } from "../../src/domain/simulator/engine";
import { evaluateEmergencyShield } from "../../src/domain/shield/engine";
import { prioritizeGoalsForToday } from "../../src/domain/goals/prioritizer";
import { forecastBillsCoverage } from "../../src/domain/bills/engine";
import { evaluateFlexibleSavingsStreak } from "../../src/domain/goals/streak";
import { summarizeDailyEarnings } from "../../src/domain/earnings/engine";
import { predictIncomeGap } from "../../src/domain/income-gap/engine";
import { calculateOutstanding } from "../../src/domain/receivables/engine";
import { buildSpendingHeatmap } from "../../src/domain/expenses/heatmap";
import { buildMonthlyReportData } from "../../src/domain/reports/monthly";
import { computeSubscriptionTotals, detectSubscriptionCandidates } from "../../src/domain/subscriptions/detector";
import { addIsoDays, type LedgerTransaction } from "../../src/domain/transactions/engine";

describe("13 Personal Finance Features — Exact Prompt Acceptance Checks", () => {
  it("#1 AI Financial Advisor: 5-day horizon ₹1,000 -> ₹600 (₹400 bill) => ₹200/d -> ₹120/d (₹80 diff), plus unknown earlier snapshot", () => {
    const yesterday = calculateDailySavingsSuggestion({
      suggestionDate: "2026-05-01",
      planningPeriodDays: 5,
      availableCashPaise: 100_000n,
      upcomingEssentialsPaise: 0n,
      obligations: [],
      bufferPaise: 0n,
    });
    const today = calculateDailySavingsSuggestion({
      suggestionDate: "2026-05-02",
      planningPeriodDays: 5,
      availableCashPaise: 100_000n,
      upcomingEssentialsPaise: 0n,
      obligations: [{ id: "bill-1", label: "Utility bill", amountPaise: 40_000n, dueDate: "2026-05-04", kind: "BILL_COMMITMENT" }],
      bufferPaise: 0n,
    });

    expect(yesterday.suggestedDailyPaise).toBe(20_000n); // ₹200/day
    expect(today.freeCashBeforeDivisionPaise).toBe(60_000n); // ₹600
    expect(today.suggestedDailyPaise).toBe(12_000n); // ₹120/day

    const diff = explainSuggestionChange({
      previous: {
        suggestionDate: yesterday.suggestionDate,
        planningPeriodDays: 5,
        daysRemainingInclToday: 5,
        availableCashPaise: yesterday.availableCashPaise,
        protectedEssentialsPaise: 0n,
        unpaidCommitmentsPaise: 0n,
        bufferPaise: 0n,
        freeCashPaise: yesterday.freeCashBeforeDivisionPaise,
        suggestedDailyPaise: yesterday.suggestedDailyPaise,
        obligations: [],
      },
      current: {
        suggestionDate: today.suggestionDate,
        planningPeriodDays: 5,
        daysRemainingInclToday: 5,
        availableCashPaise: today.availableCashPaise,
        protectedEssentialsPaise: 0n,
        unpaidCommitmentsPaise: 40_000n,
        bufferPaise: 0n,
        freeCashPaise: today.freeCashBeforeDivisionPaise,
        suggestedDailyPaise: today.suggestedDailyPaise,
        obligations: [{ id: "bill-1", label: "Utility bill", amountPaise: 40_000n, dueDate: "2026-05-04" }],
      },
    });
    expect(diff.dailyDifferencePaise).toBe(-8_000n); // -₹80/day
    expect(diff.drivers[0].detail).toContain("Utility bill");
    expect(diff.drivers[0].detail).toContain("₹400");

    const noPrior = explainSuggestionChange({
      previous: null,
      current: {
        suggestionDate: today.suggestionDate,
        planningPeriodDays: 5,
        daysRemainingInclToday: 5,
        availableCashPaise: today.availableCashPaise,
        protectedEssentialsPaise: 0n,
        unpaidCommitmentsPaise: 40_000n,
        bufferPaise: 0n,
        freeCashPaise: today.freeCashBeforeDivisionPaise,
        suggestedDailyPaise: today.suggestedDailyPaise,
        obligations: [],
      },
    });
    expect(noPrior.hasEarlierSnapshot).toBe(false);
    expect(noPrior.headline.toLowerCase()).toContain("unknown");
  });

  it("#3 Unusual Expense Detection: 28d avg ₹150 + ₹250 & ₹350 today => single ₹600 alert; 2-day history => none; zero baseline safe", () => {
    const today = "2026-05-29";
    const txs: LedgerTransaction[] = [];
    for (let i = 1; i <= 28; i++) {
      txs.push({
        id: `b-${i}`,
        localDate: addIsoDays(today, -i),
        transactionType: "EXPENSE",
        amountPaise: 15_000n,
        category: "Food",
        accountLabel: "UPI",
        status: "POSTED",
      });
    }
    txs.push(
      { id: "t-1", localDate: today, transactionType: "EXPENSE", amountPaise: 25_000n, category: "Food", accountLabel: "UPI", status: "POSTED" },
      { id: "t-2", localDate: today, transactionType: "EXPENSE", amountPaise: 35_000n, category: "Food", accountLabel: "UPI", status: "POSTED" },
    );

    const alerts = detectUnusualExpenses({
      targetDate: today,
      transactions: txs,
      verifiedZeroDates: new Set(),
      existingReviews: [{ reviewDate: today, category: "Food", status: "PLANNED" }],
    });
    expect(alerts).toHaveLength(1);
    expect(alerts[0].observedPaise).toBe(60_000n);
    expect(alerts[0].baselineDailyPaise).toBe(15_000n);
    expect(alerts[0].excessPaise).toBe(45_000n);
    expect(alerts[0].multiplierText).toBe("4× your average");
    expect(alerts[0].status).toBe("PLANNED"); // stays dismissed!

    // New user with 2 days history gets NO misleading alert
    const fewDays = detectUnusualExpenses({
      targetDate: today,
      transactions: txs.slice(-4), // only 2 prior days + today
      verifiedZeroDates: new Set(),
    });
    expect(fewDays).toHaveLength(0);

    // Zero baseline: 20 verified zero-spend days + ₹500 today => no division by zero
    const zeroDates = new Set<string>();
    for (let i = 1; i <= 20; i++) zeroDates.add(addIsoDays(today, -i));
    const zeroAlert = detectUnusualExpenses({
      targetDate: today,
      transactions: [{ id: "z-1", localDate: today, transactionType: "EXPENSE", amountPaise: 50_000n, category: "Travel", accountLabel: "UPI", status: "POSTED" }],
      verifiedZeroDates: zeroDates,
    });
    expect(zeroAlert).toHaveLength(1);
    expect(zeroAlert[0].multiplierBps).toBeNull();
  });

  it("#4 What-If Financial Simulator: ₹100/day × 30d => cash −₹3,000, goal +₹3,000, total unchanged; ₹5,000 expense charged once", () => {
    const baseline = {
      startDate: "2026-05-01",
      horizonDays: 30,
      availableCashPaise: 1_000_000n, // ₹10,000
      emergencyReservePaise: 500_000n,
      dailyEssentialExpensePaise: 0n,
      expectedDailyEarningPaise: 0n,
      bills: [],
      scheduledReceipts: [],
      goals: [{ id: "g1", name: "Phone", currentSavedPaise: 0n, targetPaise: 1_500_000n, plannedDailyContributionPaise: 0n }],
    };

    const extraRes = runWhatIfSimulation(baseline, { extraDailySavingPaise: 10_000n, extraDailySavingDays: 30, targetGoalId: "g1" });
    expect(extraRes.endingAvailableCashDeltaPaise).toBe(-300_000n);
    expect(extraRes.endingGoalTotalDeltaPaise).toBe(300_000n);
    expect(extraRes.endingTotalCashDeltaPaise).toBe(0n);

    const expenseRes = runWhatIfSimulation(baseline, { oneTimeExpensePaise: 500_000n, oneTimeExpenseDate: "2026-05-10" });
    expect(expenseRes.oneTimeExpenseChargedCount).toBe(1);
    expect(expenseRes.endingAvailableCashDeltaPaise).toBe(-500_000n);

    const resetRes = runWhatIfSimulation(baseline, {});
    expect(resetRes.endingAvailableCashDeltaPaise).toBe(0n);
  });

  it("#6 Smart Emergency Shield: ₹15,000/mo, 2-mo target, ₹9,000 reserve => 18 days at ₹500/d, ₹21,000 gap, alert hysteresis", () => {
    const res = evaluateEmergencyShield({
      budgetRows: { housingPaise: 600_000n, groceriesPaise: 450_000n, utilitiesPaise: 150_000n, transportPaise: 150_000n, medicinesPaise: 100_000n, otherPaise: 50_000n },
      sourceMode: "MANUAL_BUDGET",
      coverageMonthsTenths: 20,
      accessibleReservePaise: 900_000n,
      alertThresholdDays: 20,
      previousAlertActive: false,
    });
    expect(res.status).toBe("READY");
    expect(res.dailyEssentialsPaise).toBe(50_000n); // ₹500/d
    expect(res.targetReservePaise).toBe(3_000_000n); // ₹30,000
    expect(res.gapPaise).toBe(2_100_000n); // ₹21,000
    expect(res.wholeDaysCovered).toBe(18);
    expect(res.alertJustTriggered).toBe(true);

    // Missing essentials blocks estimate
    const missing = evaluateEmergencyShield({
      budgetRows: null,
      sourceMode: "MANUAL_BUDGET",
      coverageMonthsTenths: 20,
      accessibleReservePaise: 900_000n,
      alertThresholdDays: 20,
      previousAlertActive: true,
    });
    expect(missing.status).toBe("MISSING_ESSENTIALS");
  });

  it("#7 Intelligent Goal Prioritization: ₹300 => rent ₹200, education ₹100 (₹50 gap), phone & vacation ₹0; ₹0 preserves progress", () => {
    const res = prioritizeGoalsForToday({
      todayIso: "2026-05-01",
      availableTodayPaise: 30_000n, // ₹300
      goals: [
        { id: "rent", name: "Rent", priorityRank: 1, dueDate: "2026-05-01", targetPaise: 20_000n, currentSavedPaise: 0n },
        { id: "edu", name: "Education fees", priorityRank: 1, dueDate: "2026-05-02", targetPaise: 30_000n, currentSavedPaise: 0n },
        { id: "phone", name: "Phone", priorityRank: 3, dueDate: "2026-06-01", targetPaise: 1_000_000n, currentSavedPaise: 0n },
        { id: "vac", name: "Vacation", priorityRank: 4, dueDate: "2026-09-01", targetPaise: 2_000_000n, currentSavedPaise: 0n },
      ],
    });
    const byId = Object.fromEntries(res.rows.map((r) => [r.goalId, r]));
    expect(byId.rent.proposedTodayPaise).toBe(20_000n);
    expect(byId.edu.proposedTodayPaise).toBe(10_000n);
    expect(byId.edu.shortfallTodayPaise).toBe(5_000n); // ₹50 shortfall!
    expect(byId.phone.proposedTodayPaise).toBe(0n);
    expect(byId.vac.proposedTodayPaise).toBe(0n);

    const zeroCash = prioritizeGoalsForToday({
      todayIso: "2026-05-01",
      availableTodayPaise: 0n,
      goals: [{ id: "rent", name: "Rent", priorityRank: 1, dueDate: "2026-05-05", targetPaise: 20_000n, currentSavedPaise: 5_000n }],
    });
    expect(zeroCash.rows[0].proposedTodayPaise).toBe(0n);
    expect(zeroCash.rows[0].remainingPaise).toBe(15_000n); // preserved!
  });

  it("#9 Smart Bill Predictor: ₹8,000 cash, ₹6,000 rent (3rd), ₹2,500 EMI (5th), ₹3,000 income (7th) => ₹500 gap on 5th", () => {
    const before = forecastBillsCoverage({
      asOfDate: "2026-05-01",
      horizonEndDate: "2026-05-10",
      availableCashPaise: 800_000n,
      dailyEssentialsExcludingBillsPaise: 0n,
      bills: [
        { id: "r", title: "Rent", category: "RENT", expectedAmountPaise: 600_000n, paidAmountPaise: 0n, isVariable: false, dueDate: "2026-05-03", recurrence: "MONTHLY", monthEndPolicy: "LAST_DAY", confirmed: true, isEssential: true },
        { id: "e", title: "EMI", category: "EMI", expectedAmountPaise: 250_000n, paidAmountPaise: 0n, isVariable: false, dueDate: "2026-05-05", recurrence: "MONTHLY", monthEndPolicy: "LAST_DAY", confirmed: true, isEssential: true },
      ],
      expectedIncome: [{ id: "i", label: "Client", expectedReceiptDate: "2026-05-07", amountPaise: 300_000n }],
    });
    expect(before.rows[1].status).toBe("SHORTFALL");
    expect(before.rows[1].shortfallPaise).toBe(50_000n); // ₹500 gap on 5th

    // After paying rent (cash drops ₹6,000 -> ₹2,000; rent paid ₹6,000): EMI forecast stays IDENTICAL (-₹500)
    const afterRentPaid = forecastBillsCoverage({
      asOfDate: "2026-05-03",
      horizonEndDate: "2026-05-10",
      availableCashPaise: 200_000n,
      dailyEssentialsExcludingBillsPaise: 0n,
      bills: [
        { id: "r", title: "Rent", category: "RENT", expectedAmountPaise: 600_000n, paidAmountPaise: 600_000n, isVariable: false, dueDate: "2026-05-03", recurrence: "MONTHLY", monthEndPolicy: "LAST_DAY", confirmed: true, isEssential: true },
        { id: "e", title: "EMI", category: "EMI", expectedAmountPaise: 250_000n, paidAmountPaise: 0n, isVariable: false, dueDate: "2026-05-05", recurrence: "MONTHLY", monthEndPolicy: "LAST_DAY", confirmed: true, isEssential: true },
      ],
      expectedIncome: [{ id: "i", label: "Client", expectedReceiptDate: "2026-05-07", amountPaise: 300_000n }],
    });
    expect(afterRentPaid.rows[1].shortfallPaise).toBe(50_000n);
  });

  it("#10 Flexible Savings Streak: 3 saved -> 2 × ₹0 protected -> ₹100 met => 3 -> 3 -> 3 -> 4 + single Recovery badge", () => {
    const res = evaluateFlexibleSavingsStreak({
      todayIso: "2026-05-06",
      dayRecords: [
        { localDate: "2026-05-01", suggestedPaise: 10_000n, reportedSavedPaise: 10_000n, confirmedDepositPaise: 0n, dayClosedWithCompleteRecords: true },
        { localDate: "2026-05-02", suggestedPaise: 10_000n, reportedSavedPaise: 10_000n, confirmedDepositPaise: 0n, dayClosedWithCompleteRecords: true },
        { localDate: "2026-05-03", suggestedPaise: 10_000n, reportedSavedPaise: 10_000n, confirmedDepositPaise: 0n, dayClosedWithCompleteRecords: true },
        { localDate: "2026-05-04", suggestedPaise: 0n, reportedSavedPaise: 0n, confirmedDepositPaise: 0n, dayClosedWithCompleteRecords: true },
        { localDate: "2026-05-05", suggestedPaise: 0n, reportedSavedPaise: 0n, confirmedDepositPaise: 0n, dayClosedWithCompleteRecords: true },
        // Confirmed deposit matches reported saving — must NOT double count or push streak past 4!
        { localDate: "2026-05-06", suggestedPaise: 10_000n, reportedSavedPaise: 10_000n, confirmedDepositPaise: 10_000n, hasConfirmedLink: true, dayClosedWithCompleteRecords: true },
      ],
    });
    expect(res.days.map((d) => d.streakAfterDay)).toEqual([1, 2, 3, 3, 3, 4]);
    expect(res.currentStreak).toBe(4);
    expect(res.earnedBadges.filter((b) => b.badgeCode === "COMEBACK_RECOVERY")).toHaveLength(1);
  });

  it("#12 Daily Earnings Tracker: ₹800 paid today + ₹500 due tomorrow; collecting ₹500 tomorrow preserves ₹1,300 today", () => {
    const earnings = [
      { id: "e1", workDate: "2026-05-01", sourceLabel: "Delivery", amountEarnedPaise: 80_000n, receiptStatus: "PAID_NOW" as const, receipts: [{ transactionId: "t1", receiptDate: "2026-05-01", amountPaise: 80_000n }] },
      { id: "e2", workDate: "2026-05-01", sourceLabel: "Design", amountEarnedPaise: 50_000n, receiptStatus: "PAID_NOW" as const, receipts: [{ transactionId: "t2", receiptDate: "2026-05-02", amountPaise: 50_000n }] },
    ];
    const day1 = summarizeDailyEarnings({ earnings, dailyMarkers: [], fromDate: "2026-05-01", toDate: "2026-05-01" });
    expect(day1.earnedPaise).toBe(130_000n); // ₹1,300
    expect(day1.receivedPaise).toBe(80_000n); // ₹800
    const day2 = summarizeDailyEarnings({ earnings, dailyMarkers: [], fromDate: "2026-05-02", toDate: "2026-05-02" });
    expect(day2.earnedPaise).toBe(0n);
    expect(day2.receivedPaise).toBe(50_000n); // ₹500 collected tomorrow
  });

  it("#15 Income Gap Predictor: ₹5,000, ₹500/d, ₹1,500 bill on day 4 => 7 full days, ₹500 shortfall day 8; +₹1,000 reserve => 9 days", () => {
    const base = {
      startDate: "2026-05-01",
      horizonDays: 15,
      availableCashPaise: 500_000n,
      emergencyReservePaise: 100_000n,
      dailyEssentialCostPaise: 50_000n,
      bills: [{ id: "b1", title: "Rent", dueDate: "2026-05-04", unpaidAmountPaise: 150_000n }],
    };
    const cashOnly = predictIncomeGap({ ...base, includeEmergencyReserve: false });
    expect(cashOnly.fullDaysCovered).toBe(7);
    expect(cashOnly.firstShortfall?.dayNumber).toBe(8);
    expect(cashOnly.firstShortfall?.uncoveredAmountPaise).toBe(50_000n);

    const withRes = predictIncomeGap({ ...base, includeEmergencyReserve: true });
    expect(withRes.fullDaysCovered).toBe(9);
  });

  it("#16 Client Payment Tracker: ₹12,000 due 5 May, ₹4,000 paid 3 May => on 6 May shows ₹8,000 overdue + part-paid", () => {
    const calc = calculateOutstanding(
      { openingOutstandingPaise: 0n, newlyDuePaise: 1_200_000n, paymentReceivedPaise: 400_000n, approvedAdjustmentPaise: 0n },
      { isPastDueDate: true },
    );
    expect(calc.outstandingPaise).toBe(800_000n);
    expect(calc.isOverdue).toBe(true);
    expect(calc.isPartiallyPaid).toBe(true);
  });

  it("#21 Spending Heatmap: Mon ₹300, Tue ₹900 − ₹100 refund => net ₹300 & ₹800, week ₹1,100; ₹2,000 transfer ignored", () => {
    const txs: LedgerTransaction[] = [
      { id: "m1", localDate: "2026-05-04", transactionType: "EXPENSE", amountPaise: 30_000n, category: "Food", accountLabel: "UPI", status: "POSTED" },
      { id: "t1", localDate: "2026-05-05", transactionType: "EXPENSE", amountPaise: 90_000n, category: "Food", accountLabel: "UPI", status: "POSTED" },
      { id: "t2", localDate: "2026-05-05", transactionType: "REFUND", amountPaise: 10_000n, category: "Food", accountLabel: "UPI", status: "POSTED" },
      { id: "s1", localDate: "2026-05-05", transactionType: "SAVINGS_TRANSFER", amountPaise: 200_000n, category: "Goal", accountLabel: "Bank", status: "POSTED" },
    ];
    const zeroSet = new Set(["2026-05-06", "2026-05-07", "2026-05-08", "2026-05-09", "2026-05-10"]);
    const map = buildSpendingHeatmap({
      todayIso: "2026-05-10",
      granularity: "DAY",
      fromDate: "2026-05-04",
      toDate: "2026-05-10",
      transactions: txs,
      verifiedZeroDates: zeroSet,
    });
    expect(map.cells[0].netSpendPaise).toBe(30_000n);
    expect(map.cells[1].netSpendPaise).toBe(80_000n);
    expect(map.totalNetSpendPaise).toBe(110_000n);
  });

  it("#24 Monthly Financial Report: ₹40k earned/recv, ₹28k exp, ₹6k rec, ₹5k reported, ₹4k confirmed => ₹12k flow, ₹1k awaiting", () => {
    const rep = buildMonthlyReportData({
      monthKey: "2026-04",
      todayIso: "2026-05-10",
      earnings: [{ workDate: "2026-04-10", amountEarnedPaise: 4_000_000n }],
      transactions: [
        { id: "i1", localDate: "2026-04-10", transactionType: "INCOME_RECEIPT", amountPaise: 4_000_000n, category: "Earnings", accountLabel: "Bank", status: "POSTED" },
        { id: "x1", localDate: "2026-04-12", transactionType: "EXPENSE", amountPaise: 2_800_000n, category: "Living", accountLabel: "UPI", status: "POSTED" },
        { id: "sv", localDate: "2026-04-15", transactionType: "SAVINGS_TRANSFER", amountPaise: 400_000n, category: "Savings", accountLabel: "Bank", status: "POSTED" },
      ],
      dailySuggestions: [{ suggestionDate: "2026-04-15", suggestedDailyPaise: 600_000n }],
      reportedSavings: [{ entryDate: "2026-04-15", amountPaise: 500_000n, confirmedDepositTransactionId: "sv", confirmedAmountPaise: 400_000n }],
      emergencyCoverageDaysCurrent: 18,
      priorMonth: null,
    });
    expect(rep.netCashFlowBeforeSavingsPaise).toBe(1_200_000n); // ₹12,000
    expect(rep.reportedSavingsPaise).toBe(500_000n); // ₹5,000
    expect(rep.confirmedDepositsPaise).toBe(400_000n); // ₹4,000
    expect(rep.awaitingConfirmationPaise).toBe(100_000n); // ₹1,000
    expect(rep.healthPrior).toBeNull();
  });

  it("#25 Subscription Leak Detector: ₹299/mo + ₹1,200/yr => ₹399/mo, ₹4,788/yr; select ₹299 => ₹3,588 savings", () => {
    const subs = [
      { id: "s1", merchantNormalized: "streambox", displayName: "StreamBox", chargeAmountPaise: 29_900n, frequency: "MONTHLY" as const, nextRenewalDate: "2026-06-01", status: "CONFIRMED" as const, selectedForSavings: true, usageFlag: "NORMAL" as const, transactionIds: [], reviewReasons: [] },
      { id: "s2", merchantNormalized: "cloudvault", displayName: "CloudVault", chargeAmountPaise: 120_000n, frequency: "YEARLY" as const, nextRenewalDate: "2026-12-01", status: "CONFIRMED" as const, selectedForSavings: false, usageFlag: "NORMAL" as const, transactionIds: [], reviewReasons: [] },
      { id: "s3", merchantNormalized: "grocer", displayName: "False Match", chargeAmountPaise: 50_000n, frequency: "MONTHLY" as const, nextRenewalDate: null, status: "REJECTED" as const, selectedForSavings: false, usageFlag: "NORMAL" as const, transactionIds: [], reviewReasons: [] },
    ];
    const totals = computeSubscriptionTotals(subs);
    expect(totals.monthlyEquivalentPaise).toBe(39_900n); // ₹399
    expect(totals.estimatedYearlyPaise).toBe(478_800n); // ₹4,788
    expect(totals.selectedAnnualSavingsPaise).toBe(358_800n); // ₹3,588

    const detected = detectSubscriptionCandidates({
      transactions: [
        { id: "c1", localDate: "2026-02-01", transactionType: "EXPENSE", amountPaise: 29_900n, category: "Entertainment", merchantRaw: "StreamBox", accountLabel: "Card", status: "POSTED" },
        { id: "c2", localDate: "2026-03-01", transactionType: "EXPENSE", amountPaise: 29_900n, category: "Entertainment", merchantRaw: "StreamBox", accountLabel: "Card", status: "POSTED" },
        { id: "c3", localDate: "2026-04-01", transactionType: "EXPENSE", amountPaise: 29_900n, category: "Entertainment", merchantRaw: "StreamBox", accountLabel: "Card", status: "POSTED" },
        // Rent must be excluded
        { id: "r1", localDate: "2026-02-01", transactionType: "EXPENSE", amountPaise: 600_000n, category: "Rent", merchantRaw: "Landlord Rent", accountLabel: "Bank", status: "POSTED" },
        { id: "r2", localDate: "2026-03-01", transactionType: "EXPENSE", amountPaise: 600_000n, category: "Rent", merchantRaw: "Landlord Rent", accountLabel: "Bank", status: "POSTED" },
      ],
    });
    expect(detected).toHaveLength(1);
    expect(detected[0].merchantNormalized).toBe("streambox");
  });
});
