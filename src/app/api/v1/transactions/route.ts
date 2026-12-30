import { NextRequest } from "next/server";
import { z } from "zod";
import { apiError, apiSuccess, IsoDateSchema, PaiseStringSchema, PositivePaiseStringSchema } from "@/contracts/api";
import { withUserContext } from "@/infrastructure/db/client";
import { handleRouteError, requireCustomer } from "@/infrastructure/http/routeHelpers";
import {
  getIstTodayIso,
  normalizeMerchantName,
  summarizeEffectiveTransactions,
} from "@/domain/transactions/engine";
import {
  computeAndPersistDailySuggestion,
  loadCashAndEmergencyContext,
  loadDailyMarkers,
  loadUserTransactions,
  serializeJsonSafe,
} from "@/infrastructure/finance/unifiedCashflowService";

const CreateTxSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("CREATE"),
    localDate: IsoDateSchema,
    transactionType: z.enum(["INCOME_RECEIPT", "EXPENSE", "REFUND", "SAVINGS_TRANSFER", "BILL_PAYMENT", "ADJUSTMENT"]),
    amountPaise: PositivePaiseStringSchema,
    category: z.string().min(1).max(60).default("General"),
    merchantRaw: z.string().max(120).optional(),
    accountLabel: z.string().min(1).max(60).default("Primary Bank"),
    externalReference: z.string().max(80).optional(),
    earningEntryId: z.string().uuid().optional(),
    billId: z.string().uuid().optional(),
    goalId: z.string().uuid().optional(),
    refundOfTransactionId: z.string().uuid().optional(),
    notes: z.string().max(240).optional(),
  }),
  z.object({
    action: z.literal("REVERSE"),
    transactionId: z.string().uuid(),
    reason: z.string().min(2).max(200).default("User correction"),
  }),
  z.object({
    action: z.literal("SET_OPENING_CASH"),
    unallocatedCashPaise: PaiseStringSchema,
  }),
  z.object({
    action: z.literal("MARK_DAY_STATE"),
    localDate: IsoDateSchema,
    noWorkConfirmed: z.boolean().optional(),
    zeroSpendConfirmed: z.boolean().optional(),
    recordsComplete: z.boolean().optional(),
    notes: z.string().max(200).optional(),
  }),
]);

export async function GET(req: NextRequest) {
  const auth = await requireCustomer();
  if (!auth.ok) return auth.response;

  const fromDate = req.nextUrl.searchParams.get("fromDate")?.trim() || undefined;
  const toDate = req.nextUrl.searchParams.get("toDate")?.trim() || undefined;
  const typeFilter = req.nextUrl.searchParams.get("type")?.trim() || undefined;
  const categoryFilter = req.nextUrl.searchParams.get("category")?.trim() || undefined;

  const data = await withUserContext(auth.customer.userId, async (tx) => {
    const allTxs = await loadUserTransactions(tx, auth.customer.userId);
    const cashCtx = await loadCashAndEmergencyContext(tx, auth.customer.userId, allTxs);
    const { markers, verifiedZeroDates, completeRecordDates } = await loadDailyMarkers(tx, auth.customer.userId);

    const filtered = allTxs.filter((t) => {
      if (fromDate && t.localDate < fromDate) return false;
      if (toDate && t.localDate > toDate) return false;
      if (typeFilter && t.transactionType !== typeFilter) return false;
      if (categoryFilter && t.category.toLowerCase() !== categoryFilter.toLowerCase()) return false;
      return true;
    });

    const summary = summarizeEffectiveTransactions(allTxs, { fromDate, toDate });
    return serializeJsonSafe({
      istToday: cashCtx.istToday,
      openingCashPaise: cashCtx.openingCashPaise,
      availableCashPaise: cashCtx.availableCashPaise,
      lastBalanceUpdatedAt: cashCtx.lastBalanceUpdatedAt,
      summary,
      transactions: filtered,
      dailyMarkers: markers,
      verifiedZeroDates: Array.from(verifiedZeroDates),
      completeRecordDates: Array.from(completeRecordDates),
    });
  });

  return apiSuccess(data);
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireCustomer();
    if (!auth.ok) return auth.response;
    const input = CreateTxSchema.parse(await req.json());

    const outcome = await withUserContext(auth.customer.userId, async (tx) => {
      if (input.action === "SET_OPENING_CASH") {
        await tx.query(
          `UPDATE user_profiles
           SET unallocated_cash_paise = $2, last_balance_updated_at = now(), updated_at = now()
           WHERE user_id = $1`,
          [auth.customer.userId, input.unallocatedCashPaise],
        );
        const sug = await computeAndPersistDailySuggestion(tx, auth.customer.userId, { persist: true });
        return { openingCashPaise: input.unallocatedCashPaise, suggestedDailyPaise: sug.suggestedDailyPaise.toString() };
      }

      if (input.action === "MARK_DAY_STATE") {
        const res = await tx.query<Record<string, unknown>>(
          `INSERT INTO daily_records (user_id, local_date, no_work_confirmed, zero_spend_confirmed, records_complete, notes, updated_at)
           VALUES ($1,$2,COALESCE($3,false),COALESCE($4,false),COALESCE($5,false),$6,now())
           ON CONFLICT (user_id, local_date) DO UPDATE SET
             no_work_confirmed = COALESCE($3, daily_records.no_work_confirmed),
             zero_spend_confirmed = COALESCE($4, daily_records.zero_spend_confirmed),
             records_complete = COALESCE($5, daily_records.records_complete),
             notes = COALESCE($6, daily_records.notes),
             updated_at = now()
           RETURNING local_date::TEXT, no_work_confirmed, zero_spend_confirmed, records_complete`,
          [
            auth.customer.userId,
            input.localDate,
            input.noWorkConfirmed ?? null,
            input.zeroSpendConfirmed ?? null,
            input.recordsComplete ?? null,
            input.notes ?? null,
          ],
        );
        return { dayRecord: res.rows[0] };
      }

      if (input.action === "REVERSE") {
        const origRes = await tx.query<{
          id: string;
          local_date: string;
          transaction_type: string;
          amount_paise: string;
          category: string;
          merchant_raw: string | null;
          merchant_normalized: string | null;
          account_label: string;
          status: string;
        }>(
          `SELECT id, local_date::TEXT, transaction_type, amount_paise::TEXT, category,
                  merchant_raw, merchant_normalized, account_label, status
           FROM transactions WHERE id = $1 AND user_id = $2 FOR UPDATE`,
          [input.transactionId, auth.customer.userId],
        );
        if (origRes.rows.length === 0) return { notFound: true as const };
        const orig = origRes.rows[0];
        if (orig.status === "REVERSED") return { alreadyReversed: true as const };

        await tx.query(`UPDATE transactions SET status = 'REVERSED', updated_at = now() WHERE id = $1`, [orig.id]);
        await tx.query(
          `INSERT INTO transactions (
             user_id, local_date, transaction_type, amount_paise, category, merchant_raw,
             merchant_normalized, account_label, status, reverses_transaction_id, notes
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'POSTED',$9,$10)`,
          [
            auth.customer.userId,
            orig.local_date,
            orig.transaction_type,
            orig.amount_paise,
            orig.category,
            orig.merchant_raw,
            orig.merchant_normalized,
            orig.account_label,
            orig.id,
            `Reversal: ${input.reason}`,
          ],
        );
        await computeAndPersistDailySuggestion(tx, auth.customer.userId, { persist: true });
        return { reversedId: orig.id };
      }

      // CREATE
      if (input.externalReference) {
        const dup = await tx.query(
          `SELECT id FROM transactions WHERE user_id = $1 AND external_reference = $2 AND status = 'POSTED'`,
          [auth.customer.userId, input.externalReference.trim()],
        );
        if (dup.rows.length > 0) return { duplicate: true as const };
      }

      const merchantRaw = input.merchantRaw?.trim() || null;
      const merchantNorm = normalizeMerchantName(merchantRaw || input.category);
      const ins = await tx.query<{ id: string }>(
        `INSERT INTO transactions (
           user_id, local_date, transaction_type, amount_paise, category,
           merchant_raw, merchant_normalized, account_label, status,
           external_reference, earning_entry_id, bill_id, goal_id,
           refund_of_transaction_id, notes
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'POSTED',$9,$10,$11,$12,$13,$14)
         RETURNING id`,
        [
          auth.customer.userId,
          input.localDate,
          input.transactionType,
          input.amountPaise,
          input.category.trim(),
          merchantRaw,
          merchantNorm,
          input.accountLabel.trim(),
          input.externalReference?.trim() || null,
          input.earningEntryId ?? null,
          input.billId ?? null,
          input.goalId ?? null,
          input.refundOfTransactionId ?? null,
          input.notes?.trim() || null,
        ],
      );

      // Update bill paid_amount_paise automatically if linked to a bill
      if (input.billId && input.transactionType === "BILL_PAYMENT") {
        await tx.query(
          `INSERT INTO bill_payment_matches (user_id, bill_id, transaction_id, amount_paise)
           VALUES ($1,$2,$3,$4) ON CONFLICT (bill_id, transaction_id) DO NOTHING`,
          [auth.customer.userId, input.billId, ins.rows[0].id, input.amountPaise],
        );
        await tx.query(
          `UPDATE bills_commitments
           SET paid_amount_paise = paid_amount_paise + $2, updated_at = now()
           WHERE id = $1 AND user_id = $3`,
          [input.billId, input.amountPaise, auth.customer.userId],
        );
      }

      // If this day previously had zeroSpendConfirmed, clear it automatically when an expense posts
      if (input.transactionType === "EXPENSE" || input.transactionType === "BILL_PAYMENT") {
        await tx.query(
          `UPDATE daily_records SET zero_spend_confirmed = FALSE, updated_at = now()
           WHERE user_id = $1 AND local_date = $2`,
          [auth.customer.userId, input.localDate],
        );
      }

      await tx.query(
        `UPDATE user_profiles SET last_balance_updated_at = now() WHERE user_id = $1`,
        [auth.customer.userId],
      );
      await computeAndPersistDailySuggestion(tx, auth.customer.userId, { persist: true });

      return { id: ins.rows[0].id, localDate: input.localDate, istToday: getIstTodayIso() };
    });

    if ("notFound" in outcome) return apiError("RESOURCE_NOT_FOUND", "Transaction not found.");
    if ("alreadyReversed" in outcome) return apiError("INVALID_STATE_TRANSITION", "Transaction is already reversed.");
    if ("duplicate" in outcome) return apiError("IDEMPOTENCY_CONFLICT", "Duplicate external transaction reference.");
    return apiSuccess(outcome, 201);
  } catch (err) {
    return handleRouteError(err);
  }
}
