import { NextRequest } from "next/server";
import { z } from "zod";
import { apiSuccess, IsoDateSchema, PositivePaiseStringSchema } from "@/contracts/api";
import { withUserContext } from "@/infrastructure/db/client";
import { handleRouteError, requireCustomer } from "@/infrastructure/http/routeHelpers";
import {
  computeSubscriptionTotals,
  detectSubscriptionCandidates,
  type SubscriptionFrequency,
  type SubscriptionRecord,
  type SubscriptionStatus,
} from "@/domain/subscriptions/detector";
import { normalizeMerchantName } from "@/domain/transactions/engine";
import { loadUserTransactions, serializeJsonSafe } from "@/infrastructure/finance/unifiedCashflowService";

const SubActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("CREATE"),
    displayName: z.string().min(1).max(100),
    chargeAmountPaise: PositivePaiseStringSchema,
    frequency: z.enum(["WEEKLY", "MONTHLY", "QUARTERLY", "YEARLY"]),
    nextRenewalDate: IsoDateSchema.optional(),
    status: z.enum(["SUGGESTED", "CONFIRMED", "KEEP", "REVIEW_LATER", "REJECTED"]).default("CONFIRMED"),
    cancellationSteps: z.string().max(400).optional(),
    linkedBillId: z.string().uuid().optional(),
  }),
  z.object({
    action: z.literal("UPDATE"),
    subscriptionId: z.string().uuid(),
    status: z.enum(["SUGGESTED", "CONFIRMED", "KEEP", "REVIEW_LATER", "REJECTED"]).optional(),
    selectedForSavings: z.boolean().optional(),
    usageFlag: z.enum(["NORMAL", "RARELY_USED"]).optional(),
    reminderDaysBefore: z.number().int().min(0).max(30).nullable().optional(),
    cancellationSteps: z.string().max(400).optional(),
  }),
]);

export async function GET() {
  const auth = await requireCustomer();
  if (!auth.ok) return auth.response;

  const data = await withUserContext(auth.customer.userId, async (tx) => {
    const allTxs = await loadUserTransactions(tx, auth.customer.userId);
    const rowsRes = await tx.query<{
      id: string;
      merchant_normalized: string;
      display_name: string;
      charge_amount_paise: string;
      frequency: string;
      next_renewal_date: string | null;
      status: string;
      selected_for_savings: boolean;
      usage_flag: string;
      price_hike_from_paise: string | null;
      overlap_group: string | null;
      linked_bill_id: string | null;
      cancellation_steps: string | null;
      reminder_days_before: number | null;
      transaction_ids: string[];
    }>(
      `SELECT id, merchant_normalized, display_name, charge_amount_paise::TEXT, frequency,
              next_renewal_date::TEXT, status, selected_for_savings, usage_flag,
              price_hike_from_paise::TEXT, overlap_group, linked_bill_id,
              cancellation_steps, reminder_days_before, transaction_ids
       FROM subscriptions WHERE user_id = $1
       ORDER BY COALESCE(next_renewal_date, '2999-12-31') ASC`,
      [auth.customer.userId],
    );

    const existing: SubscriptionRecord[] = rowsRes.rows.map((r) => {
      const reasons: string[] = [];
      if (r.price_hike_from_paise) reasons.push("Price hike detected");
      if (r.usage_flag === "RARELY_USED") reasons.push("Marked rarely used by you");
      if (r.overlap_group) reasons.push(`Possible overlap (${r.overlap_group})`);
      if (reasons.length === 0) reasons.push(r.status === "SUGGESTED" ? "Suggested recurring charge" : "Confirmed subscription");

      return {
        id: r.id,
        merchantNormalized: r.merchant_normalized,
        displayName: r.display_name,
        chargeAmountPaise: BigInt(r.charge_amount_paise),
        frequency: r.frequency as SubscriptionFrequency,
        nextRenewalDate: r.next_renewal_date,
        status: r.status as SubscriptionStatus,
        selectedForSavings: r.selected_for_savings,
        usageFlag: r.usage_flag === "RARELY_USED" ? "RARELY_USED" : "NORMAL",
        priceHikeFromPaise: r.price_hike_from_paise ? BigInt(r.price_hike_from_paise) : null,
        overlapGroup: r.overlap_group,
        linkedBillId: r.linked_bill_id,
        cancellationSteps: r.cancellation_steps,
        reminderDaysBefore: r.reminder_days_before,
        transactionIds: Array.isArray(r.transaction_ids) ? r.transaction_ids : [],
        reviewReasons: reasons,
      };
    });

    // Auto-persist newly detected recurring candidates (non-rejected) as SUGGESTED
    const candidates = detectSubscriptionCandidates({ transactions: allTxs, existingSubscriptions: existing });
    const existingKeys = new Set(existing.map((e) => `${e.merchantNormalized}|${e.frequency}`));
    const newlyInserted: SubscriptionRecord[] = [];
    for (const c of candidates) {
      if (existingKeys.has(`${c.merchantNormalized}|${c.frequency}`)) continue;
      const ins = await tx.query<{ id: string }>(
        `INSERT INTO subscriptions (
           user_id, merchant_normalized, display_name, charge_amount_paise, frequency,
           next_renewal_date, status, price_hike_from_paise, overlap_group, transaction_ids
         ) VALUES ($1,$2,$3,$4,$5,$6,'SUGGESTED',$7,$8,$9::jsonb)
         ON CONFLICT (user_id, merchant_normalized, frequency) DO NOTHING
         RETURNING id`,
        [
          auth.customer.userId,
          c.merchantNormalized,
          c.displayName,
          c.chargeAmountPaise.toString(),
          c.frequency,
          c.nextRenewalDate,
          c.priceHikeFromPaise ? c.priceHikeFromPaise.toString() : null,
          c.overlapGroup,
          JSON.stringify(c.transactionIds),
        ],
      );
      if (ins.rows[0]) {
        newlyInserted.push({
          id: ins.rows[0].id,
          merchantNormalized: c.merchantNormalized,
          displayName: c.displayName,
          chargeAmountPaise: c.chargeAmountPaise,
          frequency: c.frequency,
          nextRenewalDate: c.nextRenewalDate,
          status: "SUGGESTED",
          selectedForSavings: false,
          usageFlag: "NORMAL",
          priceHikeFromPaise: c.priceHikeFromPaise,
          overlapGroup: c.overlapGroup,
          transactionIds: c.transactionIds,
          reviewReasons: c.reviewReasons,
        });
      }
    }

    const allSubs = [...existing, ...newlyInserted];
    const totals = computeSubscriptionTotals(allSubs);

    return serializeJsonSafe({
      totals,
      subscriptions: allSubs,
    });
  });

  return apiSuccess(data);
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireCustomer();
    if (!auth.ok) return auth.response;
    const input = SubActionSchema.parse(await req.json());

    const outcome = await withUserContext(auth.customer.userId, async (tx) => {
      if (input.action === "CREATE") {
        const norm = normalizeMerchantName(input.displayName);
        const res = await tx.query<{ id: string }>(
          `INSERT INTO subscriptions (
             user_id, merchant_normalized, display_name, charge_amount_paise, frequency,
             next_renewal_date, status, cancellation_steps, linked_bill_id
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
           ON CONFLICT (user_id, merchant_normalized, frequency) DO UPDATE SET
             display_name = $3, charge_amount_paise = $4, next_renewal_date = COALESCE($6, subscriptions.next_renewal_date),
             status = $7, cancellation_steps = COALESCE($8, subscriptions.cancellation_steps), updated_at = now()
           RETURNING id`,
          [
            auth.customer.userId,
            norm,
            input.displayName.trim(),
            input.chargeAmountPaise,
            input.frequency,
            input.nextRenewalDate ?? null,
            input.status,
            input.cancellationSteps ?? null,
            input.linkedBillId ?? null,
          ],
        );
        return { id: res.rows[0].id };
      }

      await tx.query(
        `UPDATE subscriptions
         SET status = COALESCE($3, status),
             selected_for_savings = COALESCE($4, selected_for_savings),
             usage_flag = COALESCE($5, usage_flag),
             reminder_days_before = CASE WHEN $6::boolean THEN $7 ELSE reminder_days_before END,
             cancellation_steps = COALESCE($8, cancellation_steps),
             updated_at = now()
         WHERE id = $1 AND user_id = $2`,
        [
          input.subscriptionId,
          auth.customer.userId,
          input.status ?? null,
          input.selectedForSavings ?? null,
          input.usageFlag ?? null,
          input.reminderDaysBefore !== undefined,
          input.reminderDaysBefore ?? null,
          input.cancellationSteps ?? null,
        ],
      );
      // Clear selected_for_savings if rejected as "Not a subscription"
      if (input.status === "REJECTED") {
        await tx.query(
          `UPDATE subscriptions SET selected_for_savings = FALSE WHERE id = $1 AND user_id = $2`,
          [input.subscriptionId, auth.customer.userId],
        );
      }
      return { updated: input.subscriptionId };
    });

    return apiSuccess(outcome, 201);
  } catch (err) {
    return handleRouteError(err);
  }
}
