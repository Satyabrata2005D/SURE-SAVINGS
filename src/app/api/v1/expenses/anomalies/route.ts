import { NextRequest } from "next/server";
import { z } from "zod";
import { apiSuccess, IsoDateSchema, PaiseStringSchema } from "@/contracts/api";
import { withUserContext } from "@/infrastructure/db/client";
import { handleRouteError, requireCustomer } from "@/infrastructure/http/routeHelpers";
import { detectUnusualExpenses } from "@/domain/expenses/anomaly";
import { getIstTodayIso } from "@/domain/transactions/engine";
import {
  loadDailyMarkers,
  loadUserTransactions,
  serializeJsonSafe,
} from "@/infrastructure/finance/unifiedCashflowService";

const ReviewActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("SET_STATUS"),
    reviewDate: IsoDateSchema,
    category: z.string().min(1).max(60),
    status: z.enum(["PLANNED", "SNOOZED", "DISMISSED", "PENDING"]),
    snoozeUntil: IsoDateSchema.optional(),
    notes: z.string().max(200).optional(),
  }),
  z.object({
    action: z.literal("UPDATE_SETTINGS"),
    minValidDays: z.number().int().min(1).max(28),
    multiplierBps: z.number().int().min(10000).max(100000),
    minExcessPaise: PaiseStringSchema,
  }),
]);

export async function GET(req: NextRequest) {
  const auth = await requireCustomer();
  if (!auth.ok) return auth.response;

  const targetDate = req.nextUrl.searchParams.get("date")?.trim() || getIstTodayIso();

  const data = await withUserContext(auth.customer.userId, async (tx) => {
    const allTxs = await loadUserTransactions(tx, auth.customer.userId);
    const { verifiedZeroDates } = await loadDailyMarkers(tx, auth.customer.userId);

    const settingsRes = await tx.query<{
      min_valid_days: number;
      multiplier_bps: number;
      min_excess_paise: string;
    }>(
      `SELECT min_valid_days, multiplier_bps, min_excess_paise::TEXT
       FROM expense_detection_settings WHERE user_id = $1`,
      [auth.customer.userId],
    );
    const s = settingsRes.rows[0];
    const settings = {
      minValidDays: Number(s?.min_valid_days ?? 14),
      multiplierBps: BigInt(s?.multiplier_bps ?? 20000),
      minExcessPaise: BigInt(s?.min_excess_paise ?? "30000"),
    };

    const reviewsRes = await tx.query<{
      review_date: string;
      category: string;
      status: string;
      snooze_until: string | null;
    }>(
      `SELECT review_date::TEXT, category, status, snooze_until::TEXT
       FROM expense_anomaly_reviews WHERE user_id = $1`,
      [auth.customer.userId],
    );

    const alerts = detectUnusualExpenses({
      targetDate,
      transactions: allTxs,
      verifiedZeroDates,
      settings,
      existingReviews: reviewsRes.rows.map((r) => ({
        reviewDate: r.review_date,
        category: r.category,
        status: r.status as "PENDING" | "PLANNED" | "SNOOZED" | "DISMISSED",
        snoozeUntil: r.snooze_until,
      })),
    });

    // Include transaction lookup so tapping a bar reveals that day's entries immediately
    const txById = Object.fromEntries(allTxs.map((t) => [t.id, t]));

    return serializeJsonSafe({
      targetDate,
      settings,
      alerts,
      transactionsById: txById,
    });
  });

  return apiSuccess(data);
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireCustomer();
    if (!auth.ok) return auth.response;
    const input = ReviewActionSchema.parse(await req.json());

    const res = await withUserContext(auth.customer.userId, async (tx) => {
      if (input.action === "UPDATE_SETTINGS") {
        await tx.query(
          `INSERT INTO expense_detection_settings (user_id, min_valid_days, multiplier_bps, min_excess_paise, updated_at)
           VALUES ($1,$2,$3,$4,now())
           ON CONFLICT (user_id) DO UPDATE SET
             min_valid_days = $2, multiplier_bps = $3, min_excess_paise = $4, updated_at = now()`,
          [auth.customer.userId, input.minValidDays, input.multiplierBps, input.minExcessPaise],
        );
        return { settingsUpdated: true };
      }

      await tx.query(
        `INSERT INTO expense_anomaly_reviews (
           user_id, review_date, category, status, snooze_until, observed_paise, baseline_paise, notes, updated_at
         ) VALUES ($1,$2,$3,$4,$5,0,0,$6,now())
         ON CONFLICT (user_id, review_date, category) DO UPDATE SET
           status = $4, snooze_until = COALESCE($5, expense_anomaly_reviews.snooze_until),
           notes = COALESCE($6, expense_anomaly_reviews.notes), updated_at = now()`,
        [
          auth.customer.userId,
          input.reviewDate,
          input.category.trim(),
          input.status,
          input.snoozeUntil ?? null,
          input.notes ?? null,
        ],
      );
      return { reviewDate: input.reviewDate, category: input.category, status: input.status };
    });

    return apiSuccess(res);
  } catch (err) {
    return handleRouteError(err);
  }
}
