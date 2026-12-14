import { describe, it, expect } from "vitest";
import {
  divideRoundHalfEven,
  distributeRemainderPaise,
  formatInrPaise,
  parseDecimalRupeesToPaise,
} from "../../src/domain/money/money";
import {
  buildAllocationTree,
  validateCategoryHierarchyMutation,
  validateGoalAllocation,
} from "../../src/domain/allocations/validator";
import {
  checkGoalReality,
  computeRecoveryOptions,
  evaluateAffordability,
  priorityFill,
} from "../../src/domain/affordability/engine";
import { calculateDynamicTarget, evaluateGoalTermOnFinalDate } from "../../src/domain/goals/engine";
import { validateBalancedJournal } from "../../src/domain/ledger/engine";
import {
  assertValidWithdrawalTransition,
  calculateUnlockImpactPreview,
  validateDualApprovalDistinctness,
} from "../../src/domain/commitments/engine";
import {
  assertSafeReminderRecipient,
  calculateOutstanding,
} from "../../src/domain/receivables/engine";

describe("Money Engine (INV-02 / Section 4.1)", () => {
  it("applies exact Banker's rounding (half to even)", () => {
    expect(divideRoundHalfEven(201n, 2n)).toBe(100n); // 100.5 -> 100
    expect(divideRoundHalfEven(203n, 2n)).toBe(102n); // 101.5 -> 102
    expect(divideRoundHalfEven(205n, 2n)).toBe(102n); // 102.5 -> 102
    expect(divideRoundHalfEven(207n, 2n)).toBe(104n); // 103.5 -> 104
  });

  it("throws on non-positive denominator", () => {
    expect(() => divideRoundHalfEven(100n, 0n)).toThrow();
  });

  it("preserves exact sum in remainder schedule distribution", () => {
    const dist = distributeRemainderPaise(100_003n, 7);
    expect(dist.length).toBe(7);
    expect(dist.reduce((a, b) => a + b, 0n)).toBe(100_003n);
  });

  it("formats and parses INR paise deterministically", () => {
    expect(parseDecimalRupeesToPaise("1,000.75")).toBe(100_075n);
    expect(formatInrPaise(2_500_000n)).toBe("₹25,000");
    expect(formatInrPaise(100_075n)).toBe("₹1,000.75");
  });
});

describe("Dynamic Category & Allocation Engine (Section 4.2)", () => {
  it("prevents parent-child cycles (A -> B -> C -> A)", () => {
    const cats = [
      { id: "A", goalId: "G1", parentCategoryId: null, categoryName: "Root", archivedAt: null },
      { id: "B", goalId: "G1", parentCategoryId: "A", categoryName: "Child", archivedAt: null },
      { id: "C", goalId: "G1", parentCategoryId: "B", categoryName: "Grandchild", archivedAt: null },
    ];
    const check = validateCategoryHierarchyMutation("G1", "A", "C", cats);
    expect(check.ok).toBe(false);
    if (!check.ok) expect(check.code).toBe("CYCLE_ERROR");
  });

  it("validates independent ₹25,000 family fixture without double-counting parents", () => {
    const cats = [
      { id: "hc", goalId: "G25", parentCategoryId: null, categoryName: "Healthcare", archivedAt: null },
      { id: "hc1", goalId: "G25", parentCategoryId: "hc", categoryName: "Self", archivedAt: null },
      { id: "hc2", goalId: "G25", parentCategoryId: "hc", categoryName: "Spouse", archivedAt: null },
      { id: "hc3", goalId: "G25", parentCategoryId: "hc", categoryName: "Father", archivedAt: null },
      { id: "hc4", goalId: "G25", parentCategoryId: "hc", categoryName: "Mother", archivedAt: null },
      { id: "hh", goalId: "G25", parentCategoryId: null, categoryName: "Household", archivedAt: null },
      { id: "veh", goalId: "G25", parentCategoryId: null, categoryName: "Vehicle", archivedAt: null },
      { id: "fut", goalId: "G25", parentCategoryId: null, categoryName: "Future purchase", archivedAt: null },
      { id: "oth", goalId: "G25", parentCategoryId: null, categoryName: "Other reserve", archivedAt: null },
    ];
    const leafMap = new Map<string, bigint>([
      ["hc1", 150_000n],
      ["hc2", 200_000n],
      ["hc3", 250_000n],
      ["hc4", 200_000n],
      ["hh", 1_200_000n],
      ["veh", 100_000n],
      ["fut", 200_000n],
      ["oth", 200_000n],
    ]);
    const tree = buildAllocationTree("G25", cats, leafMap);
    expect(tree.ok).toBe(true);
    if (tree.ok) {
      const res = validateGoalAllocation(2_500_000n, tree.roots);
      expect(res.status).toBe("VALID");
      expect(res.allocatedPaise).toBe(2_500_000n);
      expect(res.canActivate).toBe(true);
    }
  });
});

describe("Dynamic Target & 70% Surplus Rule (Section 4.3.11)", () => {
  it("reproduces PDF worked example exact paise output", () => {
    const res = evaluateAffordability({
      goalTargetPaise: 600_000n,
      eligibleSavingsPaise: 0n,
      remainingDays: 20,
      incomePeriodPaise: 1_200_000n,
      essentialExpensesPaise: 400_000n,
      committedObligationsPaise: 100_000n,
      protectedCashFloorPaise: 200_000n,
      periodDays: 20,
    });
    expect(res.requiredDailyPaise).toBe(30_000n); // ₹300/day
    expect(res.availableBeforeOptionalSavingsPaise).toBe(700_000n); // ₹7,000
    expect(res.availableSurplusPaise).toBe(500_000n); // ₹5,000
    expect(res.savingCeilingPaise).toBe(350_000n); // ₹3,500
    expect(res.affordableDailyPaise).toBe(17_500n); // ₹175/day
    expect(res.recommendedDailyPaise).toBe(17_500n);
    expect(res.dailyGapPaise).toBe(12_500n); // ₹125/day gap
    expect(res.feasibility).toBe("AT_RISK");
  });

  it("computes Delivery Partner Persona A (₹12,000/mo, ₹900/30d)", () => {
    const res = evaluateAffordability({
      goalTargetPaise: 90_000n,
      eligibleSavingsPaise: 0n,
      remainingDays: 30,
      incomePeriodPaise: 1_200_000n,
      essentialExpensesPaise: 850_000n,
      committedObligationsPaise: 100_000n,
      protectedCashFloorPaise: 100_000n,
      periodDays: 30,
    });
    expect(res.requiredDailyPaise).toBe(3_000n); // ₹30/day
    expect(res.affordableDailyPaise).toBe(3_500n); // ₹35/day
    expect(res.feasibility).toBe("TIGHT");
  });

  it("handles priority filling (ADV-02), reality check (ADV-03) and recovery (ADV-04)", () => {
    const filled = priorityFill(350_000n, [
      { categoryId: "c2", priorityRank: 2, remainingNeedPaise: 300_000n },
      { categoryId: "c1", priorityRank: 1, remainingNeedPaise: 200_000n },
    ]);
    expect(filled[0].categoryId).toBe("c1");
    expect(filled[0].allocatedPaise).toBe(200_000n);
    expect(filled[1].allocatedPaise).toBe(150_000n);
    expect(filled[1].unfilledPaise).toBe(150_000n);

    const reality = checkGoalReality(600_000n, 20, 17_500n);
    expect(reality.isRealisticAtCurrentPace).toBe(false);
    expect(reality.suggestedTotalDays).toBe(35);

    const rec = computeRecoveryOptions(600_000n, 20, 17_500n);
    expect(rec.length).toBe(2);
    expect(rec[1].feasibleWithinSurplus).toBe(true);
  });

  it("handles Day Y term evaluation and deadline zero safely", () => {
    const t = calculateDynamicTarget(100_000n, 40_000n, 0);
    expect(t.deadlinePassed).toBe(true);
    expect(t.requiredDailyPaise).toBe(0n);
    const ev = evaluateGoalTermOnFinalDate({
      targetPaise: 100_000n,
      eligibleProgressPaise: 40_000n,
      verifiedDepositedPaise: 20_000n,
      daysRemaining: 0,
    });
    expect(ev.outcome).toBe("SHORTFALL_REVIEW");
    expect(ev.eligibleForReleasePaise).toBe(20_000n);
  });
});

describe("Ledger, Commitments & Receivables Invariants", () => {
  it("rejects unbalanced double-entry journals", () => {
    expect(() =>
      validateBalancedJournal({
        ledgerBookId: "b1",
        bookType: "CUSTODY_MIRROR",
        currency: "INR",
        postings: [
          { accountId: "a1", accountCode: "101", ledgerBookId: "b1", side: "DEBIT", amountPaise: 50_000n, currency: "INR" },
          { accountId: "a2", accountCode: "201", ledgerBookId: "b1", side: "CREDIT", amountPaise: 49_999n, currency: "INR" },
        ],
      }),
    ).toThrow(/LEDGER_IMBALANCE/);
  });

  it("enforces dual approval distinctness & medical emergency cooling skip", () => {
    expect(() =>
      validateDualApprovalDistinctness({
        firstApproverId: "adm1",
        secondApproverId: "adm1",
        requestingUserId: "usr1",
      }),
    ).toThrow(/SAME_APPROVER/);

    assertValidWithdrawalTransition("SUBMITTED", "UNDER_REVIEW");
    expect(() => assertValidWithdrawalTransition("COMPLETED", "SUBMITTED")).toThrow();

    const preview = calculateUnlockImpactPreview({
      goalTargetPaise: 2_500_000n,
      currentProtectedVerifiedPaise: 500_000n,
      otherEligibleProgressPaise: 100_000n,
      requestedUnlockPaise: 200_000n,
      remainingDays: 20,
      coolingOffSeconds: 86400,
      isMedicalEmergency: true,
      affordableDailyPaise: 100_000n,
    });
    expect(preview.coolingOffRequiredSeconds).toBe(0);
    expect(preview.remainingProtectedPaise).toBe(300_000n);
    expect(preview.canProceed).toBe(true);
  });

  it("enforces receivable arithmetic and ADV-12 child-data protection", () => {
    const res = calculateOutstanding({
      openingOutstandingPaise: 90_000n,
      newlyDuePaise: 90_000n,
      paymentReceivedPaise: 50_000n,
      approvedAdjustmentPaise: 10_000n,
    });
    expect(res.outstandingPaise).toBe(120_000n);
    expect(res.status).toBe("PARTIALLY_PAID");

    expect(() =>
      assertSafeReminderRecipient({
        isMinorOrStudentRecord: true,
        recipientType: "ADULT_PAYER",
        consentGranted: true,
        previewApproved: true,
      }),
    ).toThrow(/CHILD_PROTECTION_VIOLATION/);
  });
});
