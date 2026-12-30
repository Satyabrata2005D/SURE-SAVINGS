import { NextRequest } from "next/server";
import { z } from "zod";
import { apiSuccess, PaiseStringSchema } from "@/contracts/api";
import { withUserContext } from "@/infrastructure/db/client";
import { handleRouteError, requireCustomer } from "@/infrastructure/http/routeHelpers";
import { computeAndPersistDailySuggestion, serializeJsonSafe } from "@/infrastructure/finance/unifiedCashflowService";

const UpdatePeriodSchema = z.object({
  planningPeriodDays: z.number().int().min(1).max(90),
  planningBufferPaise: PaiseStringSchema.optional(),
});

export async function GET() {
  const auth = await requireCustomer();
  if (!auth.ok) return auth.response;

  const data = await withUserContext(auth.customer.userId, async (tx) => {
    const current = await computeAndPersistDailySuggestion(tx, auth.customer.userId, { persist: true });
    const historyRes = await tx.query<Record<string, unknown>>(
      `SELECT id, suggestion_date::TEXT, revision, planning_period_days, period_end_date::TEXT,
              days_remaining_incl_today, available_cash_paise::TEXT, protected_essentials_paise::TEXT,
              unpaid_commitments_paise::TEXT, buffer_paise::TEXT, unallocated_remainder_paise::TEXT,
              suggested_daily_paise::TEXT, inputs_json, assumptions_json, created_at::TEXT
       FROM daily_savings_suggestions
       WHERE user_id = $1
       ORDER BY suggestion_date DESC, revision DESC
       LIMIT 30`,
      [auth.customer.userId],
    );

    return serializeJsonSafe({
      current,
      history: historyRes.rows,
    });
  });

  return apiSuccess(data);
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireCustomer();
    if (!auth.ok) return auth.response;
    const input = UpdatePeriodSchema.parse(await req.json());

    const data = await withUserContext(auth.customer.userId, async (tx) => {
      await tx.query(
        `UPDATE user_profiles
         SET planning_period_days = $2,
             planning_buffer_paise = COALESCE($3, planning_buffer_paise),
             updated_at = now()
         WHERE user_id = $1`,
        [auth.customer.userId, input.planningPeriodDays, input.planningBufferPaise ?? null],
      );
      const current = await computeAndPersistDailySuggestion(tx, auth.customer.userId, {
        persist: true,
        planningPeriodDays: input.planningPeriodDays,
        bufferPaise: input.planningBufferPaise !== undefined ? BigInt(input.planningBufferPaise) : undefined,
      });
      return serializeJsonSafe({ current });
    });

    return apiSuccess(data);
  } catch (err) {
    return handleRouteError(err);
  }
}
