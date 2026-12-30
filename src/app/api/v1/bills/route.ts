import { NextRequest } from "next/server";
import { z } from "zod";
import { apiError, apiSuccess, IsoDateSchema, PaiseStringSchema, PositivePaiseStringSchema } from "@/contracts/api";
import { withUserContext } from "@/infrastructure/db/client";
import { handleRouteError, requireCustomer } from "@/infrastructure/http/routeHelpers";
import { detectRecurringBillSuggestions, forecastBillsCoverage } from "@/domain/bills/engine";
import { addIsoDays, normalizeMerchantName } from "@/domain/transactions/engine";
import {
  computeAndPersistDailySuggestion,
  loadBillsAsCommitments,
  loadCashAndEmergencyContext,
  loadExpectedClientReceipts,
  loadShieldStatus,
  loadUserTransactions,
  serializeJsonSafe,
} from "@/infrastructure/finance/unifiedCashflowService";

const BillActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("CREATE"),
    title: z.string().min(1).max(100),
    category: z.enum(["RENT", "ELECTRICITY", "EMI", "INTERNET", "EDUCATION", "OTHER"]),
    expectedAmountPaise: PositivePaiseStringSchema,
    isVariable: z.boolean().default(false),
    dueDate: IsoDateSchema,
    recurrence: z.enum(["ONE_TIME", "WEEKLY", "MONTHLY", "QUARTERLY", "YEARLY"]).default("MONTHLY"),
    monthEndPolicy: z.enum(["LAST_DAY", "FIXED_DAY"]).default("LAST_DAY"),
    isEssential: z.boolean().default(true),
    reminderDaysBefore: z.number().int().min(0).max(30).optional(),
    linkedGoalId: z.string().uuid().optional(),
    notes: z.string().max(240).optional(),
  }),
  z.object({
    action: z.literal("UPDATE"),
    billId: z.string().uuid(),
    title: z.string().min(1).max(100).optional(),
    expectedAmountPaise: PaiseStringSchema.optional(),
    dueDate: IsoDateSchema.optional(),
    confirmed: z.boolean().optional(),
    reminderDaysBefore: z.number().int().min(0).max(30).nullable().optional(),
    isEssential: z.boolean().optional(),
  }),
  z.object({
    action: z.literal("MATCH_PAYMENT"),
    billId: z.string().uuid(),
    transactionId: z.string().uuid().optional(),
    createNewPayment: z.boolean().optional(),
    amountPaise: PositivePaiseStringSchema,
    paymentDate: IsoDateSchema,
  }),
  z.object({
    action: z.literal("ARCHIVE"),
    billId: z.string().uuid(),
  }),
]);

export async function GET(req: NextRequest) {
  const auth = await requireCustomer();
  if (!auth.ok) return auth.response;

  const horizonDays = Math.max(7, Math.min(90, Number(req.nextUrl.searchParams.get("horizonDays") ?? "31")));
  const includeDailyEssentials = req.nextUrl.searchParams.get("includeEssentials") === "true";

  const data = await withUserContext(auth.customer.userId, async (tx) => {
    const allTxs = await loadUserTransactions(tx, auth.customer.userId);
    const cashCtx = await loadCashAndEmergencyContext(tx, auth.customer.userId, allTxs);
    const bills = await loadBillsAsCommitments(tx, auth.customer.userId);
    const expectedIncome = await loadExpectedClientReceipts(tx, auth.customer.userId);
    const { shield } = await loadShieldStatus(tx, auth.customer.userId, cashCtx);

    const horizonEndDate = addIsoDays(cashCtx.istToday, horizonDays);
    const dailyEssentials = includeDailyEssentials && shield.status === "READY" ? shield.dailyEssentialsPaise : 0n;

    const forecast = forecastBillsCoverage({
      asOfDate: cashCtx.istToday,
      horizonEndDate,
      availableCashPaise: cashCtx.availableCashPaise,
      dailyEssentialsExcludingBillsPaise: dailyEssentials,
      bills,
      expectedIncome,
    });

    const suggestions = detectRecurringBillSuggestions(
      allTxs,
      bills.map((b) => b.title),
    );

    return serializeJsonSafe({
      istToday: cashCtx.istToday,
      horizonEndDate,
      availableCashPaise: cashCtx.availableCashPaise,
      dailyEssentialsUsedPaise: dailyEssentials,
      bills,
      expectedIncome,
      forecast,
      suggestions,
    });
  });

  return apiSuccess(data);
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireCustomer();
    if (!auth.ok) return auth.response;
    const input = BillActionSchema.parse(await req.json());

    const outcome = await withUserContext(auth.customer.userId, async (tx) => {
      if (input.action === "CREATE") {
        const res = await tx.query<{ id: string }>(
          `INSERT INTO bills_commitments (
             user_id, title, category, expected_amount_paise, is_variable, due_date,
             recurrence, month_end_policy, confirmed, is_essential, linked_goal_id,
             reminder_days_before, notes
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,TRUE,$9,$10,$11,$12)
           RETURNING id`,
          [
            auth.customer.userId,
            input.title.trim(),
            input.category,
            input.expectedAmountPaise,
            input.isVariable,
            input.dueDate,
            input.recurrence,
            input.monthEndPolicy,
            input.isEssential,
            input.linkedGoalId ?? null,
            input.reminderDaysBefore ?? null,
            input.notes ?? null,
          ],
        );
        await computeAndPersistDailySuggestion(tx, auth.customer.userId, { persist: true });
        return { id: res.rows[0].id };
      }

      if (input.action === "UPDATE") {
        await tx.query(
          `UPDATE bills_commitments
           SET title = COALESCE($3, title),
               expected_amount_paise = COALESCE($4, expected_amount_paise),
               due_date = COALESCE($5, due_date),
               confirmed = COALESCE($6, confirmed),
               reminder_days_before = CASE WHEN $7::boolean THEN $8 ELSE reminder_days_before END,
               is_essential = COALESCE($9, is_essential),
               updated_at = now()
           WHERE id = $1 AND user_id = $2`,
          [
            input.billId,
            auth.customer.userId,
            input.title?.trim() ?? null,
            input.expectedAmountPaise ?? null,
            input.dueDate ?? null,
            input.confirmed ?? null,
            input.reminderDaysBefore !== undefined,
            input.reminderDaysBefore ?? null,
            input.isEssential ?? null,
          ],
        );
        await computeAndPersistDailySuggestion(tx, auth.customer.userId, { persist: true });
        return { updated: input.billId };
      }

      if (input.action === "ARCHIVE") {
        await tx.query(
          `UPDATE bills_commitments SET archived_at = now(), updated_at = now()
           WHERE id = $1 AND user_id = $2`,
          [input.billId, auth.customer.userId],
        );
        await computeAndPersistDailySuggestion(tx, auth.customer.userId, { persist: true });
        return { archived: input.billId };
      }

      // MATCH_PAYMENT: links existing or newly created BILL_PAYMENT tx so bill unpaid balance reduces once
      const billRes = await tx.query<{
        id: string;
        title: string;
        category: string;
        expected_amount_paise: string;
        paid_amount_paise: string;
      }>(
        `SELECT id, title, category, expected_amount_paise::TEXT, paid_amount_paise::TEXT
         FROM bills_commitments WHERE id = $1 AND user_id = $2 FOR UPDATE`,
        [input.billId, auth.customer.userId],
      );
      if (billRes.rows.length === 0) return { notFound: true as const };
      const bill = billRes.rows[0];

      let txId = input.transactionId;
      if (!txId && input.createNewPayment) {
        const txIns = await tx.query<{ id: string }>(
          `INSERT INTO transactions (
             user_id, local_date, transaction_type, amount_paise, category, merchant_raw,
             merchant_normalized, account_label, status, bill_id, notes
           ) VALUES ($1,$2,'BILL_PAYMENT',$3,$4,$5,$6,'Primary Bank','POSTED',$7,$8)
           RETURNING id`,
          [
            auth.customer.userId,
            input.paymentDate,
            input.amountPaise,
            bill.category,
            bill.title,
            normalizeMerchantName(bill.title),
            bill.id,
            `Bill payment: ${bill.title}`,
          ],
        );
        txId = txIns.rows[0].id;
      }

      if (!txId) return { missingTx: true as const };

      // Prevent duplicate matching of the same transaction to the same bill
      const dup = await tx.query(
        `SELECT id FROM bill_payment_matches WHERE bill_id = $1 AND transaction_id = $2`,
        [bill.id, txId],
      );
      if (dup.rows.length > 0) return { duplicate: true as const };

      await tx.query(
        `INSERT INTO bill_payment_matches (user_id, bill_id, transaction_id, amount_paise)
         VALUES ($1,$2,$3,$4)`,
        [auth.customer.userId, bill.id, txId, input.amountPaise],
      );
      const nextPaid = BigInt(bill.paid_amount_paise) + BigInt(input.amountPaise);
      await tx.query(
        `UPDATE bills_commitments SET paid_amount_paise = $2, updated_at = now() WHERE id = $1`,
        [bill.id, nextPaid.toString()],
      );
      await tx.query(`UPDATE transactions SET bill_id = $2 WHERE id = $1 AND user_id = $3`, [
        txId,
        bill.id,
        auth.customer.userId,
      ]);
      await tx.query(`UPDATE user_profiles SET last_balance_updated_at = now() WHERE user_id = $1`, [
        auth.customer.userId,
      ]);
      await computeAndPersistDailySuggestion(tx, auth.customer.userId, { persist: true });

      return { billId: bill.id, transactionId: txId, paidAmountPaise: nextPaid.toString() };
    });

    if ("notFound" in outcome) return apiError("RESOURCE_NOT_FOUND", "Bill not found.");
    if ("missingTx" in outcome) return apiError("INVALID_REQUEST", "Provide transactionId or set createNewPayment=true.");
    if ("duplicate" in outcome) return apiError("IDEMPOTENCY_CONFLICT", "This transaction is already matched to the bill.");
    return apiSuccess(outcome, 201);
  } catch (err) {
    return handleRouteError(err);
  }
}
