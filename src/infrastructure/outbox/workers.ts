import type { DbExecutor } from "../db/client";
import { advanceScheduleDateIso, type ReceivableFrequency } from "../../domain/receivables/engine";
import { calculateDynamicTarget } from "../../domain/goals/engine";
import { appendAuditLog } from "../security/audit";

export async function enqueueOutboxEvent(
  tx: DbExecutor,
  params: {
    aggregateType: string;
    aggregateId: string;
    eventType: string;
    payload: Record<string, unknown>;
    idempotencyReference: string;
    correlationId?: string;
  },
): Promise<void> {
  await tx.query(
    `INSERT INTO outbox_events (
       aggregate_type, aggregate_id, event_type, payload, correlation_id, idempotency_reference
     ) VALUES ($1,$2,$3,$4::jsonb,$5,$6)
     ON CONFLICT (idempotency_reference) DO NOTHING`,
    [
      params.aggregateType,
      params.aggregateId,
      params.eventType,
      JSON.stringify(params.payload),
      params.correlationId ?? null,
      params.idempotencyReference,
    ],
  );
}

/**
 * Section 5.2 / 5.4: Runs Transactional Outbox publishing, Recurring Installment Generation,
 * IST Daily Rollover, and Withdrawal SLA Escalation inside atomic PostgreSQL transactions.
 */
export async function runScheduledWorkersInTx(tx: DbExecutor): Promise<{
  publishedOutboxCount: number;
  generatedInstallmentsCount: number;
  rolledOverGoalsCount: number;
  escalatedWithdrawalsCount: number;
}> {
  // 1. Outbox publisher batch
  const outbox = await tx.query<{ id: string }>(
    `SELECT id FROM outbox_events
     WHERE published_at IS NULL AND (next_attempt_at IS NULL OR next_attempt_at <= now())
     ORDER BY occurred_at ASC
     FOR UPDATE SKIP LOCKED
     LIMIT 100`,
  );
  for (const ev of outbox.rows) {
    await tx.query(`UPDATE outbox_events SET published_at = now() WHERE id = $1`, [ev.id]);
  }

  // 2. Recurring Receivable Installment Generator (CT-003 idempotent on uq_schedule_period)
  const istToday = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  const schedules = await tx.query<{
    id: string;
    receivable_account_id: string;
    expected_amount_paise: string;
    frequency: ReceivableFrequency;
    next_due_date: string | null;
    end_date: string | null;
  }>(
    `SELECT rs.id, rs.receivable_account_id, rs.expected_amount_paise::TEXT, rs.frequency::TEXT,
            rs.next_due_date::TEXT, rs.end_date::TEXT
     FROM receivable_schedules rs
     JOIN receivable_accounts ra ON ra.id = rs.receivable_account_id
     WHERE rs.terminated_at IS NULL
       AND rs.archived_at IS NULL
       AND rs.paused_at IS NULL
       AND ra.archived_at IS NULL
       AND rs.next_due_date IS NOT NULL
       AND rs.next_due_date <= $1
     FOR UPDATE OF rs`,
    [istToday],
  );

  let generatedInstallmentsCount = 0;
  for (const sch of schedules.rows) {
    const dueDate = sch.next_due_date!;
    if (sch.end_date && dueDate > sch.end_date) continue;

    // Carry forward prior unpaid/overdue balance cleanly into opening_outstanding_paise
    const prior = await tx.query<{ id: string; outstanding_amount_paise: string }>(
      `SELECT id, outstanding_amount_paise::TEXT
       FROM receivable_installments
       WHERE receivable_account_id = $1 AND status IN ('DUE','OVERDUE','PARTIALLY_PAID')
       ORDER BY due_date DESC
       LIMIT 1`,
      [sch.receivable_account_id],
    );
    const openingPaise = prior.rows.length > 0 ? prior.rows[0].outstanding_amount_paise : "0";
    const nextDue = advanceScheduleDateIso(dueDate, sch.frequency);

    const inserted = await tx.query<{ id: string }>(
      `INSERT INTO receivable_installments (
         receivable_account_id, schedule_id, period_start, period_end, due_date,
         opening_outstanding_paise, scheduled_amount_paise, status
       ) VALUES ($1, $2, $3, $4, $3, $5, $6, 'DUE')
       ON CONFLICT (schedule_id, period_start, period_end) DO NOTHING
       RETURNING id`,
      [sch.receivable_account_id, sch.id, dueDate, dueDate, openingPaise, sch.expected_amount_paise],
    );

    if (inserted.rows.length > 0) {
      generatedInstallmentsCount++;
      if (sch.frequency === "ONE_TIME") {
        await tx.query(`UPDATE receivable_schedules SET next_due_date = NULL WHERE id = $1`, [sch.id]);
      } else {
        await tx.query(`UPDATE receivable_schedules SET next_due_date = $2 WHERE id = $1`, [
          sch.id,
          nextDue,
        ]);
      }
    }
  }

  // Flag overdue installments whose due date passed with positive outstanding
  await tx.query(
    `UPDATE receivable_installments
     SET status = 'OVERDUE'
     WHERE status IN ('DUE', 'PARTIALLY_PAID')
       AND due_date < $1
       AND outstanding_amount_paise > 0`,
    [istToday],
  );

  // 3. IST Daily Rollover & Calculation Snapshot (Section 5.4.2 / CT-014)
  const activeGoals = await tx.query<{
    id: string;
    user_id: string;
    target_amount_paise: string;
    end_date: string;
    progress_counts_self_reported: boolean;
  }>(
    `SELECT id, user_id, target_amount_paise::TEXT, end_date::TEXT, progress_counts_self_reported
     FROM savings_goals
     WHERE status IN ('ACTIVE','EXTENDED') AND archived_at IS NULL`,
  );

  let rolledOverGoalsCount = 0;
  for (const g of activeGoals.rows) {
    const sums = await tx.query<{ reported: string; verified: string }>(
      `SELECT
         COALESCE(SUM(amount_paise) FILTER (WHERE entry_type = 'SELF_REPORTED' AND entry_status = 'RECORDED'), 0)::TEXT AS reported,
         COALESCE(SUM(amount_paise) FILTER (WHERE entry_type = 'PARTNER_VERIFIED' AND entry_status = 'VERIFIED'), 0)::TEXT AS verified
       FROM savings_calendar_entries
       WHERE goal_id = $1`,
      [g.id],
    );
    const reported = BigInt(sums.rows[0]?.reported ?? "0");
    const verified = BigInt(sums.rows[0]?.verified ?? "0");
    const eligible = g.progress_counts_self_reported ? reported + verified : verified;
    const target = BigInt(g.target_amount_paise);

    const endMs = new Date(`${g.end_date}T00:00:00Z`).getTime();
    const todayMs = new Date(`${istToday}T00:00:00Z`).getTime();
    const remainingDays = Math.max(0, Math.ceil((endMs - todayMs) / 86_400_000));
    const dyn = calculateDynamicTarget(target, eligible, remainingDays);

    // Load latest persisted daily savings suggestion instead of hardcoding 0
    const sugRes = await tx.query<{ suggested_daily_paise: string }>(
      `SELECT suggested_daily_paise::TEXT
       FROM daily_savings_suggestions
       WHERE user_id = $1 AND suggestion_date <= $2
       ORDER BY suggestion_date DESC, revision DESC
       LIMIT 1`,
      [g.user_id, istToday],
    );
    const affordableDailyStr = sugRes.rows[0]?.suggested_daily_paise ?? "0";

    await tx.query(
      `INSERT INTO calculation_snapshots (
         user_id, goal_id, business_date, calculation_version, target_paise,
         self_reported_paise, verified_paise, remaining_paise, remaining_days,
         required_daily_paise, affordable_daily_paise, feasibility
       ) VALUES ($1,$2,$3,1,$4,$5,$6,$7,$8,$9,$10,$11)
       ON CONFLICT (goal_id, business_date, calculation_version) DO NOTHING`,
      [
        g.user_id,
        g.id,
        istToday,
        target.toString(),
        reported.toString(),
        verified.toString(),
        dyn.remainingPaise.toString(),
        dyn.remainingDays,
        dyn.requiredDailyPaise.toString(),
        affordableDailyStr,
        dyn.completed ? "COMPLETED" : dyn.deadlinePassed ? "DEADLINE_PASSED" : "ACTIVE",
      ],
    );
    rolledOverGoalsCount++;
  }

  // 4. Withdrawal SLA Escalation (Q-05)
  const overdueWithdrawals = await tx.query<{ id: string; user_id: string; status: string }>(
    `SELECT id, user_id, status::TEXT
     FROM withdrawal_requests
     WHERE status IN ('SUBMITTED','COOLING_OFF','UNDER_REVIEW','DUAL_APPROVAL_PENDING')
       AND sla_deadline_at < now()
     FOR UPDATE`,
  );
  for (const w of overdueWithdrawals.rows) {
    await tx.query(
      `UPDATE withdrawal_requests SET status = 'SLA_ESCALATED', updated_at = now() WHERE id = $1`,
      [w.id],
    );
    await appendAuditLog(tx, {
      actorType: "SYSTEM",
      action: "WITHDRAWAL_SLA_ESCALATED",
      resourceType: "WITHDRAWAL_REQUEST",
      resourceId: w.id,
      customerId: w.user_id,
      previousState: { status: w.status },
      newState: { status: "SLA_ESCALATED" },
      reason: "3-business-day SLA deadline reached",
    });
  }

  return {
    publishedOutboxCount: outbox.rows.length,
    generatedInstallmentsCount,
    rolledOverGoalsCount,
    escalatedWithdrawalsCount: overdueWithdrawals.rows.length,
  };
}
