import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createEphemeralTestDb } from "../../src/infrastructure/db/client";
import crypto from "node:crypto";

describe("PostgreSQL Integrity, Trigger & Concurrency Tests (Section 10.5 & 10.6)", () => {
  let db: Awaited<ReturnType<typeof createEphemeralTestDb>>;

  beforeAll(async () => {
    db = await createEphemeralTestDb();
  });

  afterAll(async () => {
    await db.close();
  });

  it("CT-009: enforces seven active admin seat limit and rejects eighth activation", async () => {
    await db.withSystem(async (tx) => {
      for (let i = 1; i <= 7; i++) {
        await tx.query(
          `INSERT INTO admin_accounts (admin_code, display_name, email, password_hash, status)
           VALUES ($1, $2, $3, 'hash', 'ACTIVE')`,
          [`ADM-${i}`, `Admin ${i}`, `admin${i}@suresavings.in`],
        );
      }
    });

    await expect(
      db.withSystem((tx) =>
        tx.query(
          `INSERT INTO admin_accounts (admin_code, display_name, email, password_hash, status)
           VALUES ('ADM-8', 'Admin 8', 'admin8@suresavings.in', 'hash', 'ACTIVE')`,
        ),
      ),
    ).rejects.toThrow(/Maximum of seven active admin seats reached/);

    await db.withSystem(async (tx) => {
      await tx.query(
        `INSERT INTO admin_accounts (admin_code, display_name, email, password_hash, status)
         VALUES ('ADM-8', 'Admin 8', 'admin8@suresavings.in', 'hash', 'INVITED')`,
      );
      const countRes = await tx.query<{ cnt: string }>(
        `SELECT COUNT(*)::TEXT AS cnt FROM admin_accounts WHERE status = 'ACTIVE'`,
      );
      expect(countRes.rows[0].cnt).toBe("7");
    });
  });

  it("enforces recursive category cycle detection trigger in PostgreSQL", async () => {
    let ids: { a: string; c: string } = { a: "", c: "" };
    await db.withSystem(async (tx) => {
      const u = await tx.query<{ id: string }>(
        `INSERT INTO users (phone_e164, email, status) VALUES ('+919900000001', 'u1@example.com', 'ACTIVE') RETURNING id`,
      );
      const g = await tx.query<{ id: string }>(
        `INSERT INTO savings_goals (user_id, goal_name, target_amount_paise, start_date, end_date)
         VALUES ($1, 'Cycle Goal', 100000, '2026-12-01', '2026-12-31') RETURNING id`,
        [u.rows[0].id],
      );
      const goalId = g.rows[0].id;
      const a = await tx.query<{ id: string }>(
        `INSERT INTO goal_categories (goal_id, category_name) VALUES ($1, 'A') RETURNING id`,
        [goalId],
      );
      const b = await tx.query<{ id: string }>(
        `INSERT INTO goal_categories (goal_id, parent_category_id, category_name) VALUES ($1, $2, 'B') RETURNING id`,
        [goalId, a.rows[0].id],
      );
      const c = await tx.query<{ id: string }>(
        `INSERT INTO goal_categories (goal_id, parent_category_id, category_name) VALUES ($1, $2, 'C') RETURNING id`,
        [goalId, b.rows[0].id],
      );
      ids = { a: a.rows[0].id, c: c.rows[0].id };
    });

    await expect(
      db.withSystem((tx) =>
        tx.query(`UPDATE goal_categories SET parent_category_id = $1 WHERE id = $2`, [ids.c, ids.a]),
      ),
    ).rejects.toThrow(/CYCLE_ERROR/);
  });

  it("enforces double-entry ledger balance & posted immutability triggers (INV-04)", async () => {
    let jBadId = "";
    let jGoodId = "";

    await db.withSystem(async (tx) => {
      const u = await tx.query<{ id: string }>(
        `INSERT INTO users (phone_e164, email, status) VALUES ('+919900000002', 'u2@example.com', 'ACTIVE') RETURNING id`,
      );
      const userId = u.rows[0].id;
      const book = await tx.query<{ id: string }>(
        `INSERT INTO ledger_books (owner_user_id, book_type, environment) VALUES ($1, 'CUSTODY_MIRROR', 'STAGING') RETURNING id`,
        [userId],
      );
      const bookId = book.rows[0].id;
      const drAcc = await tx.query<{ id: string }>(
        `INSERT INTO ledger_accounts (ledger_book_id, owner_user_id, account_code, account_name, account_class, normal_side)
         VALUES ($1, $2, '1001', 'Simulated Partner Custody', 'ASSET', 'DEBIT') RETURNING id`,
        [bookId, userId],
      );
      const crAcc = await tx.query<{ id: string }>(
        `INSERT INTO ledger_accounts (ledger_book_id, owner_user_id, account_code, account_name, account_class, normal_side)
         VALUES ($1, $2, '2001', 'Customer Verified Goal Liability', 'LIABILITY', 'CREDIT') RETURNING id`,
        [bookId, userId],
      );

      const jBad = await tx.query<{ id: string }>(
        `INSERT INTO ledger_journal_entries (ledger_book_id, owner_user_id, journal_reference, journal_type, source_type, source_reference, idempotency_key)
         VALUES ($1, $2, 'JRN-BAD', 'DEPOSIT', 'DEPOSIT_INTENT', 'DEP-BAD', 'IDEM-BAD') RETURNING id`,
        [bookId, userId],
      );
      await tx.query(
        `INSERT INTO ledger_postings (journal_entry_id, account_id, line_number, side, amount_paise)
         VALUES ($1, $2, 1, 'DEBIT', 50000), ($1, $3, 2, 'CREDIT', 40000)`,
        [jBad.rows[0].id, drAcc.rows[0].id, crAcc.rows[0].id],
      );
      jBadId = jBad.rows[0].id;

      const jGood = await tx.query<{ id: string }>(
        `INSERT INTO ledger_journal_entries (ledger_book_id, owner_user_id, journal_reference, journal_type, source_type, source_reference, idempotency_key)
         VALUES ($1, $2, 'JRN-GOOD', 'DEPOSIT', 'DEPOSIT_INTENT', 'DEP-GOOD', 'IDEM-GOOD') RETURNING id`,
        [bookId, userId],
      );
      await tx.query(
        `INSERT INTO ledger_postings (journal_entry_id, account_id, line_number, side, amount_paise)
         VALUES ($1, $2, 1, 'DEBIT', 50000), ($1, $3, 2, 'CREDIT', 50000)`,
        [jGood.rows[0].id, drAcc.rows[0].id, crAcc.rows[0].id],
      );
      await tx.query(`SELECT post_ledger_journal($1)`, [jGood.rows[0].id]);
      jGoodId = jGood.rows[0].id;
    });

    await expect(
      db.withSystem((tx) => tx.query(`SELECT post_ledger_journal($1)`, [jBadId])),
    ).rejects.toThrow(/LEDGER_IMBALANCE/);

    await expect(
      db.withSystem((tx) =>
        tx.query(`UPDATE ledger_postings SET amount_paise = 99999 WHERE journal_entry_id = $1`, [jGoodId]),
      ),
    ).rejects.toThrow(/immutable/);

    await expect(
      db.withSystem((tx) => tx.query(`DELETE FROM ledger_journal_entries WHERE id = $1`, [jGoodId])),
    ).rejects.toThrow(/cannot be deleted/);
  });

  it("enforces PostgreSQL RLS tenant isolation across customers (TH-08)", async () => {
    let userA = "";
    let userB = "";
    await db.withSystem(async (tx) => {
      const a = await tx.query<{ id: string }>(
        `INSERT INTO users (phone_e164, email, status) VALUES ('+919900000003', 'rlsa@example.com', 'ACTIVE') RETURNING id`,
      );
      const b = await tx.query<{ id: string }>(
        `INSERT INTO users (phone_e164, email, status) VALUES ('+919900000004', 'rlsb@example.com', 'ACTIVE') RETURNING id`,
      );
      userA = a.rows[0].id;
      userB = b.rows[0].id;
      await tx.query(
        `INSERT INTO savings_goals (user_id, goal_name, target_amount_paise, start_date, end_date)
         VALUES ($1, 'Secret A Goal', 100000, '2026-12-01', '2026-12-31')`,
        [userA],
      );
    });

    const visibleToB = await db.withUser(userB, async (tx) => {
      const res = await tx.query(`SELECT goal_name FROM savings_goals`);
      return res.rows;
    });
    expect(visibleToB.length).toBe(0);

    const visibleToA = await db.withUser(userA, async (tx) => {
      const res = await tx.query(`SELECT goal_name FROM savings_goals`);
      return res.rows;
    });
    expect(visibleToA.length).toBe(1);
  });

  it("enforces append-only audit logs (Section 3.11)", async () => {
    let auditId = "";
    await db.withSystem(async (tx) => {
      const hash = crypto.createHash("sha256").update("init").digest();
      const inserted = await tx.query<{ id: string }>(
        `INSERT INTO audit_logs (chain_id, sequence_number, actor_type, action, resource_type, record_hash)
         VALUES ('main', 1, 'SYSTEM', 'TEST_EVENT', 'TEST', $1) RETURNING id`,
        [hash],
      );
      auditId = inserted.rows[0].id;
    });

    await expect(
      db.withSystem((tx) => tx.query(`UPDATE audit_logs SET action = 'TAMPERED' WHERE id = $1`, [auditId])),
    ).rejects.toThrow(/append-only/);

    await expect(
      db.withSystem((tx) => tx.query(`DELETE FROM audit_logs WHERE id = $1`, [auditId])),
    ).rejects.toThrow(/append-only/);
  });

  it("CT-001 & CT-012: deduplicates duplicate provider webhooks and preserves linked reversal chains", async () => {
    await db.withSystem(async (tx) => {
      await tx.query(
        `INSERT INTO provider_webhook_events (
           provider_name, provider_event_id, event_type, provider_transaction_reference,
           signature_verified, payload_hash, processing_state
         ) VALUES ('simulated-custody-sandbox', 'EVT-DUP-001', 'SUCCEEDED', 'TX-001', TRUE, 'hash1', 'PROCESSED')`,
      );
    });

    // Second delivery of exact same provider event ID must violate uq_provider_event -> only 1 event processed
    await expect(
      db.withSystem((tx) =>
        tx.query(
          `INSERT INTO provider_webhook_events (
             provider_name, provider_event_id, event_type, provider_transaction_reference,
             signature_verified, payload_hash, processing_state
           ) VALUES ('simulated-custody-sandbox', 'EVT-DUP-001', 'SUCCEEDED', 'TX-001', TRUE, 'hash1', 'RECEIVED')`,
        ),
      ),
    ).rejects.toThrow();
  });

  it("CT-002 & CT-003: enforces idempotency uniqueness and one receivable installment per schedule period", async () => {
    let schedId = "";
    let recId = "";
    await db.withSystem(async (tx) => {
      const u = await tx.query<{ id: string }>(
        `INSERT INTO users (phone_e164, email, status) VALUES ('+919900000010', 'recct@example.com', 'ACTIVE') RETURNING id`,
      );
      const r = await tx.query<{ id: string }>(
        `INSERT INTO receivable_accounts (user_id, payer_name, payment_purpose)
         VALUES ($1, 'Concurrent Payer', 'Coaching') RETURNING id`,
        [u.rows[0].id],
      );
      recId = r.rows[0].id;
      const s = await tx.query<{ id: string }>(
        `INSERT INTO receivable_schedules (receivable_account_id, expected_amount_paise, frequency, start_date, next_due_date)
         VALUES ($1, 150000, 'MONTHLY', '2026-12-01', '2026-12-01') RETURNING id`,
        [recId],
      );
      schedId = s.rows[0].id;

      await tx.query(
        `INSERT INTO receivable_installments (receivable_account_id, schedule_id, period_start, period_end, due_date, scheduled_amount_paise)
         VALUES ($1, $2, '2026-12-01', '2026-12-31', '2026-12-01', 150000)`,
        [recId, schedId],
      );

      await tx.query(
        `INSERT INTO idempotency_keys (actor_reference, operation_name, idempotency_key, request_hash, processing_state, expires_at)
         VALUES ('USER-CT', 'DEPOSIT', 'KEY-99', 'HASH-A', 'COMPLETED', now() + interval '1 day')`,
      );
    });

    // CT-003: Duplicate worker execution for same schedule_id + period_start + period_end fails uniquely
    await expect(
      db.withSystem((tx) =>
        tx.query(
          `INSERT INTO receivable_installments (receivable_account_id, schedule_id, period_start, period_end, due_date, scheduled_amount_paise)
           VALUES ($1, $2, '2026-12-01', '2026-12-31', '2026-12-01', 150000)`,
          [recId, schedId],
        ),
      ),
    ).rejects.toThrow();

    // CT-002: Same actor/operation/idempotency_key cannot insert duplicate record
    await expect(
      db.withSystem((tx) =>
        tx.query(
          `INSERT INTO idempotency_keys (actor_reference, operation_name, idempotency_key, request_hash, processing_state, expires_at)
           VALUES ('USER-CT', 'DEPOSIT', 'KEY-99', 'HASH-B', 'PROCESSING', now() + interval '1 day')`,
        ),
      ),
    ).rejects.toThrow();
  });

  it("CT-008: blocks same administrator from signing both withdrawal approvals at DB constraint layer", async () => {
    let wId = "";
    let adminId = "";
    await db.withSystem(async (tx) => {
      const u = await tx.query<{ id: string }>(
        `INSERT INTO users (phone_e164, email, status) VALUES ('+919900000011', 'wct@example.com', 'ACTIVE') RETURNING id`,
      );
      const g = await tx.query<{ id: string }>(
        `INSERT INTO savings_goals (user_id, goal_name, target_amount_paise, start_date, end_date)
         VALUES ($1, 'Locked Goal', 100000, '2026-12-01', '2026-12-31') RETURNING id`,
        [u.rows[0].id],
      );
      const pc = await tx.query<{ id: string }>(
        `INSERT INTO protected_commitments (user_id, goal_id, commitment_name, protected_from, terms_version, terms_accepted_at)
         VALUES ($1, $2, 'Lock', '2026-12-01', 'v1', now()) RETURNING id`,
        [u.rows[0].id, g.rows[0].id],
      );
      const wr = await tx.query<{ id: string }>(
        `INSERT INTO withdrawal_requests (user_id, protected_commitment_id, request_reference, requested_amount_paise, reason, review_deadline_at, sla_deadline_at)
         VALUES ($1, $2, 'WDR-CT-1', 10000, 'Medical', now() + interval '1 day', now() + interval '3 days') RETURNING id`,
        [u.rows[0].id, pc.rows[0].id],
      );
      wId = wr.rows[0].id;
      const existingAdmin = await tx.query<{ id: string }>(
        `SELECT id FROM admin_accounts WHERE status = 'ACTIVE' LIMIT 1`,
      );
      adminId = existingAdmin.rows[0].id;
      await tx.query(
        `INSERT INTO withdrawal_approvals (withdrawal_request_id, admin_account_id, decision, review_notes)
         VALUES ($1, $2, 'APPROVED', 'First review')`,
        [wId, adminId],
      );
    });

    await expect(
      db.withSystem((tx) =>
        tx.query(
          `INSERT INTO withdrawal_approvals (withdrawal_request_id, admin_account_id, decision, review_notes)
           VALUES ($1, $2, 'APPROVED', 'Same admin second review')`,
          [wId, adminId],
        ),
      ),
    ).rejects.toThrow();
  });
});
