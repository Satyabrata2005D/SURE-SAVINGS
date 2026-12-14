import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { distributeRemainderPaise, divideRoundHalfEven } from "../../src/domain/money/money";
import { calculateDynamicTarget } from "../../src/domain/goals/engine";
import { evaluateAffordability, priorityFill } from "../../src/domain/affordability/engine";
import { calculateOutstanding } from "../../src/domain/receivables/engine";
import { validateBalancedJournal } from "../../src/domain/ledger/engine";

describe("Property-Based Mathematical Invariants (Section 10.4)", () => {
  it("preserves exact sum across all positive remainder schedule distributions", () => {
    fc.assert(
      fc.property(
        fc.bigInt({ min: 0n, max: 10_000_000_000n }),
        fc.integer({ min: 1, max: 730 }),
        (remaining, days) => {
          const schedule = distributeRemainderPaise(remaining, days);
          const total = schedule.reduce((a, b) => a + b, 0n);
          expect(total).toBe(remaining);
          expect(schedule.every((v) => v >= 0n)).toBe(true);
        },
      ),
      { numRuns: 2000 },
    );
  });

  it("preserves receivable balance formula O + D - P - A >= 0", () => {
    fc.assert(
      fc.property(
        fc.bigInt({ min: 0n, max: 1_000_000_000n }),
        fc.bigInt({ min: 0n, max: 1_000_000_000n }),
        (opening, due) => {
          const total = opening + due;
          const paid = total / 3n;
          const adjustment = total / 5n;
          const result = calculateOutstanding({
            openingOutstandingPaise: opening,
            newlyDuePaise: due,
            paymentReceivedPaise: paid,
            approvedAdjustmentPaise: adjustment,
          });
          expect(result.outstandingPaise).toBe(total - paid - adjustment);
          expect(result.outstandingPaise >= 0n).toBe(true);
        },
      ),
      { numRuns: 5000 },
    );
  });

  it("ensures dynamic target is non-negative and zero when remaining == 0", () => {
    fc.assert(
      fc.property(
        fc.bigInt({ min: 0n, max: 5_000_000_000n }),
        fc.bigInt({ min: 0n, max: 5_000_000_000n }),
        fc.integer({ min: 0, max: 1000 }),
        (target, saved, days) => {
          const res = calculateDynamicTarget(target, saved, days);
          expect(res.requiredDailyPaise >= 0n).toBe(true);
          if (saved >= target) {
            expect(res.remainingPaise).toBe(0n);
            expect(res.requiredDailyPaise).toBe(0n);
            expect(res.completed).toBe(true);
          }
        },
      ),
      { numRuns: 2000 },
    );
  });

  it("ensures recommended daily saving never exceeds affordable ceiling", () => {
    fc.assert(
      fc.property(
        fc.bigInt({ min: 0n, max: 50_000_000n }),
        fc.bigInt({ min: 0n, max: 50_000_000n }),
        fc.bigInt({ min: 0n, max: 50_000_000n }),
        fc.bigInt({ min: 0n, max: 10_000_000n }),
        fc.bigInt({ min: 0n, max: 10_000_000n }),
        fc.integer({ min: 1, max: 180 }),
        (target, saved, income, expenses, floor, days) => {
          const res = evaluateAffordability({
            goalTargetPaise: target,
            eligibleSavingsPaise: saved,
            remainingDays: days,
            incomePeriodPaise: income,
            essentialExpensesPaise: expenses,
            committedObligationsPaise: 0n,
            protectedCashFloorPaise: floor,
            periodDays: days,
          });
          expect(res.recommendedDailyPaise <= res.affordableDailyPaise).toBe(true);
          expect(res.recommendedDailyPaise <= res.requiredDailyPaise).toBe(true);
          expect(res.dailyGapPaise >= 0n).toBe(true);
        },
      ),
      { numRuns: 2000 },
    );
  });

  it("ensures priority fill never exceeds available funds or category needs", () => {
    fc.assert(
      fc.property(
        fc.bigInt({ min: 0n, max: 10_000_000n }),
        fc.array(fc.bigInt({ min: 0n, max: 3_000_000n }), { minLength: 1, maxLength: 10 }),
        (available, needs) => {
          const cats = needs.map((n, i) => ({
            categoryId: `cat-${i}`,
            priorityRank: i + 1,
            remainingNeedPaise: n,
          }));
          const out = priorityFill(available, cats);
          const sumAllocated = out.reduce((a, b) => a + b.allocatedPaise, 0n);
          expect(sumAllocated <= available).toBe(true);
          for (let i = 0; i < out.length; i++) {
            expect(out[i].allocatedPaise <= cats[i].remainingNeedPaise).toBe(true);
            expect(out[i].allocatedPaise + out[i].unfilledPaise).toBe(cats[i].remainingNeedPaise);
          }
        },
      ),
      { numRuns: 2000 },
    );
  });

  it("validates balanced ledger postings for arbitrary positive amounts", () => {
    fc.assert(
      fc.property(
        fc.array(fc.bigInt({ min: 1n, max: 50_000_000n }), { minLength: 1, maxLength: 5 }),
        (amounts) => {
          const total = amounts.reduce((a, b) => a + b, 0n);
          const postings = [
            ...amounts.map((amt, idx) => ({
              accountId: `dr-${idx}`,
              accountCode: `10${idx}`,
              ledgerBookId: "book-1",
              side: "DEBIT" as const,
              amountPaise: amt,
              currency: "INR" as const,
            })),
            {
              accountId: "cr-0",
              accountCode: "200",
              ledgerBookId: "book-1",
              side: "CREDIT" as const,
              amountPaise: total,
              currency: "INR" as const,
            },
          ];
          const res = validateBalancedJournal({
            ledgerBookId: "book-1",
            bookType: "CUSTODY_MIRROR",
            currency: "INR",
            postings,
          });
          expect(res.debitTotalPaise).toBe(res.creditTotalPaise);
        },
      ),
      { numRuns: 1000 },
    );
  });
});
