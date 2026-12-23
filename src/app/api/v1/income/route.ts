import { NextRequest } from "next/server";
import { z } from "zod";
import { apiError, apiSuccess, IsoDateSchema, PaiseStringSchema } from "@/contracts/api";
import { withUserContext } from "@/infrastructure/db/client";
import { loadNormalizedCustomerCashflow } from "@/infrastructure/db/cashflowQueries";
import { handleRouteError, requireCustomer } from "@/infrastructure/http/routeHelpers";
import { evaluateAffordability } from "@/domain/affordability/engine";

const CreateSourceSchema = z.object({
  type: z.literal("SOURCE"),
  sourceName: z.string().min(1).max(120),
  incomeFrequency: z.enum(["DAILY", "WEEKLY", "MONTHLY", "QUARTERLY", "YEARLY", "IRREGULAR", "CUSTOM"]),
  customFrequencyDescription: z.string().max(120).optional(),
  expectedAmountPaise: PaiseStringSchema.optional(),
  isVariable: z.boolean().default(true),
  startedOn: IsoDateSchema.optional(),
  notes: z.string().max(400).optional(),
});

const CreateEntrySchema = z.object({
  type: z.literal("ENTRY"),
  incomeSourceId: z.string().uuid(),
  amountPaise: PaiseStringSchema,
  earningDate: IsoDateSchema,
  notes: z.string().max(400).optional(),
});

const EditSourceSchema = z.object({
  type: z.literal("EDIT_SOURCE"),
  sourceId: z.string().uuid(),
  sourceName: z.string().min(1).max(120).optional(),
  incomeFrequency: z.enum(["DAILY", "WEEKLY", "MONTHLY", "QUARTERLY", "YEARLY", "IRREGULAR", "CUSTOM"]).optional(),
  expectedAmountPaise: PaiseStringSchema.nullable().optional(),
  isVariable: z.boolean().optional(),
  notes: z.string().max(400).nullable().optional(),
});

const CreateExpenseSchema = z.object({
  type: z.literal("EXPENSE"),
  expenseLabel: z.string().min(1).max(120),
  amountPaise: PaiseStringSchema,
  expenseFrequency: z.enum(["DAILY", "WEEKLY", "MONTHLY", "QUARTERLY", "YEARLY", "IRREGULAR", "CUSTOM"]).default("MONTHLY"),
  paymentDate: IsoDateSchema.optional(),
  periodStart: IsoDateSchema,
  periodEnd: IsoDateSchema,
  recurring: z.boolean().default(true),
  description: z.string().max(300).optional(),
});

const EditExpenseSchema = z.object({
  type: z.literal("EDIT_EXPENSE"),
  expenseId: z.string().uuid(),
  expenseLabel: z.string().min(1).max(120).optional(),
  amountPaise: PaiseStringSchema.optional(),
  expenseFrequency: z.enum(["DAILY", "WEEKLY", "MONTHLY", "QUARTERLY", "YEARLY", "IRREGULAR", "CUSTOM"]).optional(),
  recurring: z.boolean().optional(),
  description: z.string().max(300).nullable().optional(),
});

const ArchiveExpenseSchema = z.object({
  type: z.literal("ARCHIVE_EXPENSE"),
  expenseId: z.string().uuid(),
});

const UpdateAffordabilitySchema = z.object({
  type: z.literal("AFFORDABILITY_PROFILE"),
  committedObligationsPaise: PaiseStringSchema,
  protectedCashFloorPaise: PaiseStringSchema,
  periodDays: z.number().int().min(1).max(365).default(30),
});

const ArchiveSourceSchema = z.object({
  type: z.literal("ARCHIVE_SOURCE"),
  sourceId: z.string().uuid(),
});

const EvaluateSchema = z.object({
  type: z.literal("EVALUATE"),
  goalTargetPaise: PaiseStringSchema,
  eligibleSavingsPaise: PaiseStringSchema.default("0"),
  remainingDays: z.number().int().min(0).max(3650),
  incomePeriodPaise: PaiseStringSchema,
  essentialExpensesPaise: PaiseStringSchema,
  committedObligationsPaise: PaiseStringSchema,
  protectedCashFloorPaise: PaiseStringSchema,
  periodDays: z.number().int().min(1).max(365).default(30),
});

export async function GET() {
  const auth = await requireCustomer();
  if (!auth.ok) return auth.response;

  const data = await withUserContext(auth.customer.userId, async (tx) => {
    const sources = await tx.query<Record<string, unknown>>(
      `SELECT id, source_name, income_frequency::TEXT, custom_frequency_description,
              expected_amount_paise::TEXT, is_variable, started_on::TEXT, notes, archived_at::TEXT
       FROM income_sources
       WHERE user_id = $1 AND archived_at IS NULL
       ORDER BY created_at DESC`,
      [auth.customer.userId],
    );
    const entries = await tx.query<Record<string, unknown>>(
      `SELECT ie.id, ie.income_source_id, s.source_name, ie.amount_paise::TEXT,
              ie.earning_date::TEXT, ie.provenance, ie.notes, ie.created_at::TEXT
       FROM income_entries ie
       JOIN income_sources s ON s.id = ie.income_source_id
       WHERE ie.user_id = $1
       ORDER BY ie.earning_date DESC, ie.created_at DESC
       LIMIT 60`,
      [auth.customer.userId],
    );
    const expenses = await tx.query<Record<string, unknown>>(
      `SELECT id, expense_label, amount_paise::TEXT, expense_frequency::TEXT, payment_date::TEXT,
              period_start::TEXT, period_end::TEXT, recurring, description
       FROM essential_expense_profiles
       WHERE user_id = $1 AND archived_at IS NULL
       ORDER BY created_at DESC`,
      [auth.customer.userId],
    );
    const aff = await tx.query<{
      committed_obligations_paise: string;
      protected_cash_floor_paise: string;
      saving_rate_bps: number;
      period_days: number;
    }>(
      `SELECT committed_obligations_paise::TEXT, protected_cash_floor_paise::TEXT, saving_rate_bps, period_days
       FROM affordability_profiles
       WHERE user_id = $1`,
      [auth.customer.userId],
    );

    const cf = await loadNormalizedCustomerCashflow(tx, auth.customer.userId);
    const profile = aff.rows[0] ?? {
      committed_obligations_paise: "0",
      protected_cash_floor_paise: "0",
      saving_rate_bps: 7000,
      period_days: 30,
    };

    const summary = evaluateAffordability({
      goalTargetPaise: 0n,
      eligibleSavingsPaise: 0n,
      remainingDays: cf.periodDays,
      incomePeriodPaise: cf.periodIncomePaise,
      essentialExpensesPaise: cf.normalizedExpensesPaise,
      committedObligationsPaise: cf.committedObligationsPaise,
      protectedCashFloorPaise: cf.protectedCashFloorPaise,
      periodDays: cf.periodDays,
      savingRateBasisPoints: cf.effectiveSavingRateBps,
      allowDynamicPolicyRate: true,
    });

    return {
      sources: sources.rows,
      entries: entries.rows,
      expenses: expenses.rows,
      affordabilityProfile: profile,
      window: {
        startDate: cf.windowStartDate,
        endDate: cf.windowEndDate,
        periodDays: cf.periodDays,
      },
      safeIncome: {
        meanPaise: cf.safeIncome.meanPaise.toString(),
        stdDevPaise: cf.safeIncome.stdDevPaise.toString(),
        p25Paise: cf.safeIncome.p25Paise.toString(),
        safeBaselinePaise: cf.safeIncome.safeBaselinePaise.toString(),
        windfallAboveSafePaise: cf.safeIncome.windfallAboveSafePaise.toString(),
        recommendedWindfallSavePaise: cf.safeIncome.recommendedWindfallSavePaise.toString(),
        volatilityTier: cf.safeIncome.volatilityTier,
        volatilityRatioBps: cf.safeIncome.volatilityRatioBps.toString(),
      },
      dynamicRate: {
        recommendedRateBps: cf.dynamicRate.recommendedRateBps.toString(),
        appliedRateBps: cf.effectiveSavingRateBps.toString(),
        emergencyRunwayMonthsTenths: cf.dynamicRate.emergencyRunwayMonthsTenths,
        emergencyAllocationShareBps: cf.dynamicRate.emergencyAllocationShareBps.toString(),
        goalAllocationShareBps: cf.dynamicRate.goalAllocationShareBps.toString(),
        runwayStatus: cf.dynamicRate.runwayStatus,
        rationale: cf.dynamicRate.rationale,
      },
      totals: {
        totalIncomePaise: cf.periodIncomePaise.toString(),
        lifetimeIncomePaise: cf.lifetimeIncomePaise.toString(),
        expectedSourcesPaise: sources.rows
          .reduce((sum, r) => sum + BigInt(String(r.expected_amount_paise ?? "0")), 0n)
          .toString(),
        totalExpensesPaise: cf.normalizedExpensesPaise.toString(),
        rawExpensesPaise: cf.rawExpensesPaise.toString(),
        availableBeforeOptionalSavingsPaise: summary.availableBeforeOptionalSavingsPaise.toString(),
        availableSurplusPaise: summary.availableSurplusPaise.toString(),
        savingCeilingPaise: summary.savingCeilingPaise.toString(),
        affordableDailyPaise: summary.affordableDailyPaise.toString(),
        appliedSavingRateBps: summary.appliedSavingRateBps.toString(),
        hasIncomeInputs: sources.rows.length > 0 || entries.rows.length > 0,
        hasExpenseInputs: expenses.rows.length > 0,
      },
    };
  });

  return apiSuccess(data);
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireCustomer();
    if (!auth.ok) return auth.response;
    const body = await req.json();

    if (body.type === "EVALUATE") {
      const input = EvaluateSchema.parse(body);
      const res = evaluateAffordability({
        goalTargetPaise: BigInt(input.goalTargetPaise),
        eligibleSavingsPaise: BigInt(input.eligibleSavingsPaise),
        remainingDays: input.remainingDays,
        incomePeriodPaise: BigInt(input.incomePeriodPaise),
        essentialExpensesPaise: BigInt(input.essentialExpensesPaise),
        committedObligationsPaise: BigInt(input.committedObligationsPaise),
        protectedCashFloorPaise: BigInt(input.protectedCashFloorPaise),
        periodDays: input.periodDays,
      });
      return apiSuccess({
        remainingPaise: res.remainingPaise.toString(),
        requiredDailyPaise: res.requiredDailyPaise.toString(),
        availableBeforeOptionalSavingsPaise: res.availableBeforeOptionalSavingsPaise.toString(),
        protectedCashFloorPaise: res.protectedCashFloorPaise.toString(),
        availableSurplusPaise: res.availableSurplusPaise.toString(),
        savingCeilingPaise: res.savingCeilingPaise.toString(),
        affordableDailyPaise: res.affordableDailyPaise.toString(),
        recommendedDailyPaise: res.recommendedDailyPaise.toString(),
        dailyGapPaise: res.dailyGapPaise.toString(),
        feasibility: res.feasibility,
        calculationVersion: res.calculationVersion,
      });
    }

    if (body.type === "SOURCE") {
      const input = CreateSourceSchema.parse(body);
      const row = await withUserContext(auth.customer.userId, async (tx) => {
        const res = await tx.query<Record<string, unknown>>(
          `INSERT INTO income_sources (
             user_id, source_name, income_frequency, custom_frequency_description,
             expected_amount_paise, is_variable, started_on, notes
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
           RETURNING id, source_name, income_frequency::TEXT, expected_amount_paise::TEXT, is_variable`,
          [
            auth.customer.userId,
            input.sourceName.trim(),
            input.incomeFrequency,
            input.customFrequencyDescription ?? null,
            input.expectedAmountPaise ?? null,
            input.isVariable,
            input.startedOn ?? null,
            input.notes ?? null,
          ],
        );
        return res.rows[0];
      });
      return apiSuccess(row, 201);
    }

    if (body.type === "ENTRY") {
      const input = CreateEntrySchema.parse(body);
      const row = await withUserContext(auth.customer.userId, async (tx) => {
        const src = await tx.query(`SELECT id FROM income_sources WHERE id = $1 AND user_id = $2`, [
          input.incomeSourceId,
          auth.customer.userId,
        ]);
        if (src.rows.length === 0) throw new Error("NOT_OWNER: Income source not found");

        // Customer manual income entry is always SELF_REPORTED (INV-15)
        const res = await tx.query<Record<string, unknown>>(
          `INSERT INTO income_entries (user_id, income_source_id, amount_paise, earning_date, provenance, notes)
           VALUES ($1,$2,$3,$4,'SELF_REPORTED',$5)
           RETURNING id, income_source_id, amount_paise::TEXT, earning_date::TEXT, provenance`,
          [auth.customer.userId, input.incomeSourceId, input.amountPaise, input.earningDate, input.notes ?? null],
        );
        return res.rows[0];
      });
      return apiSuccess(row, 201);
    }

    if (body.type === "EXPENSE") {
      const input = CreateExpenseSchema.parse(body);
      const row = await withUserContext(auth.customer.userId, async (tx) => {
        const res = await tx.query<Record<string, unknown>>(
          `INSERT INTO essential_expense_profiles (
             user_id, expense_label, amount_paise, expense_frequency, payment_date,
             period_start, period_end, recurring, description, user_confirmed_at
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,now())
           RETURNING id, expense_label, amount_paise::TEXT, expense_frequency::TEXT, payment_date::TEXT, period_start::TEXT, period_end::TEXT, recurring, description`,
          [
            auth.customer.userId,
            input.expenseLabel.trim(),
            input.amountPaise,
            input.expenseFrequency,
            input.paymentDate ?? null,
            input.periodStart,
            input.periodEnd,
            input.recurring,
            input.description ?? null,
          ],
        );
        return res.rows[0];
      });
      return apiSuccess(row, 201);
    }

    if (body.type === "EDIT_SOURCE") {
      const input = EditSourceSchema.parse(body);
      const row = await withUserContext(auth.customer.userId, async (tx) => {
        const upd = await tx.query<Record<string, unknown>>(
          `UPDATE income_sources
           SET source_name = COALESCE($3, source_name),
               income_frequency = COALESCE($4, income_frequency),
               expected_amount_paise = CASE WHEN $5::text IS NULL THEN expected_amount_paise ELSE $5::bigint END,
               is_variable = COALESCE($6, is_variable),
               notes = COALESCE($7, notes)
           WHERE id = $1 AND user_id = $2 AND archived_at IS NULL
           RETURNING id, source_name, income_frequency::TEXT, expected_amount_paise::TEXT, is_variable, notes`,
          [
            input.sourceId,
            auth.customer.userId,
            input.sourceName?.trim() ?? null,
            input.incomeFrequency ?? null,
            input.expectedAmountPaise ?? null,
            input.isVariable ?? null,
            input.notes ?? null,
          ],
        );
        return upd.rows[0] ?? null;
      });
      if (!row) return apiError("RESOURCE_NOT_FOUND", "Income source not found.");
      return apiSuccess(row);
    }

    if (body.type === "EDIT_EXPENSE") {
      const input = EditExpenseSchema.parse(body);
      const row = await withUserContext(auth.customer.userId, async (tx) => {
        const upd = await tx.query<Record<string, unknown>>(
          `UPDATE essential_expense_profiles
           SET expense_label = COALESCE($3, expense_label),
               amount_paise = COALESCE($4, amount_paise),
               expense_frequency = COALESCE($5, expense_frequency),
               recurring = COALESCE($6, recurring),
               description = COALESCE($7, description)
           WHERE id = $1 AND user_id = $2 AND archived_at IS NULL
           RETURNING id, expense_label, amount_paise::TEXT, expense_frequency::TEXT, recurring, description`,
          [
            input.expenseId,
            auth.customer.userId,
            input.expenseLabel?.trim() ?? null,
            input.amountPaise ?? null,
            input.expenseFrequency ?? null,
            input.recurring ?? null,
            input.description ?? null,
          ],
        );
        return upd.rows[0] ?? null;
      });
      if (!row) return apiError("RESOURCE_NOT_FOUND", "Expense record not found.");
      return apiSuccess(row);
    }

    if (body.type === "ARCHIVE_EXPENSE") {
      const input = ArchiveExpenseSchema.parse(body);
      await withUserContext(auth.customer.userId, (tx) =>
        tx.query(`UPDATE essential_expense_profiles SET archived_at = now() WHERE id = $1 AND user_id = $2`, [
          input.expenseId,
          auth.customer.userId,
        ]),
      );
      return apiSuccess({ archived: input.expenseId });
    }

    if (body.type === "AFFORDABILITY_PROFILE") {
      const input = UpdateAffordabilitySchema.parse(body);
      const row = await withUserContext(auth.customer.userId, async (tx) => {
        const res = await tx.query<Record<string, unknown>>(
          `INSERT INTO affordability_profiles (user_id, committed_obligations_paise, protected_cash_floor_paise, saving_rate_bps, period_days)
           VALUES ($1,$2,$3,7000,$4)
           ON CONFLICT (user_id) DO UPDATE SET
             committed_obligations_paise = EXCLUDED.committed_obligations_paise,
             protected_cash_floor_paise = EXCLUDED.protected_cash_floor_paise,
             period_days = EXCLUDED.period_days,
             updated_at = now()
           RETURNING committed_obligations_paise::TEXT, protected_cash_floor_paise::TEXT, saving_rate_bps, period_days`,
          [auth.customer.userId, input.committedObligationsPaise, input.protectedCashFloorPaise, input.periodDays],
        );
        return res.rows[0];
      });
      return apiSuccess(row);
    }

    if (body.type === "ARCHIVE_SOURCE") {
      const input = ArchiveSourceSchema.parse(body);
      await withUserContext(auth.customer.userId, (tx) =>
        tx.query(`UPDATE income_sources SET archived_at = now() WHERE id = $1 AND user_id = $2`, [
          input.sourceId,
          auth.customer.userId,
        ]),
      );
      return apiSuccess({ archived: input.sourceId });
    }

    return apiError("INVALID_REQUEST", "Unsupported income action type");
  } catch (err) {
    return handleRouteError(err);
  }
}
