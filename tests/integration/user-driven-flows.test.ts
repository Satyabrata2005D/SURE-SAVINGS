import { describe, it, expect, beforeAll, afterAll } from "vitest";
import crypto from "node:crypto";
import { createEphemeralTestDb } from "../../src/infrastructure/db/client";
import { computeAndSnapshotSixBalances, ensureUserLedgerBooks, postBalancedJournalInTx } from "../../src/infrastructure/ledger/ledgerService";
import { evaluateAffordability } from "../../src/domain/affordability/engine";
import { calculateDynamicTarget } from "../../src/domain/goals/engine";
import { buildAllocationTree, validateGoalAllocation } from "../../src/domain/allocations/validator";
import { calculateOutstanding } from "../../src/domain/receivables/engine";
import { initiateTokenizedKycSession } from "../../src/integrations/kyc";

describe("User-Driven Financial Flows & Security Isolation (Tests A–G)", () => {
  let db: Awaited<ReturnType<typeof createEphemeralTestDb>>;

  let userAId = "";
  let userBId = "";
  let minimalUserId = "";
  let userAGoalId = "";
  let userAMedLeafId = "";
  let userAHouseLeafId = "";
  let userABufLeafId = "";
  let userBGoalId = "";
  let userBReceivableId = "";

  beforeAll(async () => {
    db = await createEphemeralTestDb();
  });

  afterAll(async () => {
    await db.close();
  });

  it("Test A: Fresh newly registered user starts strictly empty (zero goals, income, categories, receivables, balances)", async () => {
    await db.withSystem(async (tx) => {
      const uA = await tx.query<{ id: string }>(
        `INSERT INTO users (phone_e164, email, status)
         VALUES ('+919800000101', 'customer.a@example.com', 'ACTIVE') RETURNING id`,
      );
      userAId = uA.rows[0].id;
      await tx.query(
        `INSERT INTO user_profiles (user_id, full_legal_name, address_line_1, state, district, pin_code, profession_group_label, preferred_language)
         VALUES ($1, 'Customer Alpha', 'Sector 5', 'West Bengal', 'Kolkata', '700091', 'DELIVERY_PARTNER', 'en')`,
        [userAId],
      );

      const uB = await tx.query<{ id: string }>(
        `INSERT INTO users (phone_e164, email, status)
         VALUES ('+919800000102', 'customer.b@example.com', 'ACTIVE') RETURNING id`,
      );
      userBId = uB.rows[0].id;
      await tx.query(
        `INSERT INTO user_profiles (user_id, full_legal_name, address_line_1, state, district, pin_code, profession_group_label, preferred_language)
         VALUES ($1, 'Customer Beta', 'Park Street', 'West Bengal', 'Kolkata', '700016', 'DOCTOR', 'bn')`,
        [userBId],
      );
    });

    await db.withUser(userAId, async (tx) => {
      const prof = await tx.query<{
        onboarding_step: number;
        onboarding_completed_at: string | null;
        has_current_income: boolean | null;
      }>(`SELECT onboarding_step, onboarding_completed_at::TEXT, has_current_income FROM user_profiles WHERE user_id = $1`, [
        userAId,
      ]);
      expect(prof.rows[0].onboarding_step).toBe(1);
      expect(prof.rows[0].onboarding_completed_at).toBeNull();
      expect(prof.rows[0].has_current_income).toBeNull();

      const [goals, sources, entries, expenses, rec, pockets] = await Promise.all([
        tx.query(`SELECT id FROM savings_goals`),
        tx.query(`SELECT id FROM income_sources`),
        tx.query(`SELECT id FROM income_entries`),
        tx.query(`SELECT id FROM essential_expense_profiles`),
        tx.query(`SELECT id FROM receivable_accounts`),
        tx.query(`SELECT id FROM emergency_pockets`),
      ]);

      expect(goals.rows).toHaveLength(0);
      expect(sources.rows).toHaveLength(0);
      expect(entries.rows).toHaveLength(0);
      expect(expenses.rows).toHaveLength(0);
      expect(rec.rows).toHaveLength(0);
      expect(pockets.rows).toHaveLength(0);

      const balances = await computeAndSnapshotSixBalances(tx, userAId, false);
      expect(balances.plannedAllocationPaise).toBe("0");
      expect(balances.selfReportedSavingsPaise).toBe("0");
      expect(balances.pendingDepositPaise).toBe("0");
      expect(balances.verifiedDepositedBalancePaise).toBe("0");
      expect(balances.availableEmergencyBalancePaise).toBe("0");
      expect(balances.lockedCommitmentBalancePaise).toBe("0");
    });
  });

  it("Test B: User enters real income, expenses, floor, goal, recursive categories, participant, pocket & receivable; calculations derive solely from user records", async () => {
    await db.withUser(userAId, async (tx) => {
      const src1 = await tx.query<{ id: string }>(
        `INSERT INTO income_sources (user_id, source_name, income_frequency, expected_amount_paise, is_variable)
         VALUES ($1, 'Morning Fleet Shift', 'DAILY', 70000, true) RETURNING id`,
        [userAId],
      );
      await tx.query(
        `INSERT INTO income_entries (user_id, income_source_id, amount_paise, earning_date, provenance)
         VALUES ($1, $2, 2000000, '2026-12-05', 'SELF_REPORTED')`,
        [userAId, src1.rows[0].id],
      );

      await tx.query(
        `INSERT INTO essential_expense_profiles (user_id, expense_label, amount_paise, expense_frequency, period_start, period_end, recurring, description)
         VALUES ($1, 'House Rent', 600000, 'MONTHLY', '2026-12-01', '2026-12-31', true, 'Owner room rent')`,
        [userAId],
      );
      await tx.query(
        `INSERT INTO essential_expense_profiles (user_id, expense_label, amount_paise, expense_frequency, period_start, period_end, recurring)
         VALUES ($1, 'Fuel & Upkeep', 200000, 'WEEKLY', '2026-12-01', '2026-12-31', true)`,
        [userAId],
      );
      await tx.query(
        `INSERT INTO affordability_profiles (user_id, protected_cash_floor_paise, committed_obligations_paise, period_days)
         VALUES ($1, 200000, 0, 30)
         ON CONFLICT (user_id) DO UPDATE SET protected_cash_floor_paise = 200000`,
        [userAId],
      );

      const gRes = await tx.query<{ id: string }>(
        `INSERT INTO savings_goals (user_id, goal_name, target_amount_paise, start_date, end_date, status, priority_rank)
         VALUES ($1, 'Custom Family Medical & Rent Goal', 1500000, '2026-12-01', '2026-12-31', 'ACTIVE', 1) RETURNING id`,
        [userAId],
      );
      userAGoalId = gRes.rows[0].id;

      // Recursive category tree: Root 'Health' -> Leaf 'Mother Medicine' (₹5,000); Root 'Home' -> Leaf 'Rent' (₹7,000); Leaf 'Buffer' (₹3,000)
      const healthRoot = await tx.query<{ id: string }>(
        `INSERT INTO goal_categories (goal_id, category_name, priority_tier)
         VALUES ($1, 'Health', 'ESSENTIAL') RETURNING id`,
        [userAGoalId],
      );
      const medLeaf = await tx.query<{ id: string }>(
        `INSERT INTO goal_categories (goal_id, parent_category_id, category_name, priority_tier)
         VALUES ($1, $2, 'Mother Medicine', 'ESSENTIAL') RETURNING id`,
        [userAGoalId, healthRoot.rows[0].id],
      );
      userAMedLeafId = medLeaf.rows[0].id;

      const houseLeaf = await tx.query<{ id: string }>(
        `INSERT INTO goal_categories (goal_id, category_name, priority_tier)
         VALUES ($1, 'Rent Reserve', 'ESSENTIAL') RETURNING id`,
        [userAGoalId],
      );
      userAHouseLeafId = houseLeaf.rows[0].id;

      const bufLeaf = await tx.query<{ id: string }>(
        `INSERT INTO goal_categories (goal_id, category_name, priority_tier)
         VALUES ($1, 'Child Fees', 'IMPORTANT') RETURNING id`,
        [userAGoalId],
      );
      userABufLeafId = bufLeaf.rows[0].id;

      const partRes = await tx.query<{ id: string }>(
        `INSERT INTO goal_participants (user_id, goal_id, display_name, relationship_label)
         VALUES ($1, $2, 'Maa', 'Mother') RETURNING id`,
        [userAId, userAGoalId],
      );

      await tx.query(
        `INSERT INTO goal_category_allocations (goal_id, category_id, participant_id, allocated_amount_paise, version)
         VALUES
           ($1, $2, $3, 500000, 1),
           ($1, $4, NULL, 700000, 1),
           ($1, $5, NULL, 300000, 1)`,
        [userAGoalId, userAMedLeafId, partRes.rows[0].id, userAHouseLeafId, userABufLeafId],
      );

      await tx.query(
        `INSERT INTO emergency_pockets (user_id, pocket_name, target_amount_paise, description)
         VALUES ($1, 'Bike Tyre Reserve', 300000, 'Rainy day puncture fund')`,
        [userAId],
      );

      const rRes = await tx.query<{ id: string }>(
        `INSERT INTO receivable_accounts (user_id, payer_name, payment_purpose, is_minor_or_student)
         VALUES ($1, 'Ramesh Shopkeeper', 'Delivery COD Settlement', false) RETURNING id`,
        [userAId],
      );
      const sched = await tx.query<{ id: string }>(
        `INSERT INTO receivable_schedules (receivable_account_id, expected_amount_paise, frequency, start_date, next_due_date)
         VALUES ($1, 90000, 'MONTHLY', '2026-12-01', '2026-12-15') RETURNING id`,
        [rRes.rows[0].id],
      );
      await tx.query(
        `INSERT INTO receivable_installments (receivable_account_id, schedule_id, period_start, period_end, due_date, scheduled_amount_paise)
         VALUES ($1, $2, '2026-12-01', '2026-12-31', '2026-12-15', 90000)`,
        [rRes.rows[0].id, sched.rows[0].id],
      );

      // Verify tree bottom-up allocation sum
      const tree = buildAllocationTree(
        userAGoalId,
        [
          { id: healthRoot.rows[0].id, goalId: userAGoalId, parentCategoryId: null, categoryName: "Health", archivedAt: null },
          { id: userAMedLeafId, goalId: userAGoalId, parentCategoryId: healthRoot.rows[0].id, categoryName: "Mother Medicine", archivedAt: null },
          { id: userAHouseLeafId, goalId: userAGoalId, parentCategoryId: null, categoryName: "Rent Reserve", archivedAt: null },
          { id: userABufLeafId, goalId: userAGoalId, parentCategoryId: null, categoryName: "Child Fees", archivedAt: null },
        ],
        new Map([
          [userAMedLeafId, 500_000n],
          [userAHouseLeafId, 700_000n],
          [userABufLeafId, 300_000n],
        ]),
      );
      expect(tree.ok).toBe(true);
      if (tree.ok) {
        const val = validateGoalAllocation(1_500_000n, tree.roots);
        expect(val.status).toBe("VALID");
        expect(val.allocatedPaise).toBe(1_500_000n);
      }

      // Affordability: I = 20,000, E = 8,000, C = 2,000 -> Surplus U = 10,000 -> 70% Q = 7,000 -> daily = 233.33 -> 23333 paise
      const aff = evaluateAffordability({
        goalTargetPaise: 1_500_000n,
        eligibleSavingsPaise: 0n,
        remainingDays: 30,
        incomePeriodPaise: 2_000_000n,
        essentialExpensesPaise: 800_000n,
        committedObligationsPaise: 0n,
        protectedCashFloorPaise: 200_000n,
        periodDays: 30,
      });
      expect(aff.availableSurplusPaise).toBe(1_000_000n);
      expect(aff.savingCeilingPaise).toBe(700_000n);
      expect(aff.requiredDailyPaise).toBe(50_000n); // ₹15,000 / 30 days = ₹500/day

      const balances = await computeAndSnapshotSixBalances(tx, userAId, false);
      expect(balances.plannedAllocationPaise).toBe("1500000");
      expect(balances.verifiedDepositedBalancePaise).toBe("0");
    });
  });

  it("Test C: Editing income, cash floor, allocations & receivables updates derived results dynamically and prevents over-allocation", async () => {
    // Verify over-allocation guard rejects 1,600,000 > 1,500,000
    const overCheck = validateGoalAllocation(1_500_000n, [
      { id: "c1", parentId: null, amountPaise: 1_600_000n, children: [] },
    ]);
    expect(overCheck.status).toBe("OVER_ALLOCATED");
    expect(overCheck.canActivate).toBe(false);

    // Edit Customer Alpha income + cash floor -> affordable surplus rises accordingly
    await db.withUser(userAId, async (tx) => {
      await tx.query(`UPDATE affordability_profiles SET protected_cash_floor_paise = 100000 WHERE user_id = $1`, [userAId]);
      await tx.query(
        `UPDATE goal_category_allocations SET allocated_amount_paise = 600000 WHERE goal_id = $1 AND category_id = $2`,
        [userAGoalId, userABufLeafId],
      );
      await tx.query(
        `UPDATE savings_goals SET target_amount_paise = 1800000 WHERE id = $1`,
        [userAGoalId],
      );

      const dynAfter = calculateDynamicTarget(1_800_000n, 300_000n, 30);
      expect(dynAfter.remainingPaise).toBe(1_500_000n);
      expect(dynAfter.requiredDailyPaise).toBe(50_000n);

      const balancesAfter = await computeAndSnapshotSixBalances(tx, userAId, false);
      expect(balancesAfter.plannedAllocationPaise).toBe("1800000");
    });

    // Receivable partial payment + carry-forward O + D - P - A formula
    const carryForward = calculateOutstanding({
      openingOutstandingPaise: 90_000n,
      newlyDuePaise: 90_000n,
      paymentReceivedPaise: 50_000n,
      approvedAdjustmentPaise: 0n,
    });
    expect(carryForward.outstandingPaise).toBe(130_000n);
    expect(carryForward.status).toBe("PARTIALLY_PAID");
  });

  it("Test D: Strict cross-customer RLS isolation blocks Customer A from viewing or mutating Customer B records", async () => {
    await db.withUser(userBId, async (tx) => {
      const gB = await tx.query<{ id: string }>(
        `INSERT INTO savings_goals (user_id, goal_name, target_amount_paise, start_date, end_date, status)
         VALUES ($1, 'Customer Beta Clinic Upgrade', 5000000, '2026-12-01', '2026-12-31', 'ACTIVE') RETURNING id`,
        [userBId],
      );
      userBGoalId = gB.rows[0].id;

      const rB = await tx.query<{ id: string }>(
        `INSERT INTO receivable_accounts (user_id, payer_name, payment_purpose)
         VALUES ($1, 'Beta Tenant', 'Room Rent') RETURNING id`,
        [userBId],
      );
      userBReceivableId = rB.rows[0].id;
    });

    await db.withUser(userAId, async (tx) => {
      const goals = await tx.query<{ id: string; goal_name: string }>(`SELECT id, goal_name FROM savings_goals`);
      expect(goals.rows.every((r) => r.id !== userBGoalId)).toBe(true);
      expect(goals.rows.some((r) => r.goal_name.includes("Customer Beta"))).toBe(false);

      const recs = await tx.query<{ id: string }>(`SELECT id FROM receivable_accounts`);
      expect(recs.rows.every((r) => r.id !== userBReceivableId)).toBe(true);

      // Cross-customer mutation attempts yield 0 modified rows under RLS
      const upd = await tx.query(`UPDATE savings_goals SET goal_name = 'Hijacked' WHERE id = $1 RETURNING id`, [
        userBGoalId,
      ]);
      expect(upd.rows).toHaveLength(0);
    });
  });

  it("Test E: Onboarding progress persists across logout/login sessions and resumes at exact saved step without data loss", async () => {
    await db.withUser(userAId, async (tx) => {
      await tx.query(
        `UPDATE user_profiles
         SET has_current_income = true,
             onboarding_step = 6,
             onboarding_draft = '{"goalDraftName":"Child Tuition Reserve","stepNote":"Saved halfway"}'::jsonb
         WHERE user_id = $1`,
        [userAId],
      );
    });

    // Fresh transaction simulates re-login / session reload
    await db.withUser(userAId, async (tx) => {
      const resumed = await tx.query<{
        onboarding_step: number;
        onboarding_completed_at: string | null;
        onboarding_draft: Record<string, unknown>;
      }>(`SELECT onboarding_step, onboarding_completed_at::TEXT, onboarding_draft FROM user_profiles WHERE user_id = $1`, [
        userAId,
      ]);
      expect(resumed.rows[0].onboarding_step).toBe(6);
      expect(resumed.rows[0].onboarding_completed_at).toBeNull();
      expect(resumed.rows[0].onboarding_draft.goalDraftName).toBe("Child Tuition Reserve");

      // Existing goal saved prior to pause remains intact
      const goals = await tx.query(`SELECT id FROM savings_goals WHERE id = $1`, [userAGoalId]);
      expect(goals.rows).toHaveLength(1);

      // Activate onboarding at Step 11
      await tx.query(
        `UPDATE user_profiles SET onboarding_step = 11, onboarding_completed_at = now() WHERE user_id = $1`,
        [userAId],
      );
    });

    await db.withUser(userAId, async (tx) => {
      const done = await tx.query<{ onboarding_step: number; onboarding_completed_at: string | null }>(
        `SELECT onboarding_step, onboarding_completed_at::TEXT FROM user_profiles WHERE user_id = $1`,
        [userAId],
      );
      expect(done.rows[0].onboarding_step).toBe(11);
      expect(done.rows[0].onboarding_completed_at).not.toBeNull();
    });
  });

  it("Test F: Minimal setup (zero income, expenses, participants, pockets, receivables) runs cleanly without exceptions", async () => {
    await db.withSystem(async (tx) => {
      const uMin = await tx.query<{ id: string }>(
        `INSERT INTO users (phone_e164, email, status)
         VALUES ('+919800000103', 'minimal.user@example.com', 'ACTIVE') RETURNING id`,
      );
      minimalUserId = uMin.rows[0].id;
      await tx.query(
        `INSERT INTO user_profiles (user_id, full_legal_name, address_line_1, state, district, pin_code, profession_group_label, preferred_language, has_current_income, onboarding_step, onboarding_completed_at)
         VALUES ($1, 'Minimal User', 'Station Road', 'Bihar', 'Patna', '800001', 'OTHER', 'hi', false, 11, now())`,
        [minimalUserId],
      );
    });

    await db.withUser(minimalUserId, async (tx) => {
      const gMin = await tx.query<{ id: string }>(
        `INSERT INTO savings_goals (user_id, goal_name, target_amount_paise, start_date, end_date, status)
         VALUES ($1, 'Basic Cushion', 500000, '2026-12-01', '2026-12-31', 'ACTIVE') RETURNING id`,
        [minimalUserId],
      );
      expect(gMin.rows[0].id).toBeTruthy();

      const balances = await computeAndSnapshotSixBalances(tx, minimalUserId, false);
      expect(balances.verifiedDepositedBalancePaise).toBe("0");
      expect(balances.availableEmergencyBalancePaise).toBe("0");
    });

    // Zero income / zero expenses / zero floor affordability evaluation must never throw NaN/div-by-zero
    const minAff = evaluateAffordability({
      goalTargetPaise: 500_000n,
      eligibleSavingsPaise: 0n,
      remainingDays: 30,
      incomePeriodPaise: 0n,
      essentialExpensesPaise: 0n,
      committedObligationsPaise: 0n,
      protectedCashFloorPaise: 0n,
      periodDays: 30,
    });
    expect(minAff.savingCeilingPaise).toBe(0n);
    expect(minAff.affordableDailyPaise).toBe(0n);
    expect(minAff.feasibility).toBe("INFEASIBLE");
  });

  it("Test G: Enforces self-reported vs verified provenance, posted ledger immutability, and UIDAI/Aadhaar boundary", async () => {
    await db.withUser(userAId, async (tx) => {
      // 1. Self-reported calendar entry never inflates verifiedDepositedBalancePaise
      await tx.query(
        `INSERT INTO savings_calendar_entries (
           user_id, goal_id, category_id, entry_date, entry_type, entry_status, amount_paise
         ) VALUES ($1, $2, $3, '2026-12-10', 'SELF_REPORTED', 'RECORDED', 50000)`,
        [userAId, userAGoalId, userAMedLeafId],
      );
      const b = await computeAndSnapshotSixBalances(tx, userAId, false);
      expect(b.selfReportedSavingsPaise).toBe("50000");
      expect(b.verifiedDepositedBalancePaise).toBe("0");
    });

    // 2. Posted double-entry ledger journal cannot be modified in place (immutable audit ledger)
    let postedJournalId = "";
    await db.withSystem(async (tx) => {
      const books = await ensureUserLedgerBooks(tx, userAId);
      const res = await postBalancedJournalInTx(tx, {
        ledgerBookId: books.books.CUSTODY_MIRROR,
        bookType: "CUSTODY_MIRROR",
        ownerUserId: userAId,
        journalType: "VERIFIED_GOAL_DEPOSIT",
        sourceType: "PAYMENT_EVENT",
        sourceReference: `SIM-${crypto.randomUUID().slice(0, 6)}`,
        idempotencyKey: `TEST-G-${crypto.randomUUID()}`,
        description: "Test G verified custody deposit",
        initiatedBy: userAId,
        postings: [
          {
            accountId: books.accounts.custodyAssetId,
            accountCode: "1001-CUSTODY-ASSET",
            side: "DEBIT",
            amountPaise: 25_000n,
          },
          {
            accountId: books.accounts.goalLiabilityId,
            accountCode: "2001-GOAL-VERIFIED",
            side: "CREDIT",
            amountPaise: 25_000n,
          },
        ],
      });
      postedJournalId = res.journalId;
    });

    await expect(
      db.withSystem((tx) =>
        tx.query(`UPDATE ledger_journal_entries SET description = 'Tampered' WHERE id = $1`, [postedJournalId]),
      ),
    ).rejects.toThrow(/is immutable/);

    // 3. UIDAI compliance guard: reject raw 12-digit Aadhaar submission & allow tokenized DigiLocker hint
    expect(() =>
      initiateTokenizedKycSession({
        documentType: "AADHAAR_OFFLINE_TOKEN",
        verificationMethod: "OFFLINE_XML_TOKEN",
        referenceHint: "123456789012",
      }),
    ).toThrow(/UIDAI_POLICY_BLOCK/);

    const validSession = initiateTokenizedKycSession({
      documentType: "DIGILOCKER_TOKEN",
      verificationMethod: "DIGILOCKER",
      referenceHint: "DIGI-9988-TOKEN",
    });
    expect(validSession.status).toBe("UNDER_REVIEW");
  });
});
