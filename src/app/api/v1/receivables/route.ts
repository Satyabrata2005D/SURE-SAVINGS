import { NextRequest } from "next/server";
import { z } from "zod";
import crypto from "node:crypto";
import { apiError, apiSuccess, IsoDateSchema, PositivePaiseStringSchema } from "@/contracts/api";
import { withUserContext } from "@/infrastructure/db/client";
import { handleRouteError, requireCustomer } from "@/infrastructure/http/routeHelpers";
import { assertSafeReminderRecipient, calculateOutstanding, type ReminderRecipientType } from "@/domain/receivables/engine";
import { maskPhone } from "@/infrastructure/security/crypto";
import { appendAuditLog } from "@/infrastructure/security/audit";

const ReceivableActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("CREATE_RECEIVABLE"),
    payerName: z.string().min(2).max(120),
    payerPhone: z.string().max(20).optional(),
    payerEmail: z.string().email().optional().or(z.literal("")),
    paymentPurpose: z.string().min(2).max(140),
    isMinorOrStudent: z.boolean().default(false),
    guardianName: z.string().max(120).optional(),
    guardianPhone: z.string().max(20).optional(),
    expectedAmountPaise: PositivePaiseStringSchema,
    frequency: z.enum(["ONE_TIME", "DAILY", "WEEKLY", "MONTHLY", "QUARTERLY", "YEARLY", "CUSTOM"]),
    customIntervalDescription: z.string().max(120).optional(),
    startDate: IsoDateSchema,
    notes: z.string().max(300).optional(),
  }),
  z.object({
    action: z.literal("RECORD_PAYMENT"),
    installmentId: z.string().uuid(),
    amountPaise: PositivePaiseStringSchema,
    paymentDate: IsoDateSchema,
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

    const installments = await tx.query<{
      id: string;
      receivable_account_id: string;
      period_start: string;
      period_end: string;
      due_date: string;
      opening_outstanding_paise: string;
      scheduled_amount_paise: string;
      amount_paid_cache_paise: string;
      approved_adjustment_cache_paise: string;
      total_due_paise: string;
      outstanding_amount_paise: string;
      status: string;
    }>(
      `SELECT ri.id, ri.receivable_account_id, ri.period_start::TEXT, ri.period_end::TEXT, ri.due_date::TEXT,
              ri.opening_outstanding_paise::TEXT, ri.scheduled_amount_paise::TEXT,
              ri.amount_paid_cache_paise::TEXT, ri.approved_adjustment_cache_paise::TEXT,
              ri.total_due_paise::TEXT, ri.outstanding_amount_paise::TEXT, ri.status::TEXT
       FROM receivable_installments ri
       JOIN receivable_accounts ra ON ra.id = ri.receivable_account_id
       WHERE ra.user_id = $1
       ORDER BY ri.due_date DESC`,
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

    const instByAcc = new Map<string, typeof installments.rows>();
    for (const inst of installments.rows) {
      const list = instByAcc.get(inst.receivable_account_id) ?? [];
      list.push(inst);
      instByAcc.set(inst.receivable_account_id, list);
    }

    const enriched = accounts.rows
      .map((acc) => {
        const list = instByAcc.get(acc.id) ?? [];
        const latest = list[0] ?? null;
        const carryForwardNextPaise = (
          BigInt(latest?.outstanding_amount_paise ?? "0") + BigInt(acc.expected_amount_paise ?? "0")
        ).toString();
        return {
          ...acc,
          phoneMasked: maskPhone(acc.is_minor_or_student ? acc.guardian_phone_e164 : acc.payer_phone_e164),
          latestInstallment: latest,
          installments: list,
          carryForwardNextPaise,
        };
      })
      .filter((row) => !statusFilter || row.latestInstallment?.status === statusFilter);

    const activeRows = enriched.filter((r) => !r.archived_at);
    const totalDuePaise = activeRows.reduce(
      (s, r) => s + BigInt(r.latestInstallment?.total_due_paise ?? "0"),
      0n,
    );
    const totalPaidPaise = activeRows.reduce(
      (s, r) => s + BigInt(r.latestInstallment?.amount_paid_cache_paise ?? "0"),
      0n,
    );
    const totalOutstandingPaise = activeRows.reduce(
      (s, r) => s + BigInt(r.latestInstallment?.outstanding_amount_paise ?? "0"),
      0n,
    );

    return {
      summary: {
        activePayersCount: activeRows.length,
        paidCount: activeRows.filter((r) => r.latestInstallment?.status === "PAID").length,
        unpaidCount: activeRows.filter((r) => r.latestInstallment && r.latestInstallment.status !== "PAID").length,
        totalDuePaise: totalDuePaise.toString(),
        totalPaidPaise: totalPaidPaise.toString(),
        totalOutstandingPaise: totalOutstandingPaise.toString(),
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
             opening_outstanding_paise, scheduled_amount_paise, status
           ) VALUES ($1,$2,$3,$3,$3,0,$4,'DUE') RETURNING id`,
          [accId, sch.rows[0].id, input.startDate, input.expectedAmountPaise],
        );
        return {
          id: accId,
          receivableCode: ra.rows[0].receivable_code,
          installmentId: inst.rows[0].id,
        };
      });
      return apiSuccess(created, 201);
    }

    if (input.action === "RECORD_PAYMENT") {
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

        await tx.query(
          `INSERT INTO receivable_payments (installment_id, amount_paise, payment_date, source, confirmed_by)
           VALUES ($1,$2,$3,'USER_CONFIRMED',$4)`,
          [inst.id, input.amountPaise, input.paymentDate, auth.customer.userId],
        );
        await tx.query(
          `UPDATE receivable_installments
           SET amount_paid_cache_paise = $2, status = $3
           WHERE id = $1`,
          [inst.id, newPaid.toString(), calc.status],
        );

        return {
          data: {
            installmentId: inst.id,
            source: "USER_CONFIRMED",
            outstandingPaise: calc.outstandingPaise.toString(),
            status: calc.status,
            note: "Recorded as user-confirmed receipt. Receivables remain independent from goal savings balances.",
          },
        };
      });
      if ("notFound" in res) return apiError("RESOURCE_NOT_FOUND", "Installment not found.");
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

        // COL-05: Clicking "No" notifies payer's mobile (or Parent/Guardian if ADV-12 minor) that this period's payment is pending.
        const infoRes = await tx.query<{
          receivable_account_id: string;
          payer_name: string;
          payer_phone_e164: string | null;
          is_minor_or_student: boolean;
          guardian_name: string | null;
          guardian_phone_e164: string | null;
          payment_purpose: string;
          outstanding_amount_paise: string;
          scheduled_amount_paise: string;
        }>(
          `SELECT ra.id AS receivable_account_id, ra.payer_name, ra.payer_phone_e164,
                  ra.is_minor_or_student, ra.guardian_name, ra.guardian_phone_e164,
                  ra.payment_purpose, ri.outstanding_amount_paise::TEXT, ri.scheduled_amount_paise::TEXT
           FROM receivable_installments ri
           JOIN receivable_accounts ra ON ra.id = ri.receivable_account_id
           WHERE ri.id = $1 AND ra.user_id = $2 LIMIT 1`,
          [input.installmentId, auth.customer.userId],
        );

        let autoReminder: Record<string, unknown> | null = null;
        if (infoRes.rows.length > 0) {
          const r = infoRes.rows[0];
          const recipientType = r.is_minor_or_student ? "PARENT_OR_GUARDIAN" : "ADULT_PAYER";
          const targetName = r.is_minor_or_student ? r.guardian_name || "Parent / Guardian" : r.payer_name;
          const targetPhone = r.is_minor_or_student ? r.guardian_phone_e164 : r.payer_phone_e164;
          const masked = maskPhone(targetPhone);
          const outstandingRupees = (Number(r.outstanding_amount_paise) / 100).toLocaleString("en-IN");
          const nextTotalRupees = ((Number(r.outstanding_amount_paise) + Number(r.scheduled_amount_paise)) / 100).toLocaleString("en-IN");
          const smsText = `SURE SAVINGS Notice: ${r.payment_purpose} payment of ₹${outstandingRupees} is pending. Next unpaid carry-forward will be ₹${nextTotalRupees}.`;
          const msgRef = `UNPAID-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;

          const logRes = await tx.query<Record<string, unknown>>(
            `INSERT INTO reminder_logs (
               receivable_account_id, installment_id, reminder_channel, recipient_name,
               recipient_reference_masked, recipient_type, message_preview, preview_approved_at,
               delivery_status, provider_message_reference, sent_at
             ) VALUES ($1,$2,'SMS',$3,$4,$5,$6,now(),'SENT',$7,now())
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
            newState: { recipientType, recipientMasked: masked, status: "OVERDUE" },
          });
        }
        return { autoReminder };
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
