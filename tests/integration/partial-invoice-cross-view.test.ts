import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createEphemeralTestDb } from "../../src/infrastructure/db/client";
import {
  loadBillsAsCommitments,
  loadCashAndEmergencyContext,
  loadExpectedClientReceipts,
  loadUserTransactions,
} from "../../src/infrastructure/finance/unifiedCashflowService";
import { forecastBillsCoverage } from "../../src/domain/bills/engine";
import { loadMonthlyReportForUser } from "../../src/infrastructure/finance/monthlyReportService";
import { getIstTodayIso } from "../../src/domain/transactions/engine";

describe("Integration Brief — Migration 011, RLS & Partial Invoice Payment Single-Count", () => {
  let db: Awaited<ReturnType<typeof createEphemeralTestDb>>;
  let userA = "";
  let userB = "";
  const today = getIstTodayIso();

  beforeAll(async () => {
    db = await createEphemeralTestDb();
    await db.withSystem(async (tx) => {
      const a = await tx.query<{ id: string }>(
        `INSERT INTO users (email, status) VALUES ('inv-a@example.com', 'ACTIVE') RETURNING id`,
      );
      const b = await tx.query<{ id: string }>(
        `INSERT INTO users (email, status) VALUES ('inv-b@example.com', 'ACTIVE') RETURNING id`,
      );
      userA = a.rows[0].id;
      userB = b.rows[0].id;
      await tx.query(`INSERT INTO user_profiles (user_id, full_legal_name, unallocated_cash_paise) VALUES ($1,'User A',0)`, [userA]);
      await tx.query(`INSERT INTO user_profiles (user_id, full_legal_name, unallocated_cash_paise) VALUES ($1,'User B',0)`, [userB]);
    });
  });

  afterAll(async () => {
    await db.close();
  });

  it("enforces one partial invoice payment updating cash, bill forecast, and monthly report exactly once + RLS isolation", async () => {
    let paymentId = "";
    await db.withUser(userA, async (tx) => {
      // Create ₹12,000 invoice & ₹4,000 partial payment linked to ONE transaction
      const ra = await tx.query<{ id: string }>(
        `INSERT INTO receivable_accounts (user_id, payer_name, payment_purpose) VALUES ($1,'Acme Corp','Design Sprint') RETURNING id`,
        [userA],
      );
      const inst = await tx.query<{ id: string }>(
        `INSERT INTO receivable_installments (
           receivable_account_id, period_start, period_end, due_date, expected_payment_date,
           opening_outstanding_paise, scheduled_amount_paise, amount_paid_cache_paise, status
         ) VALUES ($1,$2,$2,$2,$2,0,1200000,400000,'PARTIALLY_PAID') RETURNING id`,
        [ra.rows[0].id, today],
      );
      const pay = await tx.query<{ id: string }>(
        `INSERT INTO receivable_payments (installment_id, amount_paise, payment_date, source, confirmed_by, external_ref_user)
         VALUES ($1,400000,$2,'USER_CONFIRMED',$3,'UTR-PARTIAL-01') RETURNING id`,
        [inst.rows[0].id, today, userA],
      );
      paymentId = pay.rows[0].id;
      await tx.query(
        `INSERT INTO transactions (
           user_id, local_date, transaction_type, amount_paise, category, merchant_raw,
           account_label, status, external_reference, receivable_payment_id
         ) VALUES ($1,$2,'INCOME_RECEIPT',400000,'Client Payments','Acme Corp','Primary Bank','POSTED','UTR-PARTIAL-01',$3)`,
        [userA, today, paymentId],
      );
    });

    // Duplicate receivable_payment_id insert into transactions must fail unique index (own tx so earlier commit stays intact)
    await expect(
      db.withUser(userA, async (tx) => {
        await tx.query(
          `INSERT INTO transactions (
             user_id, local_date, transaction_type, amount_paise, category, status, receivable_payment_id
           ) VALUES ($1,$2,'INCOME_RECEIPT',400000,'Client Payments','POSTED',$3)`,
          [userA, today, paymentId],
        );
      }),
    ).rejects.toThrow();

    // Verify User A cross-view reconciliation
    await db.withUser(userA, async (tx) => {
      const txs = await loadUserTransactions(tx, userA);
      const cashCtx = await loadCashAndEmergencyContext(tx, userA, txs);
      const expectedReceipts = await loadExpectedClientReceipts(tx, userA);
      const bills = await loadBillsAsCommitments(tx, userA);
      const rep = await loadMonthlyReportForUser(tx, userA, today.slice(0, 7));

      // Cash is ₹4,000 ONCE (never ₹8,000)
      expect(cashCtx.availableCashPaise).toBe(400_000n);
      // Remaining expected invoice receipt is ₹8,000 (never ₹12,000)
      expect(expectedReceipts[0].amountPaise).toBe(800_000n);
      // Bill predictor sees ₹4,000 received cash + ₹8,000 expected = ₹12,000 total (no double counting!)
      const fc = forecastBillsCoverage({
        asOfDate: today,
        horizonEndDate: today,
        availableCashPaise: cashCtx.availableCashPaise,
        dailyEssentialsExcludingBillsPaise: 0n,
        bills,
        expectedIncome: expectedReceipts,
      });
      expect(fc.endingCashOnlyPaise).toBe(400_000n);
      expect(fc.endingWithIncomePaise).toBe(1_200_000n);
      // Monthly report cash received is ₹4,000 ONCE
      expect(rep.report.cashReceivedPaise).toBe(400_000n);
    });

    // Verify User B cannot read User A's transactions or receipts under RLS
    await db.withUser(userB, async (tx) => {
      const bTxs = await loadUserTransactions(tx, userB);
      const bExpected = await loadExpectedClientReceipts(tx, userB);
      expect(bTxs).toHaveLength(0);
      expect(bExpected).toHaveLength(0);
    });
  });

  it("bundled Noto Sans TTF fonts exist for Unicode Rupee PDF export", () => {
    expect(fs.existsSync(path.resolve(process.cwd(), "public/fonts/NotoSans-Regular.ttf"))).toBe(true);
    expect(fs.existsSync(path.resolve(process.cwd(), "public/fonts/NotoSans-Bold.ttf"))).toBe(true);
  });
});
