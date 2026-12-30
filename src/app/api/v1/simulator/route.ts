import { NextRequest } from "next/server";
import { z } from "zod";
import { apiSuccess, IsoDateSchema, PaiseStringSchema } from "@/contracts/api";
import { withUserContext } from "@/infrastructure/db/client";
import { handleRouteError, requireCustomer } from "@/infrastructure/http/routeHelpers";
import { runWhatIfSimulation } from "@/domain/simulator/engine";
import { summarizeDailyEarnings } from "@/domain/earnings/engine";
import { addIsoDays, getIstTodayIso } from "@/domain/transactions/engine";
import {
  loadBillsAsCommitments,
  loadCashAndEmergencyContext,
  loadDailyMarkers,
  loadEarningsRecords,
  loadExpectedClientReceipts,
  loadShieldStatus,
  loadUserTransactions,
  serializeJsonSafe,
} from "@/infrastructure/finance/unifiedCashflowService";

const SimulatorRequestSchema = z.object({
  startDate: IsoDateSchema.optional(),
  horizonDays: z.number().int().min(7).max(180).default(30),
  incomeDropPercent: z.number().min(0).max(100).optional(),
  incomeDropStartDate: IsoDateSchema.optional(),
  incomeDropDays: z.number().int().min(0).max(180).optional(),
  extraDailySavingPaise: PaiseStringSchema.optional(),
  extraDailySavingStartDate: IsoDateSchema.optional(),
  extraDailySavingDays: z.number().int().min(0).max(180).optional(),
  targetGoalId: z.string().uuid().nullable().optional(),
  oneTimeExpensePaise: PaiseStringSchema.optional(),
  oneTimeExpenseDate: IsoDateSchema.optional(),
  oneTimeExpenseLabel: z.string().max(100).optional(),
  noWorkDays: z.number().int().min(0).max(180).optional(),
  noWorkStartDate: IsoDateSchema.optional(),
  // Optional baseline overrides for hypothetical exploration without changing real DB records
  overrideAvailableCashPaise: PaiseStringSchema.optional(),
  overrideDailyEarningPaise: PaiseStringSchema.optional(),
  overrideDailyEssentialPaise: PaiseStringSchema.optional(),
});

export async function POST(req: NextRequest) {
  try {
    const auth = await requireCustomer();
    if (!auth.ok) return auth.response;
    const input = SimulatorRequestSchema.parse(await req.json());

    const data = await withUserContext(auth.customer.userId, async (tx) => {
      const istToday = getIstTodayIso();
      const startDate = input.startDate ?? istToday;
      const allTxs = await loadUserTransactions(tx, auth.customer.userId);
      const cashCtx = await loadCashAndEmergencyContext(tx, auth.customer.userId, allTxs);
      const bills = await loadBillsAsCommitments(tx, auth.customer.userId);
      const expectedReceipts = await loadExpectedClientReceipts(tx, auth.customer.userId);
      const { shield } = await loadShieldStatus(tx, auth.customer.userId, cashCtx);
      const earnings = await loadEarningsRecords(tx, auth.customer.userId, allTxs);
      const { markers } = await loadDailyMarkers(tx, auth.customer.userId);

      const earnSummary = summarizeDailyEarnings({
        earnings,
        dailyMarkers: markers,
        fromDate: addIsoDays(istToday, -29),
        toDate: istToday,
      });

      const goalsRes = await tx.query<{
        id: string;
        goal_name: string;
        target_amount_paise: string;
        saved_paise: string;
      }>(
        `SELECT sg.id, sg.goal_name, sg.target_amount_paise::TEXT,
                COALESCE((
                  SELECT SUM(amount_paise) FROM savings_calendar_entries sce
                  WHERE sce.goal_id = sg.id
                    AND ((sce.entry_type='SELF_REPORTED' AND sce.entry_status='RECORDED')
                      OR (sce.entry_type='PARTNER_VERIFIED' AND sce.entry_status='VERIFIED'))
                ), 0)::TEXT AS saved_paise
         FROM savings_goals sg
         WHERE sg.user_id = $1 AND sg.archived_at IS NULL AND sg.status IN ('ACTIVE','DRAFT','EXTENDED')
         ORDER BY COALESCE(sg.priority_rank, 999) ASC`,
        [auth.customer.userId],
      );

      const baseline = {
        startDate,
        horizonDays: input.horizonDays,
        availableCashPaise:
          input.overrideAvailableCashPaise !== undefined
            ? BigInt(input.overrideAvailableCashPaise)
            : cashCtx.availableCashPaise,
        emergencyReservePaise: cashCtx.accessibleEmergencyReservePaise,
        dailyEssentialExpensePaise:
          input.overrideDailyEssentialPaise !== undefined
            ? BigInt(input.overrideDailyEssentialPaise)
            : shield.status === "READY"
              ? shield.dailyEssentialsPaise
              : 0n,
        expectedDailyEarningPaise:
          input.overrideDailyEarningPaise !== undefined
            ? BigInt(input.overrideDailyEarningPaise)
            : earnSummary.averagePerRecordedWorkdayPaise ?? 0n,
        bills: bills
          .filter((b) => b.confirmed && b.expectedAmountPaise > b.paidAmountPaise)
          .map((b) => ({
            id: b.id,
            title: b.title,
            dueDate: b.dueDate,
            unpaidAmountPaise: b.expectedAmountPaise - b.paidAmountPaise,
          })),
        scheduledReceipts: expectedReceipts.map((r) => ({
          id: r.id,
          label: r.label,
          expectedDate: r.expectedReceiptDate,
          amountPaise: r.amountPaise,
          isPreviouslyEarned: true,
        })),
        goals: goalsRes.rows.map((g) => ({
          id: g.id,
          name: g.goal_name,
          currentSavedPaise: BigInt(g.saved_paise),
          targetPaise: BigInt(g.target_amount_paise),
          plannedDailyContributionPaise: 0n,
        })),
      };

      const result = runWhatIfSimulation(baseline, {
        incomeDropPercent: input.incomeDropPercent,
        incomeDropStartDate: input.incomeDropStartDate,
        incomeDropDays: input.incomeDropDays,
        extraDailySavingPaise: input.extraDailySavingPaise ? BigInt(input.extraDailySavingPaise) : 0n,
        extraDailySavingStartDate: input.extraDailySavingStartDate,
        extraDailySavingDays: input.extraDailySavingDays,
        targetGoalId: input.targetGoalId,
        oneTimeExpensePaise: input.oneTimeExpensePaise ? BigInt(input.oneTimeExpensePaise) : 0n,
        oneTimeExpenseDate: input.oneTimeExpenseDate,
        oneTimeExpenseLabel: input.oneTimeExpenseLabel,
        noWorkDays: input.noWorkDays,
        noWorkStartDate: input.noWorkStartDate,
      });

      return serializeJsonSafe({
        simulatedOnly: true,
        baseline: {
          startDate: baseline.startDate,
          horizonDays: baseline.horizonDays,
          availableCashPaise: baseline.availableCashPaise,
          emergencyReservePaise: baseline.emergencyReservePaise,
          dailyEssentialExpensePaise: baseline.dailyEssentialExpensePaise,
          expectedDailyEarningPaise: baseline.expectedDailyEarningPaise,
          goals: baseline.goals,
        },
        result,
      });
    });

    return apiSuccess(data);
  } catch (err) {
    return handleRouteError(err);
  }
}
