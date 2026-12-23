import { describe, it, expect } from "vitest";
import { divideRoundHalfEven } from "../../src/domain/money/money";
import {
  calculateSafeIncomePaise,
  computeCatchUpPlan,
  computeDynamicSavingRateBps,
  evaluateAffordability,
  evaluatePortfolioAffordability,
  normalizeAmountToPeriodPaise,
  projectSinkingFundTarget,
} from "../../src/domain/affordability/engine";
import {
  buildExactDailySchedule,
  calculateDynamicTarget,
  evaluateStreakAndGraceDays,
} from "../../src/domain/goals/engine";
import { buildUpiPaymentDeepLink } from "../../src/domain/goals/upiLink";
import { assertSixBalanceSeparation } from "../../src/domain/ledger/engine";
import { addBusinessDaysIst } from "../../src/domain/commitments/engine";
import { containsRawAadhaarNumber, isValidVerhoeffAadhaar } from "../../src/infrastructure/security/crypto";
import {
  buildOtpAuthUri,
  computeTotpCode,
  generateTotpSecret,
  verifyTotpCode,
} from "../../src/infrastructure/security/totp";
import { createEphemeralTestDb } from "../../src/infrastructure/db/client";
import { appendAuditLog, verifyAuditHashChain } from "../../src/infrastructure/security/audit";
import { initiateTokenizedKycSession } from "../../src/integrations/kyc";

describe("Upgraded Saving-Method Formulas", () => {
  it("normalizes DAILY, WEEKLY, MONTHLY, QUARTERLY, and YEARLY cashflows to periodDays", () => {
    expect(normalizeAmountToPeriodPaise(20_000n, "DAILY", 30)).toBe(600_000n); // ₹200/d * 30 = ₹6,000
    expect(normalizeAmountToPeriodPaise(70_000n, "WEEKLY", 30)).toBe(300_000n); // ₹700/wk * 30/7 = ₹3,000
    expect(normalizeAmountToPeriodPaise(1_200_000n, "YEARLY", 30)).toBe(98_630n); // ₹12,000/yr * 30/365 ≈ ₹986.30
    expect(normalizeAmountToPeriodPaise(300_000n, "MONTHLY", 30)).toBe(300_000n);
  });

  it("computes volatility-adjusted safe income baseline and 50% windfall boost", () => {
    const res = calculateSafeIncomePaise([800_000n, 1_200_000n, 1_600_000n], {
      latestPeriodIncomePaise: 1_800_000n,
    });
    expect(res.meanPaise).toBe(1_200_000n);
    expect(res.stdDevPaise > 0n).toBe(true);
    expect(res.safeBaselinePaise < res.meanPaise).toBe(true);
    expect(res.windfallAboveSafePaise).toBe(1_800_000n - res.safeBaselinePaise);
    expect(res.recommendedWindfallSavePaise).toBe(divideRoundHalfEven(res.windfallAboveSafePaise, 2n));
  });

  it("adjusts dynamic saving rate and emergency/goal split based on runway and volatility", () => {
    const critical = computeDynamicSavingRateBps({
      emergencyBalancePaise: 200_000n,
      monthlyEssentialExpensesPaise: 1_000_000n,
      volatilityTier: "HIGH",
    });
    expect(critical.runwayStatus).toBe("CRITICAL");
    expect(critical.recommendedRateBps).toBe(5_500n);
    expect(critical.emergencyAllocationShareBps).toBe(6_000n);

    const strong = computeDynamicSavingRateBps({
      emergencyBalancePaise: 7_000_000n,
      monthlyEssentialExpensesPaise: 1_000_000n,
      volatilityTier: "STABLE",
    });
    expect(strong.runwayStatus).toBe("STRONG");
    expect(strong.recommendedRateBps).toBe(7_500n);
    expect(strong.goalAllocationShareBps).toBe(10_000n);

    const aff = evaluateAffordability({
      goalTargetPaise: 600_000n,
      eligibleSavingsPaise: 0n,
      remainingDays: 30,
      incomePeriodPaise: 2_000_000n,
      essentialExpensesPaise: 1_000_000n,
      committedObligationsPaise: 0n,
      protectedCashFloorPaise: 0n,
      periodDays: 30,
      savingRateBasisPoints: strong.recommendedRateBps,
      allowDynamicPolicyRate: true,
    });
    expect(aff.appliedSavingRateBps).toBe(7_500n);
    expect(aff.savingCeilingPaise).toBe(750_000n);
  });

  it("prevents multi-goal double-promising with shared portfolio ceiling", () => {
    const port = evaluatePortfolioAffordability(10_000n, [
      { goalId: "g1", goalName: "Health", priorityRank: 1, remainingPaise: 70_000n, remainingDays: 10 },
      { goalId: "g2", goalName: "Bike", priorityRank: 2, remainingPaise: 70_000n, remainingDays: 10 },
    ]);
    expect(port.totalRequiredDailyPaise).toBe(14_000n);
    expect(port.isPortfolioFeasible).toBe(false);
    expect(port.portfolioGapDailyPaise).toBe(4_000n);
    expect(port.allocations[0].waterfallAllocatedDailyPaise).toBe(7_000n);
    expect(port.allocations[1].waterfallAllocatedDailyPaise).toBe(3_000n);
    const weightedTotal = port.allocations.reduce((s, a) => s + a.weightedAllocatedDailyPaise, 0n);
    expect(weightedTotal).toBe(10_000n);
  });

  it("caps missed-day catch-up spikes, handles overdue shortfall explicitly, and builds exact daily schedule", () => {
    const cu = computeCatchUpPlan(100_000n, 5, 10_000n, 12_000n);
    expect(cu.rawRequiredDailyPaise).toBe(20_000n);
    expect(cu.isSpikeCapped).toBe(true);
    expect(cu.cappedCatchUpDailyPaise).toBe(12_000n);
    expect(cu.minExtensionDays).toBe(5);

    const overdue = calculateDynamicTarget(100_000n, 40_000n, 0);
    expect(overdue.requiredDailyPaise).toBe(0n); // backwards-compatible
    expect(overdue.requiredDailyPaiseOrNull).toBeNull();
    expect(overdue.overdueShortfallPaise).toBe(60_000n);

    const sched = buildExactDailySchedule(10_003n, 7);
    expect(sched.reduce((a, b) => a + b, 0n)).toBe(10_003n);
  });

  it("projects inflation-adjusted sinking-fund contributions as projection-only", () => {
    const proj = projectSinkingFundTarget({
      nominalTargetPaise: 10_000_000n,
      days: 365,
      annualInflationPct: 6,
      annualReturnPct: 7,
    });
    expect(proj.projectionOnly).toBe(true);
    expect(proj.inflationAdjustedTargetPaise > proj.nominalTargetPaise).toBe(true);
    expect(proj.estimatedYieldEarnedPaise > 0n).toBe(true);
  });

  it("evaluates streaks with grace days safely", () => {
    const summary = evaluateStreakAndGraceDays(
      [
        { date: "2026-12-01", status: "SAVED" },
        { date: "2026-12-02", status: "MISSED" },
        { date: "2026-12-03", status: "SAVED" },
        { date: "2026-12-04", status: "PAUSED" },
        { date: "2026-12-05", status: "ABOVE_TARGET" },
      ],
      2,
    );
    expect(summary.currentStreakDays).toBe(3);
    expect(summary.graceDaysUsed).toBe(1);
    expect(summary.graceDaysRemaining).toBe(1);
  });
});

describe("Security, Compliance & Integration Improvements", () => {
  it("enforces assertSixBalanceSeparation invariant", () => {
    expect(() =>
      assertSixBalanceSeparation({
        plannedAllocationPaise: 0n,
        selfReportedSavingsPaise: 0n,
        pendingDepositPaise: 0n,
        verifiedDepositedBalancePaise: 100_000n,
        availableEmergencyBalancePaise: 80_000n,
        lockedCommitmentBalancePaise: 50_000n,
      }),
    ).toThrow(/LEDGER_SEPARATION_VIOLATION/);
  });

  it("fixes KYC redirect route, avoids +91 phone false-positives, and verifies Verhoeff Aadhaar", () => {
    const session = initiateTokenizedKycSession({
      documentType: "DIGILOCKER_TOKEN",
      verificationMethod: "DIGILOCKER",
      referenceHint: "DIGI-9182",
    });
    expect(session.redirectUrl.startsWith("/app/settings?case=")).toBe(true);

    // Valid +91 mobile number should not false-positive
    expect(containsRawAadhaarNumber("Call +919830011101 for support")).toBe(false);
    // Raw 12-digit string must still be blocked
    expect(containsRawAadhaarNumber("123456789012")).toBe(true);
    // Verhoeff check
    expect(isValidVerhoeffAadhaar("123456789012")).toBe(false);
    expect(isValidVerhoeffAadhaar("234123412346")).toBe(true);
  });

  it("builds valid UPI deep links and skips IST Indian national holidays", () => {
    const uri = buildUpiPaymentDeepLink({
      payeeVpa: "rohan@okaxis",
      payeeName: "Rohan Self Savings",
      amountPaise: 3_500n,
      transactionNote: "Daily Goal",
    });
    expect(uri.startsWith("upi://pay?")).toBe(true);
    expect(uri).toContain("am=35.00");
    expect(uri).toContain("cu=INR");

    // 2026-01-25 (Sun) + 1 IST business day must skip Republic Day (2026-01-26) -> 2026-01-27
    const nextBiz = addBusinessDaysIst(new Date("2026-01-25T06:00:00Z"), 1);
    const istIso = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(nextBiz);
    expect(istIso).toBe("2026-01-27");
  });

  it("generates and verifies RFC 6238 TOTP codes without external packages", () => {
    const secret = generateTotpSecret();
    const now = 1_700_000_000_000;
    const code = computeTotpCode(secret, now);
    expect(code).toMatch(/^\d{6}$/);
    expect(verifyTotpCode(secret, code, now)).toBe(true);
    expect(verifyTotpCode(secret, "000000" === code ? "111111" : "000000", now)).toBe(false);
    const uri = buildOtpAuthUri({ secret, accountEmail: "admin@suresavings.in" });
    expect(uri.startsWith("otpauth://totp/")).toBe(true);
  });

  it("verifies v2 audit log canonical payload hashes in PostgreSQL", async () => {
    const db = await createEphemeralTestDb();
    try {
      await db.withSystem(async (tx) => {
        await appendAuditLog(tx, {
          actorType: "SYSTEM",
          action: "IMPROVEMENT_VERIFY",
          resourceType: "SYSTEM",
          newState: { b: 2, a: 1 },
        });
        const check = await verifyAuditHashChain(tx, "primary");
        expect(check.valid).toBe(true);
        expect(check.contentVerifiedCount).toBe(1);
        expect(check.legacyLinkOnlyCount).toBe(0);
      });
    } finally {
      await db.close();
    }
  });
});
