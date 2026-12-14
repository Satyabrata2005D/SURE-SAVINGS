import { NextRequest } from "next/server";
import { z } from "zod";
import { apiSuccess, PaiseStringSchema } from "@/contracts/api";
import { handleRouteError, requireCustomer } from "@/infrastructure/http/routeHelpers";
import { checkGoalReality, computeRecoveryOptions, evaluateAffordability } from "@/domain/affordability/engine";

const WhatIfSchema = z.object({
  goalTargetPaise: PaiseStringSchema,
  eligibleSavingsPaise: PaiseStringSchema,
  remainingDays: z.number().int().min(0).max(3650),
  incomePeriodPaise: PaiseStringSchema,
  essentialExpensesPaise: PaiseStringSchema,
  committedObligationsPaise: PaiseStringSchema,
  protectedCashFloorPaise: PaiseStringSchema,
  periodDays: z.number().int().min(1).max(365).default(30),
});

/**
 * Section 4.3.9 / 6.3.5: Non-mutating What-If & Goal Reality Check Simulator.
 */
export async function POST(req: NextRequest) {
  try {
    const auth = await requireCustomer();
    if (!auth.ok) return auth.response;
    const input = WhatIfSchema.parse(await req.json());

    const aff = evaluateAffordability({
      goalTargetPaise: BigInt(input.goalTargetPaise),
      eligibleSavingsPaise: BigInt(input.eligibleSavingsPaise),
      remainingDays: input.remainingDays,
      incomePeriodPaise: BigInt(input.incomePeriodPaise),
      essentialExpensesPaise: BigInt(input.essentialExpensesPaise),
      committedObligationsPaise: BigInt(input.committedObligationsPaise),
      protectedCashFloorPaise: BigInt(input.protectedCashFloorPaise),
      periodDays: input.periodDays,
    });

    const reality = checkGoalReality(aff.remainingPaise, input.remainingDays, aff.affordableDailyPaise);
    const recovery = computeRecoveryOptions(aff.remainingPaise, input.remainingDays, aff.affordableDailyPaise);

    return apiSuccess({
      simulatedOnly: true,
      note: "What-if simulation does not modify your active goal or ledger.",
      affordability: {
        remainingPaise: aff.remainingPaise.toString(),
        requiredDailyPaise: aff.requiredDailyPaise.toString(),
        availableSurplusPaise: aff.availableSurplusPaise.toString(),
        savingCeilingPaise: aff.savingCeilingPaise.toString(),
        affordableDailyPaise: aff.affordableDailyPaise.toString(),
        recommendedDailyPaise: aff.recommendedDailyPaise.toString(),
        dailyGapPaise: aff.dailyGapPaise.toString(),
        feasibility: aff.feasibility,
      },
      realityCheck: {
        ...reality,
        requiredDailyPaise: reality.requiredDailyPaise.toString(),
        affordableDailyPaise: reality.affordableDailyPaise.toString(),
        dailyGapPaise: reality.dailyGapPaise.toString(),
      },
      recoveryOptions: recovery.map((r) => ({
        ...r,
        proposedDailyPaise: r.proposedDailyPaise.toString(),
        affordableDailyPaise: r.affordableDailyPaise.toString(),
        remainingDailyGapPaise: r.remainingDailyGapPaise.toString(),
      })),
    });
  } catch (err) {
    return handleRouteError(err);
  }
}
