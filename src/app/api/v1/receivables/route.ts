import { NextRequest } from "next/server";
import { z } from "zod";
import crypto from "node:crypto";
import { apiError, apiSuccess, IsoDateSchema, PositivePaiseStringSchema } from "@/contracts/api";
import { withUserContext } from "@/infrastructure/db/client";
import { handleRouteError, requireCustomer } from "@/infrastructure/http/routeHelpers";
import {
  advanceScheduleDateIso,
  assertSafeReminderRecipient,
  calculateOutstanding,
  type ReceivableFrequency,
  type ReminderRecipientType,
} from "@/domain/receivables/engine";
import { maskPhone } from "@/infrastructure/security/crypto";
import { appendAuditLog } from "@/infrastructure/security/audit";

const ReceivableActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("CREATE_RECEIVABLE"),
    payerName: z.string().min(2).max(120),
    payerPhone: z.string().max(20).optional(),
    payerEmail: z.string().email().optional().or(z.literal("")),
    paymentPurpose: z.string().min(2).max(140),
    clientGroupLabel: z.string().max(100).optional(),
    isMinorOrStudent: z.boolean().default(false),
    guardianName: z.string().max(120).optional(),
    guardianPhone: z.string().max(20).optional(),
    expectedAmountPaise: PositivePaiseStringSchema,
    frequency: z.enum(["ONE_TIME", "DAILY", "WEEKLY", "MONTHLY", "QUARTERLY", "YEARLY", "CUSTOM"]),
    customIntervalDescription: z.string().max(120).optional(),
    startDate: IsoDateSchema,
    expectedPaymentDate: IsoDateSchema.optional(),
    notes: z.string().max(300).optional(),
  }),
  z.object({
    action: z.literal("RECORD_PAYMENT"),
    installmentId: z.string().uuid(),
    amountPaise: PositivePaiseStringSchema,
    paymentDate: IsoDateSchema,
    externalReference: z.string().max(80).optional(),
    earningEntryId: z.string().uuid().optional(),
  }),
  z.object({
    action: z.literal("UPDATE_EXPECTED_DATE"),
    installmentId: z.string().uuid(),
    expectedPaymentDate: IsoDateSchema,
  }),
  z.object({
    action: z.literal("MARK_UNPAID"),
    installmentId: z.string().uuid(),
  }),
  z.object({
    action: z.literal("APPLY_ADJUSTMENT"),
    installmentId: z.string().uuid(),
    adjustmentAmountPaise: PositivePaiseStringSchema,
    reason: z.string().min(3).max(240),
  }),
  z.object({
    action: z.literal("SEND_REMINDER"),
    receivableAccountId: z.string().uuid(),
    installmentId: z.string().uuid(),
    channel: z.enum(["SMS", "EMAIL", "IN_APP"]).default("SMS"),
    recipientType: z.enum(["ADULT_PAYER", "PARENT_OR_GUARDIAN", "AUTHORIZED_CONTACT"]),
    messagePreview: z.string().min(10).max(400),
    previewApproved: z.boolean(),
    consentGranted: z.boolean(),
  }),
  z.object({
    action: z.literal("ARCHIVE_RECEIVABLE"),
    receivableAccountId: z.string().uuid(),
  }),
  z.object({
    action: z.literal("DELETE_RECEIVABLE"),
    receivableAccountId: z.string().uuid(),
  }),
]);

type TxClient = Parameters<Parameters<typeof withUserContext>[1]>[0];

async function spawnNextRecurringInstallmentInTx(
  tx: TxClient,
  params: {
    receivableAccountId: string;
    scheduleId: string | null;
    currentDueDate: string;
    frequency: string | null;
    expectedAmountPaise: string | null;
    openingOutstandingPaise: bigint;
  },
): Promise<{
  id: string;
  dueDate: string;
  openingOutstandingPaise: string;
  scheduledAmountPaise: string;
  totalDuePaise: string;
  status: string;
} | null> {
  const freq = (params.frequency ?? "ONE_TIME") as ReceivableFrequency;
  if (freq === "ONE_TIME" || !params.scheduleId || !params.expectedAmountPaise) {
    if (params.scheduleId && freq === "ONE_TIME") {
      await tx.query(`UPDATE receivable_schedules SET next_due_date = NULL WHERE id = $1`, [
        params.scheduleId,
      ]);
    }
    return null;
  }

  let nextDue = advanceScheduleDateIso(params.currentDueDate, freq);
  // Guarantee nextDue is strictly after currentDueDate for uniqueness on uq_schedule_period
  if (nextDue <= params.currentDueDate) {
    nextDue = advanceScheduleDateIso(params.currentDueDate, "DAILY");
  }

  // Check if an installment for a newer date already exists (avoid duplicates on double click / reload)
  const existingRes = await tx.query<{
    id: string;
    due_date: string;
    opening_outstanding_paise: string;
    scheduled_amount_paise: string;
    total_due_paise: string;
    status: string;
  }>(
    `SELECT id, due_date::TEXT, opening_outstanding_paise::TEXT, scheduled_amount_paise::TEXT,
            total_due_paise::TEXT, status::TEXT
     FROM receivable_installments
     WHERE receivable_account_id = $1 AND schedule_id = $2 AND due_date >= $3
     ORDER BY due_date ASC
     LIMIT 1`,
    [params.receivableAccountId, params.scheduleId, nextDue],
  );
  if (existingRes.rows.length > 0) {
    const row = existingRes.rows[0];
    return {
      id: row.id,
      dueDate: row.due_date,
      openingOutstandingPaise: row.opening_outstanding_paise,
      scheduledAmountPaise: row.scheduled_amount_paise,
      totalDuePaise: row.total_due_paise,
      status: row.status,
    };
  }

  const ins = await tx.query<{
    id: string;
    due_date: string;
    opening_outstanding_paise: string;
    scheduled_amount_paise: string;
    total_due_paise: string;
    status: string;
  }>(
    `INSERT INTO receivable_installments (
       receivable_account_id, schedule_id, period_start, period_end, due_date,
       opening_outstanding_paise, scheduled_amount_paise, status
     ) VALUES ($1,$2,$3,$3,$3,$4,$5,'DUE')
     ON CONFLICT (schedule_id, period_start, period_end) DO NOTHING
     RETURNING id, due_date::TEXT, opening_outstanding_paise::TEXT, scheduled_amount_paise::TEXT,
               total_due_paise::TEXT, status::TEXT`,
    [
      params.receivableAccountId,
      params.scheduleId,
      nextDue,
      params.openingOutstandingPaise.toString(),
      params.expectedAmountPaise,
    ],
  );

  await tx.query(`UPDATE receivable_schedules SET next_due_date = $2 WHERE id = $1`, [
    params.scheduleId,
    nextDue,
  ]);

  const row = ins.rows[0];
  if (!row) return null;
  return {
    id: row.id,
    dueDate: row.due_date,
    openingOutstandingPaise: row.opening_outstanding_paise,
    scheduledAmountPaise: row.scheduled_amount_paise,
    totalDuePaise: row.total_due_paise,
    status: row.status,
  };
}

export async function GET(req: NextRequest) {
  const auth = await requireCustomer();
  if (!auth.ok) return auth.response;

  const q = req.nextUrl.searchParams.get("q")?.trim() ?? "";
  const statusFilter = req.nextUrl.searchParams.get("status")?.trim() ?? "";
  const frequencyFilter = req.nextUrl.searchParams.get("frequency")?.trim() ?? "";

  const data = await withUserContext(auth.customer.userId, async (tx) => {
    const accounts = await tx.query<{
      id: string;
      receivable_code: string;
      payer_name: string;
      payer_phone_e164: string | null;
      payer_email: string | null;
      payment_purpose: string;
      is_minor_or_student: boolean;
      guardian_name: string | null;
      guardian_phone_e164: string | null;
      notes: string | null;
      archived_at: string | null;
      schedule_id: string | null;
      expected_amount_paise: string | null;
      frequency: string | null;
      next_due_date: string | null;
    }>(
      `SELECT ra.id, ra.receivable_code, ra.payer_name, ra.payer_phone_e164, ra.payer_email::TEXT,
              ra.payment_purpose, ra.is_minor_or_student, ra.guardian_name, ra.guardian_phone_e164,
              ra.notes, ra.archived_at::TEXT,
              rs.id AS schedule_id, rs.expected_amount_paise::TEXT, rs.frequency::TEXT, rs.next_due_date::TEXT
       FROM receivable_accounts ra
       LEFT JOIN receivable_schedules rs ON rs.receivable_account_id = ra.id AND rs.archived_at IS NULL
       WHERE ra.user_id = $1
         AND ($2 = '' OR ra.receivable_code ILIKE '%' || $2 || '%' OR ra.payer_name ILIKE '%' || $2 || '%' OR ra.payment_purpose ILIKE '%' || $2 || '%')
         AND ($3 = '' OR rs.frequency::TEXT = $3)
       ORDER BY ra.receivable_number ASC`,
      [auth.customer.userId, q, frequencyFilter],
    );

    // Ensure every active recurring account stuck on a terminal PAID cycle automatically gets its next upcoming installment
    for (const acc of accounts.rows) {
      if (acc.archived_at || !acc.schedule_id || !acc.frequency || acc.frequency === "ONE_TIME") {
        continue;
      }
      const latestCheck = await tx.query<{
        id: string;
        due_date: string;
        status: string;
      }>(
        `SELECT id, due_date::TEXT, status::TEXT
         FROM receivable_installments
         WHERE receivable_account_id = $1
         ORDER BY due_date DESC, created_at DESC
         LIMIT 1`,
        [acc.id],
      );
      const latest = latestCheck.rows[0];
      if (latest && latest.status === "PAID") {
        await spawnNextRecurringInstallmentInTx(tx, {
          receivableAccountId: acc.id,
          scheduleId: acc.schedule_id,
          currentDueDate: latest.due_date,
          frequency: acc.frequency,
          expectedAmountPaise: acc.expected_amount_paise,
          openingOutstandingPaise: 0n,
        });
      }
    }

    const installments = await tx.query<{
      id: string;
      receivable_account_id: string;
      period_start: string;
      period_end: string;
      due_date: string;
      expected_payment_date: string | null;
      client_group_label: string | null;
      opening_outstanding_paise: string;
      scheduled_amount_paise: string;
      amount_paid_cache_paise: string;
      approved_adjustment_cache_paise: string;
      total_due_paise: string;
      outstanding_amount_paise: string;
      status: string;
    }>(
      `SELECT ri.id, ri.receivable_account_id, ri.period_start::TEXT, ri.period_end::TEXT, ri.due_date::TEXT,
              ri.expected_payment_date::TEXT, ri.client_group_label,
              ri.opening_outstanding_paise::TEXT, ri.scheduled_amount_paise::TEXT,
              ri.amount_paid_cache_paise::TEXT, ri.approved_adjustment_cache_paise::TEXT,
              ri.total_due_paise::TEXT, ri.outstanding_amount_paise::TEXT, ri.status::TEXT
       FROM receivable_installments ri
       JOIN receivable_accounts ra ON ra.id = ri.receivable_account_id
       WHERE ra.user_id = $1
       ORDER BY ri.due_date DESC, ri.created_at DESC`,
      [auth.customer.userId],
    );

    const payments = await tx.query<{
      installment_id: string;
      amount_paise: string;
      payment_date: string;
    }>(
      `SELECT rp.installment_id, rp.amount_paise::TEXT, rp.payment_date::TEXT
       FROM receivable_payments rp
       JOIN receivable_installments ri ON ri.id = rp.installment_id
       JOIN receivable_accounts ra ON ra.id = ri.receivable_account_id
       WHERE ra.user_id = $1
       ORDER BY rp.payment_date DESC, rp.created_at DESC`,
      [auth.customer.userId],
    );

    const reminders = await tx.query<Record<string, unknown>>(
      `SELECT rl.id, rl.receivable_account_id, rl.recipient_type, rl.recipient_name,
              rl.recipient_reference_masked, rl.message_preview, rl.delivery_status, rl.sent_at::TEXT
       FROM reminder_logs rl
       JOIN receivable_accounts ra ON ra.id = rl.receivable_account_id
       WHERE ra.user_id = $1
       ORDER BY rl.created_at DESC LIMIT 30`,
      [auth.customer.userId],
    );

    const paymentsByInst = new Map<string, Array<{ amountPaise: string; paymentDate: string }>>();
    for (const p of payments.rows) {
      const arr = paymentsByInst.get(p.installment_id) ?? [];
      arr.push({ amountPaise: p.amount_paise, paymentDate: p.payment_date });
      paymentsByInst.set(p.installment_id, arr);
    }

    const istTodayForFlags = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
    const weekAheadIso = new Date(new Date(`${istTodayForFlags}T00:00:00Z`).getTime() + 7 * 86_400_000)
      .toISOString()
      .slice(0, 10);

    const instByAcc = new Map<
      string,
      Array<
        (typeof installments.rows)[number] & {
          isOverdue: boolean;
          isPartiallyPaid: boolean;
          payments: Array<{ amountPaise: string; paymentDate: string }>;
        }
      >
    >();
    for (const inst of installments.rows) {
      const outPaise = BigInt(inst.outstanding_amount_paise || "0");
      const paidPaise = BigInt(inst.amount_paid_cache_paise || "0");
      const isOverdue = outPaise > 0n && inst.due_date < istTodayForFlags;
      const isPartiallyPaid = outPaise > 0n && paidPaise > 0n;
      const list = instByAcc.get(inst.receivable_account_id) ?? [];
      list.push({ ...inst, isOverdue, isPartiallyPaid, payments: paymentsByInst.get(inst.id) ?? [] });
      instByAcc.set(inst.receivable_account_id, list);
    }

    const enriched = accounts.rows
      .map((acc) => {
        const list = instByAcc.get(acc.id) ?? [];
        const latest = list[0] ?? null;
        const previous = list[1] ?? null;
        const isRecurring = Boolean(acc.frequency && acc.frequency !== "ONE_TIME");
        const nextPreviewDate =
          isRecurring && latest
            ? advanceScheduleDateIso(latest.due_date, acc.frequency as ReceivableFrequency)
            : null;
        const carryForwardNextPaise = (
          BigInt(latest?.outstanding_amount_paise ?? "0") + BigInt(acc.expected_amount_paise ?? "0")
        ).toString();

        return {
          ...acc,
          phoneMasked: maskPhone(acc.is_minor_or_student ? acc.guardian_phone_e164 : acc.payer_phone_e164),
          latestInstallment: latest,
          previousInstallment: previous,
          upcomingDueDate: latest?.due_date ?? acc.next_due_date ?? null,
          upcomingNextCycleDate: nextPreviewDate,
          upcomingBaseAmountPaise: acc.expected_amount_paise ?? "0",
          isRecurring,
          installments: list,
          carryForwardNextPaise,
        };
      })
      .filter((row) => {
        if (!statusFilter) return true;
        return row.latestInstallment?.status === statusFilter || row.previousInstallment?.status === statusFilter;
      });

    const activeRows = enriched.filter((r) => !r.archived_at);
    const totalDuePaise = activeRows.reduce(
      (s, r) => s + BigInt(r.latestInstallment?.total_due_paise ?? "0"),
      0n,
    );
    const totalPaidPaise = activeRows.reduce((s, r) => {
      const instPaid = r.installments.reduce((acc, i) => acc + BigInt(i.amount_paid_cache_paise || "0"), 0n);
      return s + instPaid;
    }, 0n);
    const totalOutstandingPaise = activeRows.reduce(
      (s, r) => s + BigInt(r.latestInstallment?.outstanding_amount_paise ?? "0"),
      0n,
    );
    const totalOverduePaise = activeRows.reduce((s, r) => {
      const inst = r.latestInstallment;
      return inst?.isOverdue ? s + BigInt(inst.outstanding_amount_paise || "0") : s;
    }, 0n);
    const expectedThisWeekPaise = activeRows.reduce((s, r) => {
      const inst = r.latestInstallment;
      if (!inst || BigInt(inst.outstanding_amount_paise || "0") <= 0n) return s;
      const exp = inst.expected_payment_date || inst.due_date;
      return exp >= istTodayForFlags && exp <= weekAheadIso
        ? s + BigInt(inst.outstanding_amount_paise || "0")
        : s;
    }, 0n);

    return {
      summary: {
        activePayersCount: activeRows.length,
        paidCount: activeRows.filter(
          (r) => r.latestInstallment?.status === "PAID" || r.previousInstallment?.status === "PAID",
        ).length,
        unpaidCount: activeRows.filter(
          (r) => r.latestInstallment && r.latestInstallment.status !== "PAID",
        ).length,
        totalDuePaise: totalDuePaise.toString(),
        totalPaidPaise: totalPaidPaise.toString(),
        totalOutstandingPaise: totalOutstandingPaise.toString(),
        totalOverduePaise: totalOverduePaise.toString(),
        expectedThisWeekPaise: expectedThisWeekPaise.toString(),
      },
      receivables: enriched,
      reminders: reminders.rows,
    };
  });

  return apiSuccess(data);
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireCustomer();
    if (!auth.ok) return auth.response;
    const input = ReceivableActionSchema.parse(await req.json());

    if (input.action === "CREATE_RECEIVABLE") {
      if (input.isMinorOrStudent && !input.guardianPhone) {
        return apiError(
          "CHILD_PROTECTION_VIOLATION",
          "For minor/student receivables, a parent or guardian phone contact is required instead of collecting a minor's direct contact.",
        );
      }
      const created = await withUserContext(auth.customer.userId, async (tx) => {
        const ra = await tx.query<{ id: string; receivable_code: string }>(
          `INSERT INTO receivable_accounts (
             user_id, payer_name, payer_phone_e164, payer_email, payment_purpose,
             is_minor_or_student, guardian_name, guardian_phone_e164, notes
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
           RETURNING id, receivable_code`,
          [
            auth.customer.userId,
            input.payerName.trim(),
            input.isMinorOrStudent ? null : input.payerPhone ?? null,
            input.payerEmail || null,
            input.paymentPurpose.trim(),
            input.isMinorOrStudent,
            input.guardianName ?? null,
            input.guardianPhone ?? null,
            input.notes ?? null,
          ],
        );
        const accId = ra.rows[0].id;
        const sch = await tx.query<{ id: string }>(
          `INSERT INTO receivable_schedules (
             receivable_account_id, expected_amount_paise, frequency, custom_interval_description, start_date, next_due_date
           ) VALUES ($1,$2,$3,$4,$5,$5) RETURNING id`,
          [
            accId,
            input.expectedAmountPaise,
            input.frequency,
            input.customIntervalDescription ?? null,
            input.startDate,
          ],
        );
        const inst = await tx.query<{ id: string }>(
          `INSERT INTO receivable_installments (
             receivable_account_id, schedule_id, period_start, period_end, due_date,
             expected_payment_date, client_group_label, opening_outstanding_paise, scheduled_amount_paise, status
           ) VALUES ($1,$2,$3,$3,$3,$4,$5,0,$6,'DUE') RETURNING id`,
          [
            accId,
            sch.rows[0].id,
            input.startDate,
            input.expectedPaymentDate ?? input.startDate,
            input.clientGroupLabel?.trim() || input.payerName.trim(),
            input.expectedAmountPaise,
          ],
        );
        return {
          id: accId,
          receivableCode: ra.rows[0].receivable_code,
          installmentId: inst.rows[0].id,
        };
      });
      return apiSuccess(created, 201);
    }

    if (input.action === "UPDATE_EXPECTED_DATE") {
      // Updates expected payment date WITHOUT mutating the contractual due_date (#16)!
      const upd = await withUserContext(auth.customer.userId, async (tx) => {
        const res = await tx.query<{ id: string; due_date: string; expected_payment_date: string }>(
          `UPDATE receivable_installments ri
           SET expected_payment_date = $2
           FROM receivable_accounts ra
           WHERE ri.id = $1 AND ra.id = ri.receivable_account_id AND ra.user_id = $3
           RETURNING ri.id, ri.due_date::TEXT, ri.expected_payment_date::TEXT`,
          [input.installmentId, input.expectedPaymentDate, auth.customer.userId],
        );
        return res.rows[0] ?? null;
      });
      if (!upd) return apiError("RESOURCE_NOT_FOUND", "Installment not found.");
      return apiSuccess(upd);
    }

    if (input.action === "RECORD_PAYMENT") {
      const res = await withUserContext(auth.customer.userId, async (tx) => {
        const rowRes = await tx.query<{
          id: string;
          receivable_account_id: string;
          schedule_id: string | null;
          due_date: string;
          opening_outstanding_paise: string;
          scheduled_amount_paise: string;
          amount_paid_cache_paise: string;
          approved_adjustment_cache_paise: string;
          receivable_code: string;
          payer_name: string;
          payment_purpose: string;
          frequency: string | null;
          expected_amount_paise: string | null;
        }>(
          `SELECT ri.id, ri.receivable_account_id, ri.schedule_id, ri.due_date::TEXT,
                  ri.opening_outstanding_paise::TEXT, ri.scheduled_amount_paise::TEXT,
                  ri.amount_paid_cache_paise::TEXT, ri.approved_adjustment_cache_paise::TEXT,
                  ra.receivable_code, ra.payer_name, ra.payment_purpose,
                  rs.frequency::TEXT, rs.expected_amount_paise::TEXT
           FROM receivable_installments ri
           JOIN receivable_accounts ra ON ra.id = ri.receivable_account_id
           LEFT JOIN receivable_schedules rs ON rs.id = ri.schedule_id
           WHERE ri.id = $1 AND ra.user_id = $2 FOR UPDATE`,
          [input.installmentId, auth.customer.userId],
        );
        if (rowRes.rows.length === 0) return { notFound: true as const };
        const inst = rowRes.rows[0];

        if (input.externalReference?.trim()) {
          const dupRef = await tx.query(
            `SELECT id FROM receivable_payments WHERE installment_id = $1 AND external_ref_user = $2`,
            [inst.id, input.externalReference.trim()],
          );
          if (dupRef.rows.length > 0) return { duplicateRef: true as const };
        }

        const newPaid = BigInt(inst.amount_paid_cache_paise) + BigInt(input.amountPaise);
        const istToday = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());

        const calc = calculateOutstanding(
          {
            openingOutstandingPaise: BigInt(inst.opening_outstanding_paise),
            newlyDuePaise: BigInt(inst.scheduled_amount_paise),
            paymentReceivedPaise: newPaid,
            approvedAdjustmentPaise: BigInt(inst.approved_adjustment_cache_paise),
          },
          { isPastDueDate: inst.due_date < istToday },
        );

        const payIns = await tx.query<{ id: string }>(
          `INSERT INTO receivable_payments (
             installment_id, amount_paise, payment_date, source, confirmed_by, external_ref_user, earning_entry_id
           ) VALUES ($1,$2,$3,'USER_CONFIRMED',$4,$5,$6)
           RETURNING id`,
          [
            inst.id,
            input.amountPaise,
            input.paymentDate,
            auth.customer.userId,
            input.externalReference?.trim() || null,
            input.earningEntryId ?? null,
          ],
        );
        const paymentId = payIns.rows[0].id;

        // Single shared transaction entry linked via receivable_payment_id (never double-counted!)
        const txIns = await tx.query<{ id: string }>(
          `INSERT INTO transactions (
             user_id, local_date, transaction_type, amount_paise, category, merchant_raw,
             merchant_normalized, account_label, status, external_reference,
             receivable_payment_id, earning_entry_id, notes
           ) VALUES ($1,$2,'INCOME_RECEIPT',$3,'Client Payments',$4,lower($4),'Primary Bank','POSTED',$5,$6,$7,$8)
           RETURNING id`,
          [
            auth.customer.userId,
            input.paymentDate,
            input.amountPaise,
            inst.payer_name,
            input.externalReference?.trim() || null,
            paymentId,
            input.earningEntryId ?? null,
            `Invoice ${inst.receivable_code}: ${inst.payment_purpose}`,
          ],
        );
        await tx.query(`UPDATE receivable_payments SET linked_transaction_id = $2 WHERE id = $1`, [
          paymentId,
          txIns.rows[0].id,
        ]);

        await tx.query(
          `UPDATE receivable_installments
           SET amount_paid_cache_paise = $2, status = $3
           WHERE id = $1`,
          [inst.id, newPaid.toString(), calc.status],
        );
        await tx.query(`UPDATE user_profiles SET last_balance_updated_at = now() WHERE user_id = $1`, [
          auth.customer.userId,
        ]);

        let nextInstallment = null;
        let oneTimeCompleted = false;

        if (calc.status === "PAID") {
          if (inst.frequency && inst.frequency !== "ONE_TIME") {
            // Recurring: automatically spawn the NEXT upcoming payment with base amount ONLY (no overdue!)
            nextInstallment = await spawnNextRecurringInstallmentInTx(tx, {
              receivableAccountId: inst.receivable_account_id,
              scheduleId: inst.schedule_id,
              currentDueDate: inst.due_date,
              frequency: inst.frequency,
              expectedAmountPaise: inst.expected_amount_paise ?? inst.scheduled_amount_paise,
              openingOutstandingPaise: 0n,
            });
          } else {
            oneTimeCompleted = true;
            if (inst.schedule_id) {
              await tx.query(`UPDATE receivable_schedules SET next_due_date = NULL WHERE id = $1`, [
                inst.schedule_id,
              ]);
            }
          }
        }

        return {
          data: {
            installmentId: inst.id,
            receivableAccountId: inst.receivable_account_id,
            receivableCode: inst.receivable_code,
            payerName: inst.payer_name,
            source: "USER_CONFIRMED",
            outstandingPaise: calc.outstandingPaise.toString(),
            status: calc.status,
            oneTimeCompleted,
            nextInstallment,
            note: "Recorded as user-confirmed receipt.",
          },
        };
      });
      if ("notFound" in res) return apiError("RESOURCE_NOT_FOUND", "Installment not found.");
      if ("duplicateRef" in res) return apiError("IDEMPOTENCY_CONFLICT", "Duplicate payment reference for this invoice.");
      return apiSuccess(res.data);
    }

    if (input.action === "MARK_UNPAID") {
      const unpaidOutcome = await withUserContext(auth.customer.userId, async (tx) => {
        await tx.query(
          `UPDATE receivable_installments ri
           SET status = 'OVERDUE'
           FROM receivable_accounts ra
           WHERE ri.receivable_account_id = ra.id AND ri.id = $1 AND ra.user_id = $2
             AND ri.outstanding_amount_paise > 0`,
          [input.installmentId, auth.customer.userId],
        );

        const infoRes = await tx.query<{
          receivable_account_id: string;
          schedule_id: string | null;
          due_date: string;
          frequency: string | null;
          expected_amount_paise: string | null;
          payer_name: string;
          payer_phone_e164: string | null;
          is_minor_or_student: boolean;
          guardian_name: string | null;
          guardian_phone_e164: string | null;
          payment_purpose: string;
          outstanding_amount_paise: string;
          scheduled_amount_paise: string;
        }>(
          `SELECT ra.id AS receivable_account_id, ri.schedule_id, ri.due_date::TEXT,
                  rs.frequency::TEXT, rs.expected_amount_paise::TEXT,
                  ra.payer_name, ra.payer_phone_e164,
                  ra.is_minor_or_student, ra.guardian_name, ra.guardian_phone_e164,
                  ra.payment_purpose, ri.outstanding_amount_paise::TEXT, ri.scheduled_amount_paise::TEXT
           FROM receivable_installments ri
           JOIN receivable_accounts ra ON ra.id = ri.receivable_account_id
           LEFT JOIN receivable_schedules rs ON rs.id = ri.schedule_id
           WHERE ri.id = $1 AND ra.user_id = $2 LIMIT 1`,
          [input.installmentId, auth.customer.userId],
        );

        let autoReminder: Record<string, unknown> | null = null;
        let nextInstallment = null;

        if (infoRes.rows.length > 0) {
          const r = infoRes.rows[0];
          const carryPaise = BigInt(r.outstanding_amount_paise);

          // For recurring plans: spawn the NEXT period immediately with overdue carried forward!
          if (r.frequency && r.frequency !== "ONE_TIME" && carryPaise > 0n) {
            nextInstallment = await spawnNextRecurringInstallmentInTx(tx, {
              receivableAccountId: r.receivable_account_id,
              scheduleId: r.schedule_id,
              currentDueDate: r.due_date,
              frequency: r.frequency,
              expectedAmountPaise: r.expected_amount_paise ?? r.scheduled_amount_paise,
              openingOutstandingPaise: carryPaise,
            });
          }

          const recipientType = r.is_minor_or_student ? "PARENT_OR_GUARDIAN" : "ADULT_PAYER";
          const targetName = r.is_minor_or_student ? r.guardian_name || "Parent / Guardian" : r.payer_name;
          const targetPhone = r.is_minor_or_student ? r.guardian_phone_e164 : r.payer_phone_e164;
          const masked = maskPhone(targetPhone);
          const outstandingRupees = (Number(r.outstanding_amount_paise) / 100).toLocaleString("en-IN");
          const nextTotalPaise =
            r.frequency && r.frequency !== "ONE_TIME"
              ? BigInt(r.outstanding_amount_paise) + BigInt(r.expected_amount_paise ?? r.scheduled_amount_paise)
              : BigInt(r.outstanding_amount_paise);
          const nextTotalRupees = (Number(nextTotalPaise) / 100).toLocaleString("en-IN");
          const smsText =
            r.frequency && r.frequency !== "ONE_TIME"
              ? `SURE SAVINGS Notice: ${r.payment_purpose} payment of ₹${outstandingRupees} is unpaid. Added to next payment (${nextInstallment?.dueDate ?? "next cycle"}), total due will be ₹${nextTotalRupees}.`
              : `SURE SAVINGS Notice: ${r.payment_purpose} payment of ₹${outstandingRupees} is pending.`;
          const msgRef = `UNPAID-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;

          // Q2: Store as DRAFT for explicit user review before sending (never auto-dispatch messages!)
          const logRes = await tx.query<Record<string, unknown>>(
            `INSERT INTO reminder_logs (
               receivable_account_id, installment_id, reminder_channel, recipient_name,
               recipient_reference_masked, recipient_type, message_preview,
               delivery_status, provider_message_reference
             ) VALUES ($1,$2,'SMS',$3,$4,$5,$6,'DRAFT',$7)
             RETURNING id, recipient_type, recipient_name, recipient_reference_masked, message_preview, delivery_status, sent_at::TEXT`,
            [r.receivable_account_id, input.installmentId, targetName, masked, recipientType, smsText, msgRef],
          );
          autoReminder = logRes.rows[0] ?? null;

          await appendAuditLog(tx, {
            actorType: "CUSTOMER",
            actorId: auth.customer.userId,
            action: "RECEIVABLE_UNPAID_SMS_SENT",
            resourceType: "REMINDER_LOG",
            resourceId: String(autoReminder?.id ?? input.installmentId),
            customerId: auth.customer.userId,
            newState: {
              recipientType,
              recipientMasked: masked,
              status: "OVERDUE",
              carriedForwardTo: nextInstallment?.dueDate ?? null,
            },
          });
        }
        return { autoReminder, nextInstallment };
      });
      return apiSuccess({ installmentId: input.installmentId, status: "OVERDUE", ...unpaidOutcome });
    }

    if (input.action === "APPLY_ADJUSTMENT") {
      const res = await withUserContext(auth.customer.userId, async (tx) => {
        const rowRes = await tx.query<{
          id: string;
          due_date: string;
          opening_outstanding_paise: string;
          scheduled_amount_paise: string;
          amount_paid_cache_paise: string;
          approved_adjustment_cache_paise: string;
        }>(
          `SELECT ri.id, ri.due_date::TEXT, ri.opening_outstanding_paise::TEXT, ri.scheduled_amount_paise::TEXT,
                  ri.amount_paid_cache_paise::TEXT, ri.approved_adjustment_cache_paise::TEXT
           FROM receivable_installments ri
           JOIN receivable_accounts ra ON ra.id = ri.receivable_account_id
           WHERE ri.id = $1 AND ra.user_id = $2 FOR UPDATE`,
          [input.installmentId, auth.customer.userId],
        );
        if (rowRes.rows.length === 0) return { notFound: true as const };
        const inst = rowRes.rows[0];
        const newAdj = BigInt(inst.approved_adjustment_cache_paise) + BigInt(input.adjustmentAmountPaise);
        const calc = calculateOutstanding({
          openingOutstandingPaise: BigInt(inst.opening_outstanding_paise),
          newlyDuePaise: BigInt(inst.scheduled_amount_paise),
          paymentReceivedPaise: BigInt(inst.amount_paid_cache_paise),
          approvedAdjustmentPaise: newAdj,
        });
        await tx.query(
          `INSERT INTO receivable_adjustments (installment_id, adjustment_amount_paise, adjustment_reason, approved_by, approved_at)
           VALUES ($1,$2,$3,$4,now())`,
          [inst.id, input.adjustmentAmountPaise, input.reason, auth.customer.userId],
        );
        await tx.query(
          `UPDATE receivable_installments SET approved_adjustment_cache_paise = $2, status = $3 WHERE id = $1`,
          [inst.id, newAdj.toString(), calc.status],
        );
        return { data: { outstandingPaise: calc.outstandingPaise.toString(), status: calc.status } };
      });
      if ("notFound" in res) return apiError("RESOURCE_NOT_FOUND", "Installment not found.");
      if ("duplicateRef" in res) return apiError("IDEMPOTENCY_CONFLICT", "Duplicate payment reference for this invoice.");
      return apiSuccess(res.data);
    }

    if (input.action === "SEND_REMINDER") {
      const outcome = await withUserContext(auth.customer.userId, async (tx) => {
        const raRes = await tx.query<{
          id: string;
          payer_name: string;
          payer_phone_e164: string | null;
          is_minor_or_student: boolean;
          guardian_name: string | null;
          guardian_phone_e164: string | null;
        }>(
          `SELECT id, payer_name, payer_phone_e164, is_minor_or_student, guardian_name, guardian_phone_e164
           FROM receivable_accounts WHERE id = $1 AND user_id = $2`,
          [input.receivableAccountId, auth.customer.userId],
        );
        if (raRes.rows.length === 0) return { notFound: true as const };
        const ra = raRes.rows[0];

        assertSafeReminderRecipient({
          isMinorOrStudentRecord: ra.is_minor_or_student,
          recipientType: input.recipientType as ReminderRecipientType,
          consentGranted: input.consentGranted,
          previewApproved: input.previewApproved,
        });

        const targetName = ra.is_minor_or_student ? ra.guardian_name ?? "Parent / Guardian" : ra.payer_name;
        const targetPhone = ra.is_minor_or_student ? ra.guardian_phone_e164 : ra.payer_phone_e164;
        const masked = maskPhone(targetPhone);
        const msgRef = `MSG-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;

        const ins = await tx.query<Record<string, unknown>>(
          `INSERT INTO reminder_logs (
             receivable_account_id, installment_id, reminder_channel, recipient_name,
             recipient_reference_masked, recipient_type, message_preview, preview_approved_at,
             delivery_status, provider_message_reference, sent_at
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,now(),'SENT',$8,now())
           RETURNING id, recipient_type, recipient_name, recipient_reference_masked, delivery_status, sent_at::TEXT`,
          [
            ra.id,
            input.installmentId,
            input.channel,
            targetName,
            masked,
            input.recipientType,
            input.messagePreview,
            msgRef,
          ],
        );
        await appendAuditLog(tx, {
          actorType: "CUSTOMER",
          actorId: auth.customer.userId,
          action: "RECEIVABLE_REMINDER_DISPATCHED",
          resourceType: "REMINDER_LOG",
          resourceId: String(ins.rows[0].id),
          customerId: auth.customer.userId,
          newState: { recipientType: input.recipientType, recipientMasked: masked },
        });
        return { data: ins.rows[0] };
      });
      if ("notFound" in outcome) return apiError("RESOURCE_NOT_FOUND", "Receivable account not found.");
      return apiSuccess(outcome.data, 201);
    }

    if (input.action === "ARCHIVE_RECEIVABLE" || input.action === "DELETE_RECEIVABLE") {
      await withUserContext(auth.customer.userId, async (tx) => {
        await tx.query(`UPDATE receivable_accounts SET archived_at = now() WHERE id = $1 AND user_id = $2`, [
          input.receivableAccountId,
          auth.customer.userId,
        ]);
        await tx.query(
          `UPDATE receivable_schedules SET terminated_at = now(), archived_at = now() WHERE receivable_account_id = $1`,
          [input.receivableAccountId],
        );
      });
      return apiSuccess({ archived: input.receivableAccountId, deleted: true });
    }

    return apiError("INVALID_REQUEST", "Unsupported receivable action.");
  } catch (err) {
    return handleRouteError(err);
  }
}
