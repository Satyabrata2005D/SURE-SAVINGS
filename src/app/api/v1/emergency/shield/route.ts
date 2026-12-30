import { NextRequest } from "next/server";
import { z } from "zod";
import { apiSuccess, PaiseStringSchema } from "@/contracts/api";
import { withUserContext } from "@/infrastructure/db/client";
import { handleRouteError, requireCustomer } from "@/infrastructure/http/routeHelpers";
import {
  computeAndPersistDailySuggestion,
  loadCashAndEmergencyContext,
  loadShieldStatus,
  serializeJsonSafe,
} from "@/infrastructure/finance/unifiedCashflowService";

const UpdateShieldSchema = z.object({
  coverageMonthsTenths: z.number().int().min(5).max(120).default(20),
  alertThresholdDays: z.number().int().min(1).max(365).default(15),
  sourceMode: z.enum(["MANUAL_BUDGET", "COMPLETE_MONTHS_AVG"]).default("MANUAL_BUDGET"),
  selectedMonths: z.array(z.string().regex(/^\d{4}-\d{2}$/)).default([]),
  budgetRows: z.object({
    housingPaise: PaiseStringSchema.default("0"),
    groceriesPaise: PaiseStringSchema.default("0"),
    utilitiesPaise: PaiseStringSchema.default("0"),
    transportPaise: PaiseStringSchema.default("0"),
    medicinesPaise: PaiseStringSchema.default("0"),
    otherPaise: PaiseStringSchema.default("0"),
  }),
});

export async function GET() {
  const auth = await requireCustomer();
  if (!auth.ok) return auth.response;

  const data = await withUserContext(auth.customer.userId, async (tx) => {
    const cashCtx = await loadCashAndEmergencyContext(tx, auth.customer.userId);
    const result = await loadShieldStatus(tx, auth.customer.userId, cashCtx);
    // Sync alert_active transition one-shot
    if (result.shield.alertJustTriggered || result.shield.alertJustCleared) {
      await tx.query(
        `INSERT INTO emergency_shield_config (user_id, alert_active, alert_triggered_at, updated_at)
         VALUES ($1,$2,$3,now())
         ON CONFLICT (user_id) DO UPDATE SET
           alert_active = $2,
           alert_triggered_at = CASE WHEN $2 THEN COALESCE(emergency_shield_config.alert_triggered_at, now()) ELSE NULL END,
           updated_at = now()`,
        [
          auth.customer.userId,
          result.shield.alertActive,
          result.shield.alertActive ? new Date().toISOString() : null,
        ],
      );
    }
    return serializeJsonSafe(result);
  });

  return apiSuccess(data);
}

export async function PUT(req: NextRequest) {
  try {
    const auth = await requireCustomer();
    if (!auth.ok) return auth.response;
    const input = UpdateShieldSchema.parse(await req.json());

    const data = await withUserContext(auth.customer.userId, async (tx) => {
      await tx.query(
        `INSERT INTO emergency_shield_config (
           user_id, coverage_months_tenths, alert_threshold_days, source_mode,
           selected_months, monthly_budget_rows, essentials_confirmed_at, updated_at
         ) VALUES ($1,$2,$3,$4,$5::jsonb,$6::jsonb,now(),now())
         ON CONFLICT (user_id) DO UPDATE SET
           coverage_months_tenths = $2,
           alert_threshold_days = $3,
           source_mode = $4,
           selected_months = $5::jsonb,
           monthly_budget_rows = $6::jsonb,
           essentials_confirmed_at = now(),
           updated_at = now()`,
        [
          auth.customer.userId,
          input.coverageMonthsTenths,
          input.alertThresholdDays,
          input.sourceMode,
          JSON.stringify(input.selectedMonths),
          JSON.stringify(input.budgetRows),
        ],
      );

      const cashCtx = await loadCashAndEmergencyContext(tx, auth.customer.userId);
      const result = await loadShieldStatus(tx, auth.customer.userId, cashCtx);
      await tx.query(
        `UPDATE emergency_shield_config
         SET alert_active = $2,
             alert_triggered_at = CASE WHEN $2 THEN COALESCE(alert_triggered_at, now()) ELSE NULL END
         WHERE user_id = $1`,
        [auth.customer.userId, result.shield.alertActive],
      );
      await computeAndPersistDailySuggestion(tx, auth.customer.userId, { persist: true });
      return serializeJsonSafe(result);
    });

    return apiSuccess(data);
  } catch (err) {
    return handleRouteError(err);
  }
}
