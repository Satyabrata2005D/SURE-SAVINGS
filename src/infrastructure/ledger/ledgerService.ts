import crypto from "node:crypto";
import type { DbExecutor } from "../db/client";
import { validateBalancedJournal, type LedgerBookType, type PostingSide } from "../../domain/ledger/engine";
import { appendAuditLog } from "../security/audit";
import { getCurrentEnvironmentMode } from "../../integrations/financial-provider";

export interface UserBookAccounts {
  books: Record<LedgerBookType, string>;
  accounts: {
    custodyAssetId: string;
    goalLiabilityId: string;
    emergencyLiabilityId: string;
    commitmentLiabilityId: string;
    memoAssetId: string;
    memoEquityId: string;
  };
}

export async function ensureUserLedgerBooks(
  tx: DbExecutor,
  userId: string,
): Promise<UserBookAccounts> {
  const env = getCurrentEnvironmentMode();
  const bookTypes: LedgerBookType[] = ["TRACKING_MEMO", "CUSTODY_MIRROR", "EMERGENCY_FUND", "COMMITMENT"];
  const books = {} as Record<LedgerBookType, string>;

  for (const bt of bookTypes) {
    const existing = await tx.query<{ id: string }>(
      `SELECT id FROM ledger_books WHERE owner_user_id = $1 AND book_type = $2 LIMIT 1`,
      [userId, bt],
    );
    if (existing.rows.length > 0) {
      books[bt] = existing.rows[0].id;
    } else {
      const ins = await tx.query<{ id: string }>(
        `INSERT INTO ledger_books (owner_user_id, book_type, currency_code, environment)
         VALUES ($1, $2, 'INR', $3) RETURNING id`,
        [userId, bt, env],
      );
      books[bt] = ins.rows[0].id;
    }
  }

  async function ensureAccount(
    bookId: string,
    code: string,
    name: string,
    cls: "ASSET" | "LIABILITY" | "EQUITY" | "MEMORANDUM",
    normalSide: PostingSide,
  ): Promise<string> {
    const found = await tx.query<{ id: string }>(
      `SELECT id FROM ledger_accounts WHERE ledger_book_id = $1 AND account_code = $2`,
      [bookId, code],
    );
    if (found.rows.length > 0) return found.rows[0].id;
    const ins = await tx.query<{ id: string }>(
      `INSERT INTO ledger_accounts (ledger_book_id, owner_user_id, account_code, account_name, account_class, normal_side)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
      [bookId, userId, code, name, cls, normalSide],
    );
    return ins.rows[0].id;
  }

  const custodyAssetId = await ensureAccount(
    books.CUSTODY_MIRROR,
    "1001-CUSTODY-ASSET",
    "Partner / Simulated Custody Mirror Asset",
    "ASSET",
    "DEBIT",
  );
  const goalLiabilityId = await ensureAccount(
    books.CUSTODY_MIRROR,
    "2001-GOAL-VERIFIED",
    "Verified Goal Deposits Liability",
    "LIABILITY",
    "CREDIT",
  );
  const emergencyLiabilityId = await ensureAccount(
    books.EMERGENCY_FUND,
    "2002-EMERGENCY-RESERVE",
    "Verified Emergency Reserve Balance",
    "LIABILITY",
    "CREDIT",
  );
  const emergencyAssetId = await ensureAccount(
    books.EMERGENCY_FUND,
    "1002-EMERGENCY-CUSTODY",
    "Emergency Partner Custody Asset",
    "ASSET",
    "DEBIT",
  );
  const commitmentAssetId = await ensureAccount(
    books.COMMITMENT,
    "1003-COMMITMENT-CUSTODY",
    "Locked Commitment Partner Custody Asset",
    "ASSET",
    "DEBIT",
  );
  const commitmentLiabilityId = await ensureAccount(
    books.COMMITMENT,
    "2003-COMMITMENT-LOCKED",
    "Locked Commitment Liability",
    "LIABILITY",
    "CREDIT",
  );
  const memoAssetId = await ensureAccount(
    books.TRACKING_MEMO,
    "9001-MEMO-TRACKING-DR",
    "Self-Reported Activity Memo (Non-Custodial)",
    "MEMORANDUM",
    "DEBIT",
  );
  const memoEquityId = await ensureAccount(
    books.TRACKING_MEMO,
    "9002-MEMO-TRACKING-CR",
    "Self-Reported Activity Offset (Non-Custodial)",
    "MEMORANDUM",
    "CREDIT",
  );

  void emergencyAssetId;
  void commitmentAssetId;

  return {
    books,
    accounts: {
      custodyAssetId,
      goalLiabilityId,
      emergencyLiabilityId,
      commitmentLiabilityId,
      memoAssetId,
      memoEquityId,
    },
  };
}

export async function postBalancedJournalInTx(
  tx: DbExecutor,
  params: {
    ledgerBookId: string;
    bookType: LedgerBookType;
    ownerUserId: string;
    journalType: string;
    sourceType: string;
    sourceReference: string;
    idempotencyKey: string;
    description: string;
    initiatedBy: string;
    reversesJournalId?: string | null;
    postings: Array<{
      accountId: string;
      accountCode: string;
      side: PostingSide;
      amountPaise: bigint;
    }>;
  },
): Promise<{ journalId: string; journalReference: string }> {
  validateBalancedJournal({
    ledgerBookId: params.ledgerBookId,
    bookType: params.bookType,
    currency: "INR",
    postings: params.postings.map((p) => ({
      ...p,
      ledgerBookId: params.ledgerBookId,
      currency: "INR",
    })),
  });

  const existing = await tx.query<{ id: string; journal_reference: string }>(
    `SELECT id, journal_reference
     FROM ledger_journal_entries
     WHERE ledger_book_id = $1 AND idempotency_key = $2`,
    [params.ledgerBookId, params.idempotencyKey],
  );
  if (existing.rows.length > 0) {
    return { journalId: existing.rows[0].id, journalReference: existing.rows[0].journal_reference };
  }

  const journalReference = `JRN-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
  const jRes = await tx.query<{ id: string }>(
    `INSERT INTO ledger_journal_entries (
      ledger_book_id, owner_user_id, journal_reference, journal_type, source_type,
      source_reference, idempotency_key, status, description, reverses_journal_id, initiated_by
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,'DRAFT',$8,$9,$10)
    RETURNING id`,
    [
      params.ledgerBookId,
      params.ownerUserId,
      journalReference,
      params.journalType,
      params.sourceType,
      params.sourceReference,
      params.idempotencyKey,
      params.description,
      params.reversesJournalId ?? null,
      params.initiatedBy,
    ],
  );
  const journalId = jRes.rows[0].id;

  for (let i = 0; i < params.postings.length; i++) {
    const p = params.postings[i];
    await tx.query(
      `INSERT INTO ledger_postings (journal_entry_id, account_id, line_number, side, amount_paise, currency_code)
       VALUES ($1, $2, $3, $4, $5, 'INR')`,
      [journalId, p.accountId, i + 1, p.side, p.amountPaise.toString()],
    );
  }

  await tx.query(`SELECT post_ledger_journal($1)`, [journalId]);
  return { journalId, journalReference };
}

export interface SixBalancesResult {
  plannedAllocationPaise: string;
  selfReportedSavingsPaise: string;
  pendingDepositPaise: string;
  verifiedDepositedBalancePaise: string;
  availableEmergencyBalancePaise: string;
  lockedCommitmentBalancePaise: string;
  asOf: string;
}

/**
 * Section 3.2 & 3.13: Authoritative 6-balance computation directly from PostgreSQL tables & posted ledger entries.
 */
export async function computeAndSnapshotSixBalances(
  tx: DbExecutor,
  userId: string,
  persistSnapshot = false,
): Promise<SixBalancesResult> {
  // 1. Planned allocation: sum of current non-archived goal allocations
  const plannedRes = await tx.query<{ total: string }>(
    `SELECT COALESCE(SUM(gca.allocated_amount_paise), 0)::TEXT AS total
     FROM goal_category_allocations gca
     JOIN savings_goals sg ON sg.id = gca.goal_id
     WHERE sg.user_id = $1 AND sg.archived_at IS NULL AND sg.status NOT IN ('CANCELLED','ARCHIVED')
       AND gca.archived_at IS NULL AND gca.effective_to IS NULL`,
    [userId],
  );

  // 2. Self-reported savings (strictly separated from verified custody!)
  const selfRes = await tx.query<{ total: string }>(
    `SELECT COALESCE(SUM(amount_paise), 0)::TEXT AS total
     FROM savings_calendar_entries
     WHERE user_id = $1 AND entry_type = 'SELF_REPORTED' AND entry_status IN ('RECORDED','VERIFIED')`,
    [userId],
  );

  // 3. Pending deposits (INITIATED / PENDING / PROCESSING)
  const pendingRes = await tx.query<{ total: string }>(
    `SELECT COALESCE(SUM(amount_paise), 0)::TEXT AS total
     FROM deposit_intents
     WHERE user_id = $1 AND status IN ('INITIATED','PENDING','PROCESSING')`,
    [userId],
  );

  // 4. Verified ledger balances across Custody Mirror, Emergency Fund, and Commitment books
  async function computeLiabilityNet(bookType: LedgerBookType, accountCode: string): Promise<bigint> {
    const res = await tx.query<{ credits: string; debits: string }>(
      `SELECT
         COALESCE(SUM(lp.amount_paise) FILTER (WHERE lp.side = 'CREDIT'), 0)::TEXT AS credits,
         COALESCE(SUM(lp.amount_paise) FILTER (WHERE lp.side = 'DEBIT'), 0)::TEXT AS debits
       FROM ledger_postings lp
       JOIN ledger_journal_entries lje ON lje.id = lp.journal_entry_id
       JOIN ledger_accounts la ON la.id = lp.account_id
       JOIN ledger_books lb ON lb.id = lje.ledger_book_id
       WHERE lje.owner_user_id = $1
         AND lje.status = 'POSTED'
         AND lb.book_type = $2
         AND la.account_code = $3`,
      [userId, bookType, accountCode],
    );
    const credits = BigInt(res.rows[0]?.credits ?? "0");
    const debits = BigInt(res.rows[0]?.debits ?? "0");
    return credits > debits ? credits - debits : 0n;
  }

  const goalVerified = await computeLiabilityNet("CUSTODY_MIRROR", "2001-GOAL-VERIFIED");
  const emergencyAvailable = await computeLiabilityNet("EMERGENCY_FUND", "2002-EMERGENCY-RESERVE");
  const commitmentLocked = await computeLiabilityNet("COMMITMENT", "2003-COMMITMENT-LOCKED");
  const totalVerified = goalVerified + emergencyAvailable + commitmentLocked;

  const asOf = new Date().toISOString();
  const result: SixBalancesResult = {
    plannedAllocationPaise: plannedRes.rows[0]?.total ?? "0",
    selfReportedSavingsPaise: selfRes.rows[0]?.total ?? "0",
    pendingDepositPaise: pendingRes.rows[0]?.total ?? "0",
    verifiedDepositedBalancePaise: totalVerified.toString(),
    availableEmergencyBalancePaise: emergencyAvailable.toString(),
    lockedCommitmentBalancePaise: commitmentLocked.toString(),
    asOf,
  };

  if (persistSnapshot) {
    await tx.query(
      `INSERT INTO user_financial_balance_snapshots (
         user_id, as_of, planned_allocation_paise, self_reported_savings_paise,
         pending_deposit_paise, verified_deposited_balance_paise,
         available_emergency_balance_paise, locked_commitment_balance_paise,
         calculation_version, source_watermark
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,1,$2)`,
      [
        userId,
        asOf,
        result.plannedAllocationPaise,
        result.selfReportedSavingsPaise,
        result.pendingDepositPaise,
        result.verifiedDepositedBalancePaise,
        result.availableEmergencyBalancePaise,
        result.lockedCommitmentBalancePaise,
      ],
    );
  }

  return result;
}

/**
 * Section 9.4.2 / CT-001: Idempotent Webhook Ingestion & Ledger Posting.
 */
export async function processVerifiedDepositEvent(
  tx: DbExecutor,
  params: {
    providerName: string;
    providerEventId: string;
    eventType: "SUCCEEDED" | "FAILED" | "REVERSED" | "REFUNDED";
    providerTransactionReference: string;
    amountPaise: bigint;
    signatureVerified: boolean;
    sanitizedPayload: Record<string, unknown>;
  },
): Promise<{ status: "PROCESSED" | "DUPLICATE" | "UNMATCHED"; journalReference?: string }> {
  const existingEvent = await tx.query<{ id: string; processing_state: string }>(
    `SELECT id, processing_state FROM provider_webhook_events
     WHERE provider_name = $1 AND provider_event_id = $2`,
    [params.providerName, params.providerEventId],
  );
  if (existingEvent.rows.length > 0 && existingEvent.rows[0].processing_state === "PROCESSED") {
    return { status: "DUPLICATE" };
  }

  const payloadHash = crypto
    .createHash("sha256")
    .update(JSON.stringify(params.sanitizedPayload))
    .digest("hex");

  await tx.query(
    `INSERT INTO provider_webhook_events (
       provider_name, provider_event_id, event_type, provider_transaction_reference,
       signature_verified, payload_hash, sanitized_payload, provider_event_at, processing_state
     ) VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,now(),'PROCESSING')
     ON CONFLICT (provider_name, provider_event_id) DO NOTHING`,
    [
      params.providerName,
      params.providerEventId,
      params.eventType,
      params.providerTransactionReference,
      params.signatureVerified,
      payloadHash,
      JSON.stringify(params.sanitizedPayload),
    ],
  );

  const intentRes = await tx.query<{
    id: string;
    user_id: string;
    goal_id: string | null;
    emergency_pocket_id: string | null;
    protected_commitment_id: string | null;
    amount_paise: string;
    status: string;
    environment: string;
  }>(
    `SELECT id, user_id, goal_id, emergency_pocket_id, protected_commitment_id, amount_paise::TEXT, status::TEXT, environment::TEXT
     FROM deposit_intents
     WHERE provider_name = $1 AND provider_intent_reference = $2
     FOR UPDATE`,
    [params.providerName, params.providerTransactionReference],
  );

  if (intentRes.rows.length === 0) {
    await tx.query(
      `INSERT INTO reconciliation_cases (provider_name, provider_transaction_reference, provider_amount_paise, reconciliation_result)
       VALUES ($1, $2, $3, 'MISSING_INTERNAL_RECORD')`,
      [params.providerName, params.providerTransactionReference, params.amountPaise.toString()],
    );
    await tx.query(
      `UPDATE provider_webhook_events SET processing_state = 'PROCESSED', processed_at = now()
       WHERE provider_name = $1 AND provider_event_id = $2`,
      [params.providerName, params.providerEventId],
    );
    return { status: "UNMATCHED" };
  }

  const intent = intentRes.rows[0];
  const expectedAmount = BigInt(intent.amount_paise);
  if (expectedAmount !== params.amountPaise) {
    await tx.query(
      `INSERT INTO reconciliation_cases (provider_name, provider_transaction_reference, user_id, expected_amount_paise, provider_amount_paise, reconciliation_result)
       VALUES ($1, $2, $3, $4, $5, 'AMOUNT_MISMATCH')`,
      [
        params.providerName,
        params.providerTransactionReference,
        intent.user_id,
        expectedAmount.toString(),
        params.amountPaise.toString(),
      ],
    );
    await tx.query(
      `UPDATE provider_webhook_events SET processing_state = 'PROCESSED', processed_at = now()
       WHERE provider_name = $1 AND provider_event_id = $2`,
      [params.providerName, params.providerEventId],
    );
    return { status: "UNMATCHED" };
  }

  if (params.eventType === "FAILED") {
    if (intent.status === "SUCCEEDED") {
      // Late failure cannot overwrite reconciled success -> flag reconciliation
      await tx.query(
        `INSERT INTO reconciliation_cases (provider_name, provider_transaction_reference, user_id, expected_amount_paise, provider_amount_paise, reconciliation_result)
         VALUES ($1, $2, $3, $4, $5, 'MANUAL_REVIEW')`,
        [
          params.providerName,
          params.providerTransactionReference,
          intent.user_id,
          expectedAmount.toString(),
          params.amountPaise.toString(),
        ],
      );
    } else {
      await tx.query(
        `UPDATE deposit_intents SET status = 'FAILED', failed_at = now() WHERE id = $1`,
        [intent.id],
      );
    }
    await tx.query(
      `UPDATE provider_webhook_events SET processing_state = 'PROCESSED', processed_at = now()
       WHERE provider_name = $1 AND provider_event_id = $2`,
      [params.providerName, params.providerEventId],
    );
    return { status: "PROCESSED" };
  }

  const setup = await ensureUserLedgerBooks(tx, intent.user_id);

  let bookId = setup.books.CUSTODY_MIRROR;
  let bookType: LedgerBookType = "CUSTODY_MIRROR";
  let debitAccId = setup.accounts.custodyAssetId;
  let debitCode = "1001-CUSTODY-ASSET";
  let creditAccId = setup.accounts.goalLiabilityId;
  let creditCode = "2001-GOAL-VERIFIED";

  if (intent.emergency_pocket_id) {
    bookId = setup.books.EMERGENCY_FUND;
    bookType = "EMERGENCY_FUND";
    const emAsset = await tx.query<{ id: string }>(
      `SELECT id FROM ledger_accounts WHERE ledger_book_id = $1 AND account_code = '1002-EMERGENCY-CUSTODY'`,
      [bookId],
    );
    debitAccId = emAsset.rows[0].id;
    debitCode = "1002-EMERGENCY-CUSTODY";
    creditAccId = setup.accounts.emergencyLiabilityId;
    creditCode = "2002-EMERGENCY-RESERVE";
  } else if (intent.protected_commitment_id) {
    bookId = setup.books.COMMITMENT;
    bookType = "COMMITMENT";
    const cmAsset = await tx.query<{ id: string }>(
      `SELECT id FROM ledger_accounts WHERE ledger_book_id = $1 AND account_code = '1003-COMMITMENT-CUSTODY'`,
      [bookId],
    );
    debitAccId = cmAsset.rows[0].id;
    debitCode = "1003-COMMITMENT-CUSTODY";
    creditAccId = setup.accounts.commitmentLiabilityId;
    creditCode = "2003-COMMITMENT-LOCKED";
  }

  if (params.eventType === "REVERSED" || params.eventType === "REFUNDED") {
    const revJournal = await postBalancedJournalInTx(tx, {
      ledgerBookId: bookId,
      bookType,
      ownerUserId: intent.user_id,
      journalType: params.eventType,
      sourceType: "DEPOSIT_REVERSAL",
      sourceReference: `${params.providerTransactionReference}-${params.eventType}`,
      idempotencyKey: `WEBHOOK-${params.providerName}-${params.providerEventId}`,
      description: `${params.eventType} (${intent.environment}) for ${params.providerTransactionReference}`,
      initiatedBy: intent.user_id,
      postings: [
        { accountId: creditAccId, accountCode: creditCode, side: "DEBIT", amountPaise: expectedAmount },
        { accountId: debitAccId, accountCode: debitCode, side: "CREDIT", amountPaise: expectedAmount },
      ],
    });
    await tx.query(`UPDATE deposit_intents SET status = $2 WHERE id = $1`, [intent.id, params.eventType]);
    await tx.query(
      `UPDATE savings_calendar_entries SET entry_status = $2, updated_at = now()
       WHERE provider_name = $1 AND partner_transaction_reference = $3`,
      [params.providerName, params.eventType, params.providerTransactionReference],
    );
    await computeAndSnapshotSixBalances(tx, intent.user_id, true);
    await tx.query(
      `UPDATE provider_webhook_events SET processing_state = 'PROCESSED', processed_at = now()
       WHERE provider_name = $1 AND provider_event_id = $2`,
      [params.providerName, params.providerEventId],
    );
    return { status: "PROCESSED", journalReference: revJournal.journalReference };
  }

  // SUCCEEDED deposit -> update intent + post balanced journal + snapshot
  const journal = await postBalancedJournalInTx(tx, {
    ledgerBookId: bookId,
    bookType,
    ownerUserId: intent.user_id,
    journalType: "VERIFIED_DEPOSIT",
    sourceType: "DEPOSIT_INTENT",
    sourceReference: params.providerTransactionReference,
    idempotencyKey: `WEBHOOK-${params.providerName}-${params.providerEventId}`,
    description: `Partner verified deposit (${intent.environment}) ref ${params.providerTransactionReference}`,
    initiatedBy: intent.user_id,
    postings: [
      { accountId: debitAccId, accountCode: debitCode, side: "DEBIT", amountPaise: expectedAmount },
      { accountId: creditAccId, accountCode: creditCode, side: "CREDIT", amountPaise: expectedAmount },
    ],
  });

  await tx.query(
    `UPDATE deposit_intents SET status = 'SUCCEEDED', confirmed_at = now() WHERE id = $1`,
    [intent.id],
  );

  // If linked to a goal, also insert PARTNER_VERIFIED calendar entry if goal has an active category
  if (intent.goal_id) {
    const catRes = await tx.query<{ id: string }>(
      `SELECT id FROM goal_categories WHERE goal_id = $1 AND archived_at IS NULL ORDER BY created_at ASC LIMIT 1`,
      [intent.goal_id],
    );
    if (catRes.rows.length > 0) {
      const istToday = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
      await tx.query(
        `INSERT INTO savings_calendar_entries (
           user_id, goal_id, category_id, entry_date, amount_paise, entry_type,
           entry_status, partner_transaction_reference, provider_name, verification_timestamp,
           journal_entry_id, notes
         ) VALUES ($1,$2,$3,$4,$5,'PARTNER_VERIFIED','VERIFIED',$6,$7,now(),$8,$9)
         ON CONFLICT (provider_name, partner_transaction_reference) WHERE partner_transaction_reference IS NOT NULL DO NOTHING`,
        [
          intent.user_id,
          intent.goal_id,
          catRes.rows[0].id,
          istToday,
          expectedAmount.toString(),
          params.providerTransactionReference,
          params.providerName,
          journal.journalId,
          intent.environment === "STAGING" ? "SIMULATED sandbox deposit event" : "Partner verified deposit",
        ],
      );
    }
  }

  await computeAndSnapshotSixBalances(tx, intent.user_id, true);
  await appendAuditLog(tx, {
    actorType: "PROVIDER",
    action: "DEPOSIT_SETTLED",
    resourceType: "DEPOSIT_INTENT",
    resourceId: intent.id,
    customerId: intent.user_id,
    newState: {
      providerTransactionReference: params.providerTransactionReference,
      amountPaise: expectedAmount.toString(),
      environment: intent.environment,
      journalReference: journal.journalReference,
    },
  });

  await tx.query(
    `UPDATE provider_webhook_events SET processing_state = 'PROCESSED', processed_at = now()
     WHERE provider_name = $1 AND provider_event_id = $2`,
    [params.providerName, params.providerEventId],
  );

  return { status: "PROCESSED", journalReference: journal.journalReference };
}
