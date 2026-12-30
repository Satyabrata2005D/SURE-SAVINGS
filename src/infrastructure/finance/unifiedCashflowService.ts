import type { DbExecutor } from "../db/client";
import {
  getIstTodayIso,
  summarizeEffectiveTransactions,
  type LedgerTransaction,
  type TransactionStatus,
  type TransactionType,
} from "../../domain/transactions/engine";
import { addIsoDays } from "../../domain/transactions/engine";
import type { BillCategory, BillCommitment, BillRecurrence, ExpectedIncomeEvent } from "../../domain/bills/engine";
import type { DailyRecordMarker, EarningReceiptStatus, EarningRecord } from "../../domain/earnings/engine";
import {
  calculateDailySavingsSuggestion,
  type DailySavingsSuggestionResult,
} from "../../domain/daily-suggestion/engine";
import { evaluateEmergencyShield, type EmergencyShieldResult, type EssentialBudgetRows } from "../../domain/shield/engine";
import { diffIsoDays } from "../../domain/transactions/engine";

/**
 * Recursively converts bigint fields to strings for safe JSON API responses.
 */
export function serializeJsonSafe<T>(value: T): unknown {
  if (typeof value === "bigint") return value.toString();
  if (Array.isArray(value)) return value.map(serializeJsonSafe);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = serializeJsonSafe(v);
    }
    return out;
  }
  return value;
}

export async function loadUserTransactions(
  tx: DbExecutor,
  userId: string,
): Promise<LedgerTransaction[]> {
  const res = await tx.query<{
    id: string;
    local_date: string;
    transaction_type: string;
    amount_paise: string;
    category: string;
    merchant_raw: string | null;
    merchant_normalized: string | null;
    account_label: string;
    status: string;
    external_reference: string | null;
    earning_entry_id: string | null;
    receivable_payment_id: string | null;
    bill_id: string | null;
    goal_id: string | null;
    calendar_entry_id: string | null;
    refund_of_transaction_id: string | null;
    reverses_transaction_id: string | null;
    duplicate_of_transaction_id: string | null;
    notes: string | null;
  }>(
    `SELECT id, local_date::TEXT, transaction_type, amount_paise::TEXT, category,
            merchant_raw, merchant_normalized, account_label, status, external_reference,
            earning_entry_id, receivable_payment_id, bill_id, goal_id, calendar_entry_id,
            refund_of_transaction_id, reverses_transaction_id, duplicate_of_transaction_id, notes
     FROM transactions
     WHERE user_id = $1
     ORDER BY local_date DESC, created_at DESC`,
    [userId],
  );

  return res.rows.map((r) => ({
    id: r.id,
    localDate: r.local_date,
    transactionType: r.transaction_type as TransactionType,
    amountPaise: BigInt(r.amount_paise),
    category: r.category,
    merchantRaw: r.merchant_raw,
    merchantNormalized: r.merchant_normalized,
    accountLabel: r.account_label,
    status: r.status as TransactionStatus,
    externalReference: r.external_reference,
    earningEntryId: r.earning_entry_id,
    receivablePaymentId: r.receivable_payment_id,
    billId: r.bill_id,
    goalId: r.goal_id,
    calendarEntryId: r.calendar_entry_id,
    refundOfTransactionId: r.refund_of_transaction_id,
    reversesTransactionId: r.reverses_transaction_id,
    duplicateOfTransactionId: r.duplicate_of_transaction_id,
    notes: r.notes,
  }));
}

export async function loadDailyMarkers(
  tx: DbExecutor,
  userId: string,
): Promise<{
  markers: DailyRecordMarker[];
  verifiedZeroDates: Set<string>;
  completeRecordDates: Set<string>;
}> {
  const res = await tx.query<{
    local_date: string;
    no_work_confirmed: boolean;
    zero_spend_confirmed: boolean;
    records_complete: boolean;
  }>(
    `SELECT local_date::TEXT, no_work_confirmed, zero_spend_confirmed, records_complete
     FROM daily_records
     WHERE user_id = $1
     ORDER BY local_date ASC`,
    [userId],
  );

  const verifiedZeroDates = new Set<string>();
  const completeRecordDates = new Set<string>();
  const markers: DailyRecordMarker[] = [];

  for (const r of res.rows) {
    markers.push({ localDate: r.local_date, noWorkConfirmed: r.no_work_confirmed });
    if (r.zero_spend_confirmed) verifiedZeroDates.add(r.local_date);
    if (r.records_complete) completeRecordDates.add(r.local_date);
  }
  return { markers, verifiedZeroDates, completeRecordDates };
}

export async function loadBillsAsCommitments(
  tx: DbExecutor,
  userId: string,
): Promise<BillCommitment[]> {
  const res = await tx.query<{
    id: string;
    title: string;
    category: string;
    expected_amount_paise: string;
    paid_amount_paise: string;
    is_variable: boolean;
    due_date: string;
    recurrence: string;
    month_end_policy: string;
    confirmed: boolean;
    is_essential: boolean;
    linked_goal_id: string | null;
    reminder_days_before: number | null;
  }>(
    `SELECT id, title, category, expected_amount_paise::TEXT, paid_amount_paise::TEXT,
            is_variable, due_date::TEXT, recurrence, month_end_policy, confirmed,
            is_essential, linked_goal_id, reminder_days_before
     FROM bills_commitments
     WHERE user_id = $1 AND archived_at IS NULL
     ORDER BY due_date ASC, created_at ASC`,
    [userId],
  );

  return res.rows.map((r) => ({
    id: r.id,
    title: r.title,
    category: r.category as BillCategory,
    expectedAmountPaise: BigInt(r.expected_amount_paise),
    paidAmountPaise: BigInt(r.paid_amount_paise),
    isVariable: r.is_variable,
    dueDate: r.due_date,
    recurrence: r.recurrence as BillRecurrence,
    monthEndPolicy: (r.month_end_policy === "FIXED_DAY" ? "FIXED_DAY" : "LAST_DAY"),
    confirmed: r.confirmed,
    isEssential: r.is_essential,
    linkedGoalId: r.linked_goal_id,
    reminderDaysBefore: r.reminder_days_before,
  }));
}

export async function loadExpectedClientReceipts(
  tx: DbExecutor,
  userId: string,
): Promise<ExpectedIncomeEvent[]> {
  const res = await tx.query<{
    id: string;
    payer_name: string;
    payment_purpose: string;
    due_date: string;
    expected_payment_date: string | null;
    outstanding_amount_paise: string;
  }>(
    `SELECT ri.id, ra.payer_name, ra.payment_purpose, ri.due_date::TEXT,
            ri.expected_payment_date::TEXT, ri.outstanding_amount_paise::TEXT
     FROM receivable_installments ri
     JOIN receivable_accounts ra ON ra.id = ri.receivable_account_id
     WHERE ra.user_id = $1
       AND ra.archived_at IS NULL
       AND ri.archived_at IS NULL
       AND ri.outstanding_amount_paise > 0
     ORDER BY COALESCE(ri.expected_payment_date, ri.due_date) ASC`,
    [userId],
  );

  return res.rows.map((r) => ({
    id: r.id,
    label: `${r.payer_name} — ${r.payment_purpose}`,
    expectedReceiptDate: r.expected_payment_date ?? r.due_date,
    amountPaise: BigInt(r.outstanding_amount_paise),
  }));
}

export async function loadEarningsRecords(
  tx: DbExecutor,
  userId: string,
  allTxs?: LedgerTransaction[],
): Promise<EarningRecord[]> {
  const txs = allTxs ?? (await loadUserTransactions(tx, userId));
  const res = await tx.query<{
    id: string;
    earning_date: string;
    source_name: string | null;
    source_label: string | null;
    amount_paise: string;
    receipt_status: string | null;
    expected_receipt_date: string | null;
    linked_invoice_installment_id: string | null;
  }>(
    `SELECT ie.id, ie.earning_date::TEXT, isrc.source_name, ie.source_label,
            ie.amount_paise::TEXT, ie.receipt_status, ie.expected_receipt_date::TEXT,
            ie.linked_invoice_installment_id
     FROM income_entries ie
     LEFT JOIN income_sources isrc ON isrc.id = ie.income_source_id
     WHERE ie.user_id = $1
     ORDER BY ie.earning_date DESC, ie.created_at DESC`,
    [userId],
  );

  // Receipts linked by earning_entry_id (exclude reversed / duplicate rows)
  const reversedIds = new Set(
    txs.filter((t) => t.reversesTransactionId).map((t) => t.reversesTransactionId!),
  );
  const receiptsByEarning = new Map<string, EarningRecord["receipts"]>();
  for (const t of txs) {
    if (
      t.status !== "POSTED" ||
      t.transactionType !== "INCOME_RECEIPT" ||
      t.duplicateOfTransactionId ||
      t.reversesTransactionId ||
      reversedIds.has(t.id) ||
      !t.earningEntryId
    ) {
      continue;
    }
    const arr = receiptsByEarning.get(t.earningEntryId) ?? [];
    arr.push({
      transactionId: t.id,
      receiptDate: t.localDate,
      amountPaise: t.amountPaise,
    });
    receiptsByEarning.set(t.earningEntryId, arr);
  }

  return res.rows.map((r) => {
    const receipts = receiptsByEarning.get(r.id) ?? [];
    const totalRecv = receipts.reduce((s, x) => s + x.amountPaise, 0n);
    const earned = BigInt(r.amount_paise);
    const computedStatus: EarningReceiptStatus =
      totalRecv >= earned && earned > 0n
        ? "PAID_NOW"
        : totalRecv > 0n
          ? "PARTIAL"
          : (r.receipt_status as EarningReceiptStatus) || "UNPAID";

    return {
      id: r.id,
      workDate: r.earning_date,
      sourceLabel: r.source_label || r.source_name || "Freelance Work",
      amountEarnedPaise: earned,
      receiptStatus: computedStatus,
      expectedReceiptDate: r.expected_receipt_date,
      linkedInvoiceInstallmentId: r.linked_invoice_installment_id,
      receipts,
    };
  });
}

export async function loadCashAndEmergencyContext(
  tx: DbExecutor,
  userId: string,
  allTxs?: LedgerTransaction[],
): Promise<{
  istToday: string;
  openingCashPaise: bigint | null;
  availableCashPaise: bigint;
  accessibleEmergencyReservePaise: bigint;
  lockedEmergencyDisclosedPaise: bigint;
  planningPeriodDays: number;
  planningBufferPaise: bigint;
  lastBalanceUpdatedAt: string | null;
  hasConfirmedCash: boolean;
}> {
  const istToday = getIstTodayIso();
  const txs = allTxs ?? (await loadUserTransactions(tx, userId));
  const summary = summarizeEffectiveTransactions(txs);

  const profRes = await tx.query<{
    unallocated_cash_paise: string | null;
    planning_period_days: number | null;
    planning_buffer_paise: string | null;
    last_balance_updated_at: string | null;
  }>(
    `SELECT unallocated_cash_paise::TEXT, planning_period_days,
            planning_buffer_paise::TEXT, last_balance_updated_at::TEXT
     FROM user_profiles WHERE user_id = $1`,
    [userId],
  );
  const prof = profRes.rows[0];
  const openingCashPaise =
    prof?.unallocated_cash_paise !== null && prof?.unallocated_cash_paise !== undefined
      ? BigInt(prof.unallocated_cash_paise)
      : null;

  const availableCashPaise = (openingCashPaise ?? 0n) + summary.netCashDeltaPaise;

  // Q1: Accessible emergency reserve = pockets with no lock OR maturity_date <= today
  const emRes = await tx.query<{
    id: string;
    lock_period_days: number;
    maturity_date: string | null;
    withdrawn_amount_paise: string;
    funded_paise: string;
  }>(
    `SELECT ep.id, COALESCE(ep.lock_period_days, 0) AS lock_period_days,
            ep.maturity_date::TEXT,
            COALESCE(ep.withdrawn_amount_paise, 0)::TEXT AS withdrawn_amount_paise,
            COALESCE((
              SELECT SUM(lp.amount_paise)
              FROM ledger_journal_entries lje
              JOIN ledger_postings lp ON lp.journal_entry_id = lje.id
              JOIN ledger_accounts la ON la.id = lp.account_id
              WHERE lje.owner_user_id = ep.user_id
                AND lje.source_type = 'EMERGENCY_POCKET'
                AND (lje.source_reference = ep.id::TEXT OR lje.source_reference LIKE ep.id::TEXT || ':%')
                AND lje.status = 'POSTED'
                AND la.account_code = '2002-EMERGENCY-RESERVE'
                AND lp.side = 'CREDIT'
            ), 0)::TEXT AS funded_paise
     FROM emergency_pockets ep
     WHERE ep.user_id = $1 AND ep.archived_at IS NULL`,
    [userId],
  );

  let accessibleEmergencyReservePaise = 0n;
  let lockedEmergencyDisclosedPaise = 0n;
  for (const p of emRes.rows) {
    const funded = BigInt(p.funded_paise || "0");
    const withdrawn = BigInt(p.withdrawn_amount_paise || "0");
    const remaining = funded > withdrawn ? funded - withdrawn : 0n;
    const isUnlocked = !p.maturity_date || p.lock_period_days === 0 || p.maturity_date <= istToday;
    if (isUnlocked) {
      accessibleEmergencyReservePaise += remaining;
    } else {
      lockedEmergencyDisclosedPaise += remaining;
    }
  }

  return {
    istToday,
    openingCashPaise,
    availableCashPaise,
    accessibleEmergencyReservePaise,
    lockedEmergencyDisclosedPaise,
    planningPeriodDays: Math.max(1, Number(prof?.planning_period_days ?? 7)),
    planningBufferPaise: BigInt(prof?.planning_buffer_paise ?? "0"),
    lastBalanceUpdatedAt: prof?.last_balance_updated_at ?? null,
    hasConfirmedCash: openingCashPaise !== null || txs.length > 0,
  };
}

export async function loadShieldStatus(
  tx: DbExecutor,
  userId: string,
  cashCtx?: Awaited<ReturnType<typeof loadCashAndEmergencyContext>>,
): Promise<{
  config: {
    coverageMonthsTenths: number;
    alertThresholdDays: number;
    alertActive: boolean;
    sourceMode: "MANUAL_BUDGET" | "COMPLETE_MONTHS_AVG";
    selectedMonths: string[];
    budgetRows: EssentialBudgetRows;
    essentialsConfirmedAt: string | null;
  };
  shield: EmergencyShieldResult;
}> {
  const ctx = cashCtx ?? (await loadCashAndEmergencyContext(tx, userId));
  const cfgRes = await tx.query<{
    coverage_months_tenths: number;
    alert_threshold_days: number;
    alert_active: boolean;
    source_mode: string;
    selected_months: string[];
    monthly_budget_rows: Record<string, string>;
    essentials_confirmed_at: string | null;
  }>(
    `SELECT coverage_months_tenths, alert_threshold_days, alert_active, source_mode,
            selected_months, monthly_budget_rows, essentials_confirmed_at::TEXT
     FROM emergency_shield_config WHERE user_id = $1`,
    [userId],
  );
  const cfg = cfgRes.rows[0];
  const rawRows = (cfg?.monthly_budget_rows ?? {}) as Record<string, string>;
  const budgetRows: EssentialBudgetRows = {
    housingPaise: BigInt(rawRows.housingPaise ?? "0"),
    groceriesPaise: BigInt(rawRows.groceriesPaise ?? "0"),
    utilitiesPaise: BigInt(rawRows.utilitiesPaise ?? "0"),
    transportPaise: BigInt(rawRows.transportPaise ?? "0"),
    medicinesPaise: BigInt(rawRows.medicinesPaise ?? "0"),
    otherPaise: BigInt(rawRows.otherPaise ?? "0"),
  };

  const coverageMonthsTenths = Number(cfg?.coverage_months_tenths ?? 20);
  const alertThresholdDays = Number(cfg?.alert_threshold_days ?? 15);
  const sourceMode: "MANUAL_BUDGET" | "COMPLETE_MONTHS_AVG" =
    cfg?.source_mode === "COMPLETE_MONTHS_AVG" ? "COMPLETE_MONTHS_AVG" : "MANUAL_BUDGET";
  const selectedMonths = Array.isArray(cfg?.selected_months) ? cfg.selected_months : [];

  let completeMonthsAveragePaise: bigint | null = null;
  if (sourceMode === "COMPLETE_MONTHS_AVG" && selectedMonths.length > 0) {
    const txs = await loadUserTransactions(tx, userId);
    let total = 0n;
    for (const ym of selectedMonths) {
      const mSum = summarizeEffectiveTransactions(txs, {
        fromDate: `${ym}-01`,
        toDate: `${ym}-31`,
      });
      total += mSum.netExpensesPaise > 0n ? mSum.netExpensesPaise : 0n;
    }
    completeMonthsAveragePaise = total / BigInt(selectedMonths.length);
  }

  const shield = evaluateEmergencyShield({
    budgetRows,
    completeMonthsAveragePaise,
    sourceMode,
    coverageMonthsTenths,
    accessibleReservePaise: ctx.accessibleEmergencyReservePaise,
    lockedReserveDisclosedPaise: ctx.lockedEmergencyDisclosedPaise,
    alertThresholdDays,
    previousAlertActive: Boolean(cfg?.alert_active),
  });

  return {
    config: {
      coverageMonthsTenths,
      alertThresholdDays,
      alertActive: shield.alertActive,
      sourceMode,
      selectedMonths,
      budgetRows,
      essentialsConfirmedAt: cfg?.essentials_confirmed_at ?? null,
    },
    shield,
  };
}

export async function computeAndPersistDailySuggestion(
  tx: DbExecutor,
  userId: string,
  options?: { persist?: boolean; planningPeriodDays?: number; bufferPaise?: bigint },
): Promise<DailySavingsSuggestionResult & { revision: number; suggestionId: string | null }> {
  const txs = await loadUserTransactions(tx, userId);
  const cashCtx = await loadCashAndEmergencyContext(tx, userId, txs);
  const bills = await loadBillsAsCommitments(tx, userId);
  const { shield } = await loadShieldStatus(tx, userId, cashCtx);

  const periodDays = options?.planningPeriodDays ?? cashCtx.planningPeriodDays;
  const bufferPaise = options?.bufferPaise ?? cashCtx.planningBufferPaise;
  const periodEndDate = addIsoDays(cashCtx.istToday, periodDays - 1);

  const obligations = bills
    .filter((b) => b.confirmed && b.dueDate <= periodEndDate)
    .map((b) => {
      const unpaid = b.expectedAmountPaise > b.paidAmountPaise ? b.expectedAmountPaise - b.paidAmountPaise : 0n;
      return {
        id: b.id,
        label: b.title,
        amountPaise: unpaid,
        dueDate: b.dueDate,
        linkedBillId: b.id,
        kind: "BILL_COMMITMENT" as const,
      };
    })
    .filter((o) => o.amountPaise > 0n);

  // Upcoming daily essentials excluding rent/utilities if already covered as bills
  const upcomingEssentialsPaise =
    shield.status === "READY"
      ? shield.dailyEssentialsPaise * BigInt(periodDays)
      : 0n;

  const daysRemainingInclToday = Math.max(1, diffIsoDays(cashCtx.istToday, periodEndDate) + 1);

  const suggestion = calculateDailySavingsSuggestion({
    suggestionDate: cashCtx.istToday,
    planningPeriodDays: periodDays,
    daysRemainingInclToday,
    availableCashPaise: cashCtx.availableCashPaise,
    upcomingEssentialsPaise,
    obligations,
    bufferPaise,
  });

  if (options?.persist === false) {
    return { ...suggestion, revision: 0, suggestionId: null };
  }

  const latestRes = await tx.query<{
    id: string;
    revision: number;
    suggested_daily_paise: string;
    available_cash_paise: string;
    unpaid_commitments_paise: string;
    protected_essentials_paise: string;
    buffer_paise: string;
    planning_period_days: number;
  }>(
    `SELECT id, revision, suggested_daily_paise::TEXT, available_cash_paise::TEXT,
            unpaid_commitments_paise::TEXT, protected_essentials_paise::TEXT,
            buffer_paise::TEXT, planning_period_days
     FROM daily_savings_suggestions
     WHERE user_id = $1 AND suggestion_date = $2
     ORDER BY revision DESC LIMIT 1`,
    [userId, cashCtx.istToday],
  );
  const latest = latestRes.rows[0];
  const isUnchanged =
    latest &&
    BigInt(latest.suggested_daily_paise) === suggestion.suggestedDailyPaise &&
    BigInt(latest.available_cash_paise) === suggestion.availableCashPaise &&
    BigInt(latest.unpaid_commitments_paise) === suggestion.unpaidCommitmentsPaise &&
    BigInt(latest.protected_essentials_paise) === suggestion.protectedEssentialsPaise &&
    BigInt(latest.buffer_paise) === suggestion.bufferPaise &&
    Number(latest.planning_period_days) === suggestion.planningPeriodDays;

  if (isUnchanged && latest) {
    return { ...suggestion, revision: latest.revision, suggestionId: latest.id };
  }

  const nextRev = (latest?.revision ?? 0) + 1;
  const ins = await tx.query<{ id: string }>(
    `INSERT INTO daily_savings_suggestions (
       user_id, suggestion_date, revision, planning_period_days, period_end_date,
       days_remaining_incl_today, available_cash_paise, protected_essentials_paise,
       unpaid_commitments_paise, buffer_paise, unallocated_remainder_paise,
       suggested_daily_paise, inputs_json, assumptions_json
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb,$14::jsonb)
     RETURNING id`,
    [
      userId,
      suggestion.suggestionDate,
      nextRev,
      suggestion.planningPeriodDays,
      suggestion.periodEndDate,
      suggestion.daysRemainingInclToday,
      suggestion.availableCashPaise.toString(),
      suggestion.protectedEssentialsPaise.toString(),
      suggestion.unpaidCommitmentsPaise.toString(),
      suggestion.bufferPaise.toString(),
      suggestion.freeCashBeforeDivisionPaise.toString(),
      suggestion.suggestedDailyPaise.toString(),
      JSON.stringify({
        obligations: suggestion.deduplicatedObligations.map((o) => ({
          id: o.id,
          label: o.label,
          amountPaise: o.amountPaise.toString(),
          dueDate: o.dueDate,
        })),
      }),
      JSON.stringify(suggestion.assumptions),
    ],
  );

  return { ...suggestion, revision: nextRev, suggestionId: ins.rows[0].id };
}
