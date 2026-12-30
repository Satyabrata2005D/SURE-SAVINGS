import { NextRequest } from "next/server";
import { z } from "zod";
import { apiError, apiSuccess, IsoDateSchema, PaiseStringSchema, PositivePaiseStringSchema } from "@/contracts/api";
import { withUserContext } from "@/infrastructure/db/client";
import { handleRouteError, requireCustomer } from "@/infrastructure/http/routeHelpers";
import { addIsoDays, getIstTodayIso, normalizeMerchantName } from "@/domain/transactions/engine";
import { getEarningOutstandingPaise, summarizeDailyEarnings } from "@/domain/earnings/engine";
import {
  computeAndPersistDailySuggestion,
  loadDailyMarkers,
  loadEarningsRecords,
  loadUserTransactions,
  serializeJsonSafe,
} from "@/infrastructure/finance/unifiedCashflowService";

const IncomeActionSchema = z.union([
  // Backwards-compatible payload for CsvImportPanel.tsx
  z.object({
    type: z.literal("ENTRY"),
    incomeSourceId: z.string().uuid().optional(),
    sourceLabel: z.string().min(1).max(100).optional(),
    amountPaise: PositivePaiseStringSchema,
    earningDate: IsoDateSchema,
    receiptStatus: z.enum(["PAID_NOW", "PARTIAL", "UNPAID"]).default("PAID_NOW"),
    receivedNowPaise: PaiseStringSchema.optional(),
    receiptDate: IsoDateSchema.optional(),
    expectedReceiptDate: IsoDateSchema.optional(),
    linkedInvoiceInstallmentId: z.string().uuid().optional(),
    notes: z.string().max(240).optional(),
  }),
  z.object({
    type: z.literal("EXPENSE"),
    expenseLabel: z.string().min(1).max(100),
    amountPaise: PositivePaiseStringSchema,
    expenseFrequency: z.enum(["DAILY", "WEEKLY", "MONTHLY", "QUARTERLY", "YEARLY", "IRREGULAR", "CUSTOM"]).default("IRREGULAR"),
    periodStart: IsoDateSchema,
    periodEnd: IsoDateSchema,
    recurring: z.boolean().default(false),
    description: z.string().max(240).optional(),
  }),
  z.object({
    type: z.literal("SOURCE"),
    sourceName: z.string().min(1).max(100),
    incomeFrequency: z.enum(["DAILY", "WEEKLY", "MONTHLY", "QUARTERLY", "YEARLY", "IRREGULAR", "CUSTOM"]).default("IRREGULAR"),
    expectedAmountPaise: PaiseStringSchema.optional(),
    isVariable: z.boolean().default(true),
  }),
  z.object({
    type: z.literal("COLLECT_RECEIPT"),
    earningEntryId: z.string().uuid(),
    amountPaise: PositivePaiseStringSchema,
    receiptDate: IsoDateSchema,
    notes: z.string().max(200).optional(),
  }),
  z.object({
    type: z.literal("NO_WORK_TODAY"),
    localDate: IsoDateSchema,
    noWorkConfirmed: z.boolean().default(true),
  }),
  z.object({
    type: z.literal("UPDATE_ENTRY"),
    earningEntryId: z.string().uuid(),
    amountPaise: PositivePaiseStringSchema,
    earningDate: IsoDateSchema,
    sourceLabel: z.string().min(1).max(100).optional(),
    notes: z.string().max(240).optional(),
  }),
  z.object({
    type: z.literal("DELETE_ENTRY"),
    earningEntryId: z.string().uuid(),
  }),
]);

export async function GET(req: NextRequest) {
  const auth = await requireCustomer();
  if (!auth.ok) return auth.response;

  const daysParam = Number(req.nextUrl.searchParams.get("days") ?? "7");
  const windowDays = daysParam === 30 ? 30 : 7;

  const data = await withUserContext(auth.customer.userId, async (tx) => {
    const istToday = getIstTodayIso();
    const fromDate = addIsoDays(istToday, -(windowDays - 1));
    const allTxs = await loadUserTransactions(tx, auth.customer.userId);
    const earnings = await loadEarningsRecords(tx, auth.customer.userId, allTxs);
    const { markers } = await loadDailyMarkers(tx, auth.customer.userId);

    const sourcesRes = await tx.query<{
      id: string;
      source_name: string;
      income_frequency: string;
      expected_amount_paise: string | null;
      is_variable: boolean;
    }>(
      `SELECT id, source_name, income_frequency::TEXT, expected_amount_paise::TEXT, is_variable
       FROM income_sources WHERE user_id = $1 AND archived_at IS NULL ORDER BY created_at DESC`,
      [auth.customer.userId],
    );

    const todaySummary = summarizeDailyEarnings({
      earnings,
      dailyMarkers: markers,
      fromDate: istToday,
      toDate: istToday,
    });
    const periodSummary = summarizeDailyEarnings({
      earnings,
      dailyMarkers: markers,
      fromDate,
      toDate: istToday,
    });

    const totalStillOwedAllPaise = earnings.reduce((s, e) => s + getEarningOutstandingPaise(e), 0n);

    return serializeJsonSafe({
      istToday,
      windowDays,
      sources: sourcesRes.rows,
      today: {
        earnedPaise: todaySummary.earnedPaise,
        receivedPaise: todaySummary.receivedPaise,
        stillOwedPaise: todaySummary.stillOwedPaise,
      },
      totalStillOwedAllPaise,
      periodSummary,
      earnings: earnings.map((e) => ({
        ...e,
        outstandingPaise: getEarningOutstandingPaise(e),
      })),
    });
  });

  return apiSuccess(data);
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireCustomer();
    if (!auth.ok) return auth.response;
    const input = IncomeActionSchema.parse(await req.json());

    const outcome = await withUserContext(auth.customer.userId, async (tx) => {
      if (input.type === "SOURCE") {
        const res = await tx.query<{ id: string; source_name: string }>(
          `INSERT INTO income_sources (user_id, source_name, income_frequency, expected_amount_paise, is_variable)
           VALUES ($1,$2,$3,$4,$5)
           RETURNING id, source_name`,
          [
            auth.customer.userId,
            input.sourceName.trim(),
            input.incomeFrequency,
            input.expectedAmountPaise ?? null,
            input.isVariable,
          ],
        );
        return { source: res.rows[0] };
      }

      if (input.type === "EXPENSE") {
        const res = await tx.query<{ id: string }>(
          `INSERT INTO essential_expense_profiles (
             user_id, expense_label, amount_paise, expense_frequency, period_start, period_end, recurring, description
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
          [
            auth.customer.userId,
            input.expenseLabel.trim(),
            input.amountPaise,
            input.expenseFrequency,
            input.periodStart,
            input.periodEnd,
            input.recurring,
            input.description ?? null,
          ],
        );
        await tx.query(
          `INSERT INTO transactions (
             user_id, local_date, transaction_type, amount_paise, category, merchant_raw, merchant_normalized, account_label, status, notes
           ) VALUES ($1,$2,'EXPENSE',$3,$4,$5,$6,'Primary Bank','POSTED',$7)`,
          [
            auth.customer.userId,
            input.periodStart,
            input.amountPaise,
            input.expenseLabel.trim(),
            input.expenseLabel.trim(),
            normalizeMerchantName(input.expenseLabel),
            input.description ?? null,
          ],
        );
        await computeAndPersistDailySuggestion(tx, auth.customer.userId, { persist: true });
        return { expenseId: res.rows[0].id };
      }

      if (input.type === "NO_WORK_TODAY") {
        await tx.query(
          `INSERT INTO daily_records (user_id, local_date, no_work_confirmed, updated_at)
           VALUES ($1,$2,$3,now())
           ON CONFLICT (user_id, local_date) DO UPDATE SET no_work_confirmed = $3, updated_at = now()`,
          [auth.customer.userId, input.localDate, input.noWorkConfirmed],
        );
        return { localDate: input.localDate, noWorkConfirmed: input.noWorkConfirmed };
      }

      if (input.type === "COLLECT_RECEIPT") {
        const eRes = await tx.query<{ id: string; amount_paise: string; source_label: string | null }>(
          `SELECT id, amount_paise::TEXT, source_label FROM income_entries WHERE id = $1 AND user_id = $2 FOR UPDATE`,
          [input.earningEntryId, auth.customer.userId],
        );
        if (eRes.rows.length === 0) return { notFound: true as const };
        const earning = eRes.rows[0];
        const sumRes = await tx.query<{ total: string }>(
          `SELECT COALESCE(SUM(amount_paise),0)::TEXT AS total
           FROM transactions
           WHERE user_id = $1 AND earning_entry_id = $2 AND transaction_type = 'INCOME_RECEIPT' AND status = 'POSTED'`,
          [auth.customer.userId, earning.id],
        );
        const alreadyReceived = BigInt(sumRes.rows[0]?.total ?? "0");
        const addAmt = BigInt(input.amountPaise);
        const earned = BigInt(earning.amount_paise);
        if (alreadyReceived + addAmt > earned) {
          return { overpayment: true as const };
        }
        const txIns = await tx.query<{ id: string }>(
          `INSERT INTO transactions (
             user_id, local_date, transaction_type, amount_paise, category, merchant_raw,
             merchant_normalized, account_label, status, earning_entry_id, notes
           ) VALUES ($1,$2,'INCOME_RECEIPT',$3,'Earnings',$4,$5,'Primary Bank','POSTED',$6,$7)
           RETURNING id`,
          [
            auth.customer.userId,
            input.receiptDate,
            input.amountPaise,
            earning.source_label || "Client payment",
            normalizeMerchantName(earning.source_label || "Client payment"),
            earning.id,
            input.notes ?? "Collected earning receipt",
          ],
        );
        const nextStatus = alreadyReceived + addAmt >= earned ? "PAID_NOW" : "PARTIAL";
        await tx.query(`UPDATE income_entries SET receipt_status = $2 WHERE id = $1`, [earning.id, nextStatus]);
        await tx.query(`UPDATE user_profiles SET last_balance_updated_at = now() WHERE user_id = $1`, [
          auth.customer.userId,
        ]);
        await computeAndPersistDailySuggestion(tx, auth.customer.userId, { persist: true });
        return {
          transactionId: txIns.rows[0].id,
          receiptStatus: nextStatus,
          remainingOwedPaise: (earned - alreadyReceived - addAmt).toString(),
        };
      }

      if (input.type === "UPDATE_ENTRY") {
        await tx.query(
          `UPDATE income_entries
           SET amount_paise = $3, earning_date = $4, source_label = COALESCE($5, source_label), notes = COALESCE($6, notes)
           WHERE id = $1 AND user_id = $2`,
          [
            input.earningEntryId,
            auth.customer.userId,
            input.amountPaise,
            input.earningDate,
            input.sourceLabel?.trim() ?? null,
            input.notes?.trim() ?? null,
          ],
        );
        await computeAndPersistDailySuggestion(tx, auth.customer.userId, { persist: true });
        return { updated: input.earningEntryId };
      }

      if (input.type === "DELETE_ENTRY") {
        await tx.query(
          `UPDATE transactions SET status = 'REVERSED', updated_at = now()
           WHERE user_id = $1 AND earning_entry_id = $2 AND status = 'POSTED'`,
          [auth.customer.userId, input.earningEntryId],
        );
        await tx.query(`DELETE FROM income_entries WHERE id = $1 AND user_id = $2`, [
          input.earningEntryId,
          auth.customer.userId,
        ]);
        await computeAndPersistDailySuggestion(tx, auth.customer.userId, { persist: true });
        return { deleted: input.earningEntryId };
      }

      // ENTRY (Paid now, Partial, or Pay later)
      let sourceId = input.incomeSourceId;
      let label = input.sourceLabel?.trim() || "";
      if (!sourceId) {
        const srcName = label || "Freelance Work";
        const found = await tx.query<{ id: string; source_name: string }>(
          `SELECT id, source_name FROM income_sources WHERE user_id = $1 AND lower(source_name) = lower($2) AND archived_at IS NULL LIMIT 1`,
          [auth.customer.userId, srcName],
        );
        if (found.rows.length > 0) {
          sourceId = found.rows[0].id;
          label = found.rows[0].source_name;
        } else {
          const ins = await tx.query<{ id: string; source_name: string }>(
            `INSERT INTO income_sources (user_id, source_name, income_frequency, is_variable)
             VALUES ($1,$2,'IRREGULAR',TRUE) RETURNING id, source_name`,
            [auth.customer.userId, srcName],
          );
          sourceId = ins.rows[0].id;
          label = ins.rows[0].source_name;
        }
      } else if (!label) {
        const s = await tx.query<{ source_name: string }>(
          `SELECT source_name FROM income_sources WHERE id = $1 AND user_id = $2`,
          [sourceId, auth.customer.userId],
        );
        label = s.rows[0]?.source_name || "Freelance Work";
      }

      const earnedPaise = BigInt(input.amountPaise);
      const recvPaise =
        input.receiptStatus === "PAID_NOW"
          ? earnedPaise
          : input.receiptStatus === "PARTIAL"
            ? BigInt(input.receivedNowPaise ?? "0")
            : 0n;
      if (recvPaise > earnedPaise) return { overpayment: true as const };

      const eIns = await tx.query<{ id: string }>(
        `INSERT INTO income_entries (
           user_id, income_source_id, amount_paise, earning_date, provenance, notes,
           receipt_status, expected_receipt_date, linked_invoice_installment_id, source_label
         ) VALUES ($1,$2,$3,$4,'SELF_REPORTED',$5,$6,$7,$8,$9)
         RETURNING id`,
        [
          auth.customer.userId,
          sourceId,
          input.amountPaise,
          input.earningDate,
          input.notes ?? null,
          input.receiptStatus,
          input.expectedReceiptDate ?? null,
          input.linkedInvoiceInstallmentId ?? null,
          label,
        ],
      );
      const earningId = eIns.rows[0].id;

      // Clear explicit "No work today" on that date since work was recorded
      await tx.query(
        `UPDATE daily_records SET no_work_confirmed = FALSE, updated_at = now()
         WHERE user_id = $1 AND local_date = $2`,
        [auth.customer.userId, input.earningDate],
      );

      let receiptTransactionId: string | null = null;
      if (recvPaise > 0n) {
        const rDate = input.receiptDate ?? input.earningDate;
        const txIns = await tx.query<{ id: string }>(
          `INSERT INTO transactions (
             user_id, local_date, transaction_type, amount_paise, category, merchant_raw,
             merchant_normalized, account_label, status, earning_entry_id, notes
           ) VALUES ($1,$2,'INCOME_RECEIPT',$3,'Earnings',$4,$5,'Primary Bank','POSTED',$6,$7)
           RETURNING id`,
          [
            auth.customer.userId,
            rDate,
            recvPaise.toString(),
            label,
            normalizeMerchantName(label),
            earningId,
            input.notes ?? `Earning receipt (${label})`,
          ],
        );
        receiptTransactionId = txIns.rows[0].id;
        await tx.query(`UPDATE user_profiles SET last_balance_updated_at = now() WHERE user_id = $1`, [
          auth.customer.userId,
        ]);
      }

      await computeAndPersistDailySuggestion(tx, auth.customer.userId, { persist: true });

      return {
        earningId,
        receiptTransactionId,
        earnedPaise: input.amountPaise,
        receivedPaise: recvPaise.toString(),
        owedPaise: (earnedPaise - recvPaise).toString(),
      };
    });

    if ("notFound" in outcome) return apiError("RESOURCE_NOT_FOUND", "Earning entry not found.");
    if ("overpayment" in outcome) return apiError("OVERPAYMENT", "Received amount cannot exceed earned amount.");
    return apiSuccess(outcome, 201);
  } catch (err) {
    return handleRouteError(err);
  }
}
