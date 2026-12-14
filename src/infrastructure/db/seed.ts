import { withSystemContext, type DbExecutor } from "./client";
import { hashPassword } from "../security/crypto";
import { ensureUserLedgerBooks, postBalancedJournalInTx, computeAndSnapshotSixBalances } from "../ledger/ledgerService";
import { appendAuditLog } from "../security/audit";
import { getCurrentEnvironmentMode } from "../../integrations/financial-provider";

let seedPromise: Promise<void> | null = null;

/**
 * Seeds realistic staging/demo fixtures strictly aligned with Section 10.10 of the Implementation Plan:
 * - Delivery Partner Persona A (₹12,000/mo, ₹900 30-day goal)
 * - Part-Time Gig Worker Persona B (₹14,200/mo, ₹1,200 30-day goal)
 * - Family Goal Fixture (Independent ₹25,000 hierarchical split + separate ₹30,000 illustrative scenario)
 * - 4 active Admin seats (out of 7 max) with separated RBAC roles
 */
export async function ensureDemoSeeded(): Promise<void> {
  if (getCurrentEnvironmentMode() === "PRODUCTION" || process.env.DISABLE_DEMO_SEED === "true") {
    return; // Section 10.10.6: Production & explicit user-only mode prohibit demo fixture seeding
  }
  if (!seedPromise) {
    seedPromise = runSeedInternal();
  }
  return seedPromise;
}

async function runSeedInternal(): Promise<void> {
  await withSystemContext(async (tx) => {
    const existing = await tx.query<{ cnt: string }>(`SELECT COUNT(*)::TEXT AS cnt FROM users`);
    if (Number(existing.rows[0]?.cnt ?? "0") > 0) {
      return;
    }

    const demoPasswordHash = await hashPassword("SureSave@2026");
    const adminPasswordHash = await hashPassword("AdminVault@2026");

    // 1. Seed Admin Roles & 4 Active Seats (3 seats remain open to test 7-seat governance limit)
    const roleSpecs = [
      {
        code: "SUPER_ADMIN",
        name: "Super Administrator",
        desc: "Governance, admin seats, roles & full audit visibility",
        perms: ["GOVERNANCE", "AUDIT_READ", "CUSTOMER_SEARCH_MASKED"],
      },
      {
        code: "FINANCIAL_APPROVER",
        name: "Financial Approver",
        desc: "Independent first/second withdrawal approval (dual-control)",
        perms: ["WITHDRAWAL_APPROVE", "CUSTOMER_READ", "AUDIT_READ"],
      },
      {
        code: "KYC_REVIEWER",
        name: "KYC Reviewer",
        desc: "Tokenized identity verification case review",
        perms: ["KYC_REVIEW", "CUSTOMER_READ"],
      },
      {
        code: "OPERATIONS_REVIEWER",
        name: "Operations & Reconciliation Reviewer",
        desc: "Reconciliation exception resolution & ledger invariants",
        perms: ["RECONCILIATION_WRITE", "CUSTOMER_READ", "WITHDRAWAL_REVIEW"],
      },
      {
        code: "SUPPORT_AGENT",
        name: "Customer Support Agent",
        desc: "Customer ticket support & masked customer status",
        perms: ["SUPPORT_MANAGE", "CUSTOMER_SEARCH_MASKED"],
      },
    ];

    const roleIds = new Map<string, string>();
    for (const r of roleSpecs) {
      const res = await tx.query<{ id: string }>(
        `INSERT INTO admin_roles (role_code, display_name, description, permissions)
         VALUES ($1, $2, $3, $4::jsonb) RETURNING id`,
        [r.code, r.name, r.desc, JSON.stringify(r.perms)],
      );
      roleIds.set(r.code, res.rows[0].id);
    }

    const admins = [
      { code: "ADM-001", name: "Siddharth Bose", email: "superadmin@suresavings.in", roles: ["SUPER_ADMIN"] },
      { code: "ADM-002", name: "Meera Nair", email: "approver1@suresavings.in", roles: ["FINANCIAL_APPROVER", "OPERATIONS_REVIEWER"] },
      { code: "ADM-003", name: "Vikram Kulkarni", email: "approver2@suresavings.in", roles: ["FINANCIAL_APPROVER"] },
      { code: "ADM-004", name: "Priya Chatterjee", email: "kyc.ops@suresavings.in", roles: ["KYC_REVIEWER", "SUPPORT_AGENT", "OPERATIONS_REVIEWER"] },
    ];

    const adminIds: string[] = [];
    for (const adm of admins) {
      const aRes = await tx.query<{ id: string }>(
        `INSERT INTO admin_accounts (admin_code, display_name, email, password_hash, status, mfa_enabled, activated_at)
         VALUES ($1, $2, $3, $4, 'ACTIVE', TRUE, now())
         RETURNING id`,
        [adm.code, adm.name, adm.email, adminPasswordHash],
      );
      const admId = aRes.rows[0].id;
      adminIds.push(admId);
      for (const rc of adm.roles) {
        await tx.query(
          `INSERT INTO admin_role_assignments (admin_account_id, admin_role_id, assigned_by)
           VALUES ($1, $2, $3)`,
          [admId, roleIds.get(rc)!, adminIds[0]],
        );
      }
    }

    // Helper dates relative to today in IST
    const istToday = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
    const startDt = shiftIsoDays(istToday, -10);
    const endDt20 = shiftIsoDays(istToday, 20);
    const yesterday = shiftIsoDays(istToday, -1);
    const twoDaysAgo = shiftIsoDays(istToday, -2);
    const fiveDaysAgo = shiftIsoDays(istToday, -5);

    // 2. Persona 1: Delivery Partner A — Rohan Das (₹12,000/mo, ₹900 30-day goal)
    const u1 = await createSeedUser(tx, {
      phone: "+919830011101",
      email: "rohan.delivery@demo.suresavings.in",
      passwordHash: demoPasswordHash,
      legalName: "Rohan Das",
      city: "Kolkata",
      district: "Kolkata",
      state: "West Bengal",
      pinCode: "700019",
      professionGroup: "Delivery & Gig Economy",
      occupation: "Food & Medicine Delivery Partner",
      incomeRange: "₹10,000 – ₹15,000 / month",
      language: "bn",
      kycStatus: "VERIFIED",
      kycMasked: "XXXX-XXXX-4821",
    });

    await seedPersonaAFinancials(tx, u1, startDt, endDt20, yesterday, twoDaysAgo, fiveDaysAgo, istToday);

    // 3. Persona 2: Part-Time Gig Worker B — Ananya Roy (₹14,200/mo, ₹1,200 30-day goal)
    const u2 = await createSeedUser(tx, {
      phone: "+919830022202",
      email: "ananya.gig@demo.suresavings.in",
      passwordHash: demoPasswordHash,
      legalName: "Ananya Roy",
      city: "Howrah",
      district: "Howrah",
      state: "West Bengal",
      pinCode: "711101",
      professionGroup: "Delivery & Gig Economy",
      occupation: "Part-Time E-Commerce Courier",
      incomeRange: "₹12,000 – ₹18,000 / month",
      language: "en",
      kycStatus: "UNDER_REVIEW",
      kycMasked: "XXXX-XXXX-9104",
    });
    await seedPersonaBFinancials(tx, u2, startDt, endDt20, yesterday);

    // 4. Persona 3: Family Planner — Arjun Sen (₹25,000 hierarchical family goal + separate ₹30,000 scenario + Money to Receive)
    const u3 = await createSeedUser(tx, {
      phone: "+919830033303",
      email: "arjun.family@demo.suresavings.in",
      passwordHash: demoPasswordHash,
      legalName: "Arjun Sen",
      city: "Siliguri",
      district: "Darjeeling",
      state: "West Bengal",
      pinCode: "734001",
      professionGroup: "Business Owners & Tutors",
      occupation: "Private Tutor & Property Owner",
      incomeRange: "₹25,000 – ₹40,000 / month",
      language: "hi",
      kycStatus: "VERIFIED",
      kycMasked: "XXXX-XXXX-7742",
    });
    await seedFamilyPlannerFinancials(tx, u3, startDt, endDt20, yesterday, twoDaysAgo, istToday, adminIds[3]);

    // 5. Initial Reconciliation Mismatch Demo Case for Admin Ops Queue
    await tx.query(
      `INSERT INTO reconciliation_cases (
         provider_name, provider_transaction_reference, user_id,
         expected_amount_paise, provider_amount_paise, reconciliation_result, status
       ) VALUES ('simulated-custody-sandbox', 'SIM-RECON-MISMATCH-01', $1, 50000, 48000, 'AMOUNT_MISMATCH', 'OPEN')`,
      [u1],
    );

    await appendAuditLog(tx, {
      actorType: "SYSTEM",
      action: "STAGING_DEMO_SEEDED",
      resourceType: "SYSTEM",
      customerId: u1,
      newState: {
        environment: getCurrentEnvironmentMode(),
        personas: ["SS-0000000001", "SS-0000000002", "SS-0000000003"],
        activeAdminSeats: 4,
      },
    });
  });
}

function shiftIsoDays(iso: string, delta: number): string {
  const dt = new Date(`${iso}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + delta);
  return dt.toISOString().slice(0, 10);
}

async function createSeedUser(
  tx: DbExecutor,
  p: {
    phone: string;
    email: string;
    passwordHash: string;
    legalName: string;
    city: string;
    district: string;
    state: string;
    pinCode: string;
    professionGroup: string;
    occupation: string;
    incomeRange: string;
    language: "en" | "bn" | "hi";
    kycStatus: "VERIFIED" | "UNDER_REVIEW";
    kycMasked: string;
  },
): Promise<string> {
  const uRes = await tx.query<{ id: string }>(
    `INSERT INTO users (phone_e164, email, password_hash, status, phone_verified_at, email_verified_at, legal_name_verified, is_demo_fixture)
     VALUES ($1, $2, $3, 'ACTIVE', now(), now(), $4, TRUE)
     RETURNING id`,
    [p.phone, p.email, p.passwordHash, p.kycStatus === "VERIFIED"],
  );
  const userId = uRes.rows[0].id;

  await tx.query(
    `INSERT INTO user_profiles (
       user_id, full_legal_name, city, district, state, pin_code,
       profession_group_label, occupation_label, income_range_label, preferred_language, timezone_name
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'Asia/Kolkata')`,
    [
      userId,
      p.legalName,
      p.city,
      p.district,
      p.state,
      p.pinCode,
      p.professionGroup,
      p.occupation,
      p.incomeRange,
      p.language,
    ],
  );

  await tx.query(
    `INSERT INTO identity_verifications (
       user_id, provider_name, provider_case_reference, document_type, status,
       provider_token_reference, masked_identifier, verified_legal_name, verification_method,
       submitted_at, verified_at
     ) VALUES ($1, 'digilocker-sandbox', $2, 'DIGILOCKER_TOKEN', $3, $4, $5, $6, 'DIGILOCKER', now(), $7)`,
    [
      userId,
      `KYC-SEED-${userId.slice(0, 8).toUpperCase()}`,
      p.kycStatus,
      `TOK-SEED-${userId.slice(0, 6).toUpperCase()}`,
      p.kycMasked,
      p.kycStatus === "VERIFIED" ? p.legalName : null,
      p.kycStatus === "VERIFIED" ? new Date().toISOString() : null,
    ],
  );

  for (const purpose of ["ACCOUNT_PROCESSING", "NOTIFICATIONS", "GEMINI_READONLY", "SETU_AA_SANDBOX"]) {
    await tx.query(
      `INSERT INTO consent_records (
         user_id, consent_purpose, notice_version, purpose_description, status, granted_at, capture_method
       ) VALUES ($1, $2, 'DPDP-v1.0', $3, 'GRANTED', now(), 'ONBOARDING_EXPLICIT')`,
      [userId, purpose, `Explicit consent for ${purpose.toLowerCase().replace(/_/g, " ")}`],
    );
  }

  await ensureUserLedgerBooks(tx, userId);
  return userId;
}

async function seedPersonaAFinancials(
  tx: DbExecutor,
  userId: string,
  startDt: string,
  endDt20: string,
  yesterday: string,
  twoDaysAgo: string,
  fiveDaysAgo: string,
  today: string,
): Promise<void> {
  // Income: ₹12,000/month across variable delivery shifts + ₹8,500 essential expenses + ₹1,000 obligations + ₹1,000 floor
  const s1 = await tx.query<{ id: string }>(
    `INSERT INTO income_sources (user_id, source_name, income_frequency, expected_amount_paise, is_variable, started_on)
     VALUES ($1, 'Daily Delivery Payouts', 'DAILY', 40000, TRUE, $2) RETURNING id`,
    [userId, startDt],
  );
  const s2 = await tx.query<{ id: string }>(
    `INSERT INTO income_sources (user_id, source_name, income_frequency, expected_amount_paise, is_variable, started_on)
     VALUES ($1, 'Weekend Rain & Peak Incentives', 'WEEKLY', 60000, TRUE, $2) RETURNING id`,
    [userId, startDt],
  );
  await tx.query(
    `INSERT INTO income_entries (user_id, income_source_id, amount_paise, earning_date, provenance, notes)
     VALUES
       ($1, $2, 42000, $5, 'SELF_REPORTED', 'Morning + evening delivery shifts'),
       ($1, $2, 36000, $4, 'SELF_REPORTED', 'Rainy afternoon orders'),
       ($1, $3, 220000, $6, 'PARTNER_OBSERVED', 'Weekly incentive settlement observed'),
       ($1, $2, 902000, $7, 'SELF_REPORTED', 'Prior shifts this month')`,
    [userId, s1.rows[0].id, s2.rows[0].id, yesterday, twoDaysAgo, fiveDaysAgo, startDt],
  );
  await tx.query(
    `INSERT INTO essential_expense_profiles (user_id, expense_label, amount_paise, period_start, period_end, recurring)
     VALUES
       ($1, 'Room Rent & Kitchen', 600000, $2, $3, TRUE),
       ($1, 'Bike Fuel & Mobile Data', 250000, $2, $3, TRUE)`,
    [userId, startDt, endDt20],
  );
  await tx.query(
    `INSERT INTO affordability_profiles (user_id, committed_obligations_paise, protected_cash_floor_paise, saving_rate_bps, period_days)
     VALUES ($1, 100000, 100000, 7000, 30)`,
    [userId],
  );

  // Goal: ₹900 over 30 days (₹30/day target, ₹35/day affordable under 70% rule!)
  const gRes = await tx.query<{ id: string }>(
    `INSERT INTO savings_goals (user_id, goal_name, description, target_amount_paise, start_date, end_date, status, priority_rank)
     VALUES ($1, 'Bike Service & Phone Cushion', '30-day starter safety buffer from daily delivery shifts', 90000, $2, $3, 'ACTIVE', 1)
     RETURNING id`,
    [userId, startDt, endDt20],
  );
  const goalId = gRes.rows[0].id;
  const c1 = await tx.query<{ id: string }>(
    `INSERT INTO goal_categories (goal_id, category_name, priority_rank, priority_tier, is_bill_linked, bill_due_date)
     VALUES ($1, 'Bike Engine Service', 1, 'ESSENTIAL', TRUE, $2) RETURNING id`,
    [goalId, shiftIsoDays(today, 14)],
  );
  const c2 = await tx.query<{ id: string }>(
    `INSERT INTO goal_categories (goal_id, category_name, priority_rank, priority_tier)
     VALUES ($1, 'Mobile Recharge & Reserve', 2, 'IMPORTANT') RETURNING id`,
    [goalId],
  );
  await tx.query(
    `INSERT INTO goal_category_allocations (goal_id, category_id, allocated_amount_paise)
     VALUES ($1, $2, 60000), ($1, $3, 30000)`,
    [goalId, c1.rows[0].id, c2.rows[0].id],
  );

  // Self-reported calendar entries (clearly separate from simulated verified custody)
  await tx.query(
    `INSERT INTO savings_calendar_entries (user_id, goal_id, category_id, entry_date, amount_paise, entry_type, entry_status, notes)
     VALUES
       ($1, $2, $3, $4, 3000, 'SELF_REPORTED', 'RECORDED', 'Saved ₹30 after evening deliveries'),
       ($1, $2, $3, $5, 4500, 'SELF_REPORTED', 'RECORDED', 'Saved extra ₹45 on busy Sunday')`,
    [userId, goalId, c1.rows[0].id, yesterday, twoDaysAgo],
  );

  // Emergency Pocket & Protected Commitment with Simulated Verified Ledger Entries
  const pocket = await tx.query<{ id: string }>(
    `INSERT INTO emergency_pockets (user_id, pocket_name, target_amount_paise, contribution_frequency)
     VALUES ($1, 'Medical & Tyre Repair Reserve', 300000, 'DAILY') RETURNING id`,
    [userId],
  );
  const commit = await tx.query<{ id: string }>(
    `INSERT INTO protected_commitments (
       user_id, goal_id, category_id, commitment_name, protected_from, maturity_date,
       cooling_off_seconds, terms_version, terms_accepted_at, bill_release_enabled
     ) VALUES ($1, $2, $3, 'Bike Service Protected Lock', $4, $5, 86400, 'v1.0-MODEL-A', now(), TRUE)
     RETURNING id`,
    [userId, goalId, c1.rows[0].id, startDt, endDt20],
  );
  await tx.query(
    `INSERT INTO bill_release_instructions (
       user_id, protected_commitment_id, category_id, bill_description, payee_reference_token,
       due_date, maximum_amount_paise, status
     ) VALUES ($1, $2, $3, 'Authorized Service Garage Periodic Bill', 'PAYEE-GARAGE-001', $4, 50000, 'SCHEDULED')`,
    [userId, commit.rows[0].id, c1.rows[0].id, shiftIsoDays(today, 14)],
  );

  const books = await ensureUserLedgerBooks(tx, userId);
  const emAsset = await tx.query<{ id: string }>(
    `SELECT id FROM ledger_accounts WHERE ledger_book_id = $1 AND account_code = '1002-EMERGENCY-CUSTODY'`,
    [books.books.EMERGENCY_FUND],
  );
  const cmAsset = await tx.query<{ id: string }>(
    `SELECT id FROM ledger_accounts WHERE ledger_book_id = $1 AND account_code = '1003-COMMITMENT-CUSTODY'`,
    [books.books.COMMITMENT],
  );

  await postBalancedJournalInTx(tx, {
    ledgerBookId: books.books.EMERGENCY_FUND,
    bookType: "EMERGENCY_FUND",
    ownerUserId: userId,
    journalType: "SIMULATED_EMERGENCY_DEPOSIT",
    sourceType: "SEED_SIMULATED",
    sourceReference: "SIM-EM-SEED-01",
    idempotencyKey: "SEED-EM-01",
    description: "SIMULATED emergency reserve deposit (Staging Demo)",
    initiatedBy: userId,
    postings: [
      { accountId: emAsset.rows[0].id, accountCode: "1002-EMERGENCY-CUSTODY", side: "DEBIT", amountPaise: 120_000n },
      { accountId: books.accounts.emergencyLiabilityId, accountCode: "2002-EMERGENCY-RESERVE", side: "CREDIT", amountPaise: 120_000n },
    ],
  });

  await postBalancedJournalInTx(tx, {
    ledgerBookId: books.books.COMMITMENT,
    bookType: "COMMITMENT",
    ownerUserId: userId,
    journalType: "SIMULATED_COMMITMENT_DEPOSIT",
    sourceType: "SEED_SIMULATED",
    sourceReference: "SIM-CM-SEED-01",
    idempotencyKey: "SEED-CM-01",
    description: "SIMULATED protected commitment deposit (Staging Demo)",
    initiatedBy: userId,
    postings: [
      { accountId: cmAsset.rows[0].id, accountCode: "1003-COMMITMENT-CUSTODY", side: "DEBIT", amountPaise: 45_000n },
      { accountId: books.accounts.commitmentLiabilityId, accountCode: "2003-COMMITMENT-LOCKED", side: "CREDIT", amountPaise: 45_000n },
    ],
  });

  await tx.query(
    `INSERT INTO deposit_intents (
       user_id, goal_id, amount_paise, provider_name, provider_intent_reference, environment, status, idempotency_key
     ) VALUES ($1, $2, 15000, 'simulated-custody-sandbox', 'SIM-PEND-SEED-01', 'STAGING', 'PENDING', 'SEED-PEND-01')`,
    [userId, goalId],
  );

  await computeAndSnapshotSixBalances(tx, userId, true);

  // Money to Receive (with carry-forward example ₹900 -> ₹1,800)
  const rec1 = await tx.query<{ id: string }>(
    `INSERT INTO receivable_accounts (user_id, payer_name, payer_phone_e164, payment_purpose, notes)
     VALUES ($1, 'Suman Mondal', '+919830099901', 'Shared Fuel & Delivery Helmet Advance', 'Splits monthly') RETURNING id`,
    [userId],
  );
  const sch1 = await tx.query<{ id: string }>(
    `INSERT INTO receivable_schedules (receivable_account_id, expected_amount_paise, frequency, start_date, next_due_date)
     VALUES ($1, 90000, 'MONTHLY', $2, $3) RETURNING id`,
    [rec1.rows[0].id, startDt, shiftIsoDays(today, 20)],
  );
  await tx.query(
    `INSERT INTO receivable_installments (
       receivable_account_id, schedule_id, period_start, period_end, due_date,
       opening_outstanding_paise, scheduled_amount_paise, amount_paid_cache_paise, status
     ) VALUES ($1, $2, $3, $3, $4, 90000, 90000, 50000, 'PARTIALLY_PAID')`,
    [rec1.rows[0].id, sch1.rows[0].id, yesterday, yesterday],
  );

  // One pending withdrawal request awaiting Admin Dual Approval
  await tx.query(
    `INSERT INTO withdrawal_requests (
       user_id, protected_commitment_id, request_reference, requested_amount_paise,
       reason, is_medical_emergency, status, review_deadline_at, sla_deadline_at,
       cooling_off_started_at, cooling_off_completed_at
     ) VALUES (
       $1, $2, 'WDR-DEMO-0001', 20000,
       'Urgent brake pad replacement needed to keep delivering safely', FALSE,
       'UNDER_REVIEW', now() + interval '1 day', now() + interval '3 days',
       now() - interval '2 days', now() - interval '1 day'
     )`,
    [userId, commit.rows[0].id],
  );

  void pocket;
}

async function seedPersonaBFinancials(
  tx: DbExecutor,
  userId: string,
  startDt: string,
  endDt20: string,
  yesterday: string,
): Promise<void> {
  const s1 = await tx.query<{ id: string }>(
    `INSERT INTO income_sources (user_id, source_name, income_frequency, expected_amount_paise, is_variable, started_on)
     VALUES ($1, 'Part-Time Courier Shifts', 'DAILY', 55000, TRUE, $2) RETURNING id`,
    [userId, startDt],
  );
  await tx.query(
    `INSERT INTO income_entries (user_id, income_source_id, amount_paise, earning_date, provenance)
     VALUES ($1, $2, 1420000, $3, 'SELF_REPORTED')`,
    [userId, s1.rows[0].id, yesterday],
  );
  await tx.query(
    `INSERT INTO essential_expense_profiles (user_id, expense_label, amount_paise, period_start, period_end, recurring)
     VALUES ($1, 'Household & Commute Essentials', 1010000, $2, $3, TRUE)`,
    [userId, startDt, endDt20],
  );
  await tx.query(
    `INSERT INTO affordability_profiles (user_id, committed_obligations_paise, protected_cash_floor_paise, saving_rate_bps, period_days)
     VALUES ($1, 110000, 70000, 7000, 30)`,
    [userId],
  );
  const g = await tx.query<{ id: string }>(
    `INSERT INTO savings_goals (user_id, goal_name, description, target_amount_paise, start_date, end_date, status, priority_rank)
     VALUES ($1, 'School Books & Utility Buffer', '₹1,200 30-day goal with recovery mode tracking', 120000, $2, $3, 'ACTIVE', 1) RETURNING id`,
    [userId, startDt, endDt20],
  );
  const c = await tx.query<{ id: string }>(
    `INSERT INTO goal_categories (goal_id, category_name, priority_rank, priority_tier)
     VALUES ($1, 'Books & Stationery', 1, 'ESSENTIAL') RETURNING id`,
    [g.rows[0].id],
  );
  await tx.query(
    `INSERT INTO goal_category_allocations (goal_id, category_id, allocated_amount_paise) VALUES ($1, $2, 120000)`,
    [g.rows[0].id, c.rows[0].id],
  );
  await computeAndSnapshotSixBalances(tx, userId, true);
}

async function seedFamilyPlannerFinancials(
  tx: DbExecutor,
  userId: string,
  startDt: string,
  endDt20: string,
  yesterday: string,
  twoDaysAgo: string,
  today: string,
  adminId: string,
): Promise<void> {
  // Income & Expenses
  const s1 = await tx.query<{ id: string }>(
    `INSERT INTO income_sources (user_id, source_name, income_frequency, expected_amount_paise, is_variable, started_on)
     VALUES ($1, 'Private Tuition Batches', 'MONTHLY', 2800000, TRUE, $2) RETURNING id`,
    [userId, startDt],
  );
  const s2 = await tx.query<{ id: string }>(
    `INSERT INTO income_sources (user_id, source_name, income_frequency, expected_amount_paise, is_variable, started_on)
     VALUES ($1, 'Room Rent Income', 'MONTHLY', 1200000, FALSE, $2) RETURNING id`,
    [userId, startDt],
  );
  await tx.query(
    `INSERT INTO income_entries (user_id, income_source_id, amount_paise, earning_date, provenance)
     VALUES ($1, $2, 2800000, $4, 'SELF_REPORTED'), ($1, $3, 1200000, $4, 'PARTNER_OBSERVED')`,
    [userId, s1.rows[0].id, s2.rows[0].id, yesterday],
  );
  await tx.query(
    `INSERT INTO essential_expense_profiles (user_id, expense_label, amount_paise, period_start, period_end, recurring)
     VALUES ($1, 'Monthly Household Essentials', 1600000, $2, $3, TRUE)`,
    [userId, startDt, endDt20],
  );
  await tx.query(
    `INSERT INTO affordability_profiles (user_id, committed_obligations_paise, protected_cash_floor_paise, saving_rate_bps, period_days)
     VALUES ($1, 300000, 400000, 7000, 30)`,
    [userId],
  );

  // Independent ₹25,000 Family Goal (Section 10.10.2 — exact arithmetic)
  const g25 = await tx.query<{ id: string }>(
    `INSERT INTO savings_goals (user_id, goal_name, description, target_amount_paise, start_date, end_date, status, priority_rank)
     VALUES ($1, 'Monthly Family Priority Plan (₹25,000)', 'Independent ₹25,000 multi-tier recursive category goal', 2500000, $2, $3, 'ACTIVE', 1)
     RETURNING id`,
    [userId, startDt, endDt20],
  );
  const g25Id = g25.rows[0].id;

  const insertCat = async (goalId: string, name: string, parentId: string | null, rank: number, tier: "ESSENTIAL" | "IMPORTANT" | "DESIRABLE", billDue?: string) => {
    const r = await tx.query<{ id: string }>(
      `INSERT INTO goal_categories (goal_id, parent_category_id, category_name, priority_rank, priority_tier, is_bill_linked, bill_due_date)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
      [goalId, parentId, name, rank, tier, Boolean(billDue), billDue ?? null],
    );
    return r.rows[0].id;
  };
  const allocLeaf = async (goalId: string, catId: string, paise: number) => {
    await tx.query(
      `INSERT INTO goal_category_allocations (goal_id, category_id, allocated_amount_paise) VALUES ($1,$2,$3)`,
      [goalId, catId, paise],
    );
  };

  const hc = await insertCat(g25Id, "Healthcare and family", null, 1, "ESSENTIAL");
  await allocLeaf(g25Id, await insertCat(g25Id, "Self", hc, 1, "ESSENTIAL"), 150_000);
  await allocLeaf(g25Id, await insertCat(g25Id, "Spouse", hc, 2, "ESSENTIAL"), 200_000);
  await allocLeaf(g25Id, await insertCat(g25Id, "Father", hc, 3, "ESSENTIAL"), 250_000);
  await allocLeaf(g25Id, await insertCat(g25Id, "Mother", hc, 4, "ESSENTIAL"), 200_000);

  const hh = await insertCat(g25Id, "Household responsibilities", null, 2, "ESSENTIAL");
  await allocLeaf(g25Id, await insertCat(g25Id, "Rent", hh, 1, "ESSENTIAL", shiftIsoDays(today, 5)), 400_000);
  await allocLeaf(g25Id, await insertCat(g25Id, "Electricity", hh, 2, "ESSENTIAL", shiftIsoDays(today, 8)), 100_000);
  await allocLeaf(g25Id, await insertCat(g25Id, "Maintenance", hh, 3, "IMPORTANT"), 50_000);
  await allocLeaf(g25Id, await insertCat(g25Id, "Water", hh, 4, "IMPORTANT"), 50_000);
  await allocLeaf(g25Id, await insertCat(g25Id, "Groceries", hh, 5, "ESSENTIAL"), 400_000);
  await allocLeaf(g25Id, await insertCat(g25Id, "Tuition", hh, 6, "IMPORTANT"), 200_000);

  const veh = await insertCat(g25Id, "Vehicle", null, 3, "IMPORTANT");
  await allocLeaf(g25Id, await insertCat(g25Id, "Maintenance", veh, 1, "IMPORTANT"), 50_000);
  await allocLeaf(g25Id, await insertCat(g25Id, "Cleaning", veh, 2, "DESIRABLE"), 50_000);

  const fut = await insertCat(g25Id, "Future purchase", null, 4, "DESIRABLE");
  await allocLeaf(g25Id, await insertCat(g25Id, "Family purchase", fut, 1, "DESIRABLE"), 200_000);

  const oth = await insertCat(g25Id, "Other reserve", null, 5, "DESIRABLE");
  await allocLeaf(g25Id, await insertCat(g25Id, "User-defined reserve", oth, 1, "DESIRABLE"), 200_000);

  // Separate ₹30,000 Scenario (Section 10.10.1)
  const g30 = await tx.query<{ id: string }>(
    `INSERT INTO savings_goals (user_id, goal_name, description, target_amount_paise, start_date, end_date, status, priority_rank)
     VALUES ($1, 'Extended Family Buffer (₹30,000)', 'Separate ₹30,000 family scenario matching detailed category breakdown', 3000000, $2, $3, 'ACTIVE', 2)
     RETURNING id`,
    [userId, startDt, shiftIsoDays(today, 35)],
  );
  const g30Id = g30.rows[0].id;
  await allocLeaf(g30Id, await insertCat(g30Id, "Medicine", null, 1, "ESSENTIAL"), 1_000_000);
  await allocLeaf(g30Id, await insertCat(g30Id, "Home", null, 2, "ESSENTIAL"), 1_500_000);
  await allocLeaf(g30Id, await insertCat(g30Id, "Vehicle", null, 3, "IMPORTANT"), 100_000);
  await allocLeaf(g30Id, await insertCat(g30Id, "Future goal", null, 4, "DESIRABLE"), 300_000);
  await allocLeaf(g30Id, await insertCat(g30Id, "Others/bank deposit", null, 5, "DESIRABLE"), 100_000);

  // Calendar entries on g25
  const sampleLeaf = await tx.query<{ id: string }>(
    `SELECT id FROM goal_categories WHERE goal_id = $1 AND parent_category_id IS NOT NULL LIMIT 1`,
    [g25Id],
  );
  await tx.query(
    `INSERT INTO savings_calendar_entries (user_id, goal_id, category_id, entry_date, amount_paise, entry_type, entry_status, notes)
     VALUES
       ($1, $2, $3, $4, 85000, 'SELF_REPORTED', 'RECORDED', 'Tuition batch savings allocated'),
       ($1, $2, $3, $5, 90000, 'SELF_REPORTED', 'RECORDED', 'Consistent daily transfer note')`,
    [userId, g25Id, sampleLeaf.rows[0].id, yesterday, twoDaysAgo],
  );

  // Verified Simulated Balances + Commitment + Emergency Pocket
  await tx.query(
    `INSERT INTO emergency_pockets (user_id, pocket_name, target_amount_paise, contribution_frequency)
     VALUES ($1, 'Family Medical Instant Pocket', 1000000, 'WEEKLY')`,
    [userId],
  );
  const commit = await tx.query<{ id: string }>(
    `INSERT INTO protected_commitments (
       user_id, goal_id, commitment_name, protected_from, maturity_date,
       cooling_off_seconds, terms_version, terms_accepted_at, bill_release_enabled
     ) VALUES ($1, $2, 'Rent & Medicine Lock', $3, $4, 86400, 'v1.0-MODEL-A', now(), TRUE) RETURNING id`,
    [userId, g25Id, startDt, endDt20],
  );

  const books = await ensureUserLedgerBooks(tx, userId);
  const emAsset = await tx.query<{ id: string }>(
    `SELECT id FROM ledger_accounts WHERE ledger_book_id = $1 AND account_code = '1002-EMERGENCY-CUSTODY'`,
    [books.books.EMERGENCY_FUND],
  );
  const cmAsset = await tx.query<{ id: string }>(
    `SELECT id FROM ledger_accounts WHERE ledger_book_id = $1 AND account_code = '1003-COMMITMENT-CUSTODY'`,
    [books.books.COMMITMENT],
  );

  await postBalancedJournalInTx(tx, {
    ledgerBookId: books.books.CUSTODY_MIRROR,
    bookType: "CUSTODY_MIRROR",
    ownerUserId: userId,
    journalType: "SIMULATED_GOAL_DEPOSIT",
    sourceType: "SEED_SIMULATED",
    sourceReference: "SIM-U3-GOAL-01",
    idempotencyKey: "SEED-U3-GOAL-01",
    description: "SIMULATED goal deposit (Staging Demo)",
    initiatedBy: userId,
    postings: [
      { accountId: books.accounts.custodyAssetId, accountCode: "1001-CUSTODY-ASSET", side: "DEBIT", amountPaise: 450_000n },
      { accountId: books.accounts.goalLiabilityId, accountCode: "2001-GOAL-VERIFIED", side: "CREDIT", amountPaise: 450_000n },
    ],
  });
  await postBalancedJournalInTx(tx, {
    ledgerBookId: books.books.EMERGENCY_FUND,
    bookType: "EMERGENCY_FUND",
    ownerUserId: userId,
    journalType: "SIMULATED_EMERGENCY_DEPOSIT",
    sourceType: "SEED_SIMULATED",
    sourceReference: "SIM-U3-EM-01",
    idempotencyKey: "SEED-U3-EM-01",
    description: "SIMULATED emergency reserve deposit (Staging Demo)",
    initiatedBy: userId,
    postings: [
      { accountId: emAsset.rows[0].id, accountCode: "1002-EMERGENCY-CUSTODY", side: "DEBIT", amountPaise: 120_000n },
      { accountId: books.accounts.emergencyLiabilityId, accountCode: "2002-EMERGENCY-RESERVE", side: "CREDIT", amountPaise: 120_000n },
    ],
  });
  await postBalancedJournalInTx(tx, {
    ledgerBookId: books.books.COMMITMENT,
    bookType: "COMMITMENT",
    ownerUserId: userId,
    journalType: "SIMULATED_COMMITMENT_DEPOSIT",
    sourceType: "SEED_SIMULATED",
    sourceReference: "SIM-U3-CM-01",
    idempotencyKey: "SEED-U3-CM-01",
    description: "SIMULATED locked commitment deposit (Staging Demo)",
    initiatedBy: userId,
    postings: [
      { accountId: cmAsset.rows[0].id, accountCode: "1003-COMMITMENT-CUSTODY", side: "DEBIT", amountPaise: 330_000n },
      { accountId: books.accounts.commitmentLiabilityId, accountCode: "2003-COMMITMENT-LOCKED", side: "CREDIT", amountPaise: 330_000n },
    ],
  });

  await computeAndSnapshotSixBalances(tx, userId, true);

  // Money to Receive: Student Tuition (minor routed to parent/guardian ADV-12) + Tenant Room Rent
  const recStudent = await tx.query<{ id: string }>(
    `INSERT INTO receivable_accounts (
       user_id, payer_name, payer_phone_e164, payment_purpose,
       is_minor_or_student, guardian_name, guardian_phone_e164, notes
     ) VALUES ($1, 'Aarav Mukherjee (Class 10 Batch)', NULL, 'Monthly Mathematics Tuition', TRUE, 'Mrs. Sharmila Mukherjee', '+919831144556', 'Parent-safe guardian reminder routing enforced')
     RETURNING id`,
    [userId],
  );
  const schStudent = await tx.query<{ id: string }>(
    `INSERT INTO receivable_schedules (receivable_account_id, expected_amount_paise, frequency, start_date, next_due_date)
     VALUES ($1, 150000, 'MONTHLY', $2, $3) RETURNING id`,
    [recStudent.rows[0].id, startDt, shiftIsoDays(today, 20)],
  );
  await tx.query(
    `INSERT INTO receivable_installments (
       receivable_account_id, schedule_id, period_start, period_end, due_date,
       opening_outstanding_paise, scheduled_amount_paise, amount_paid_cache_paise, status
     ) VALUES ($1, $2, $3, $3, $3, 0, 150000, 0, 'OVERDUE')`,
    [recStudent.rows[0].id, schStudent.rows[0].id, twoDaysAgo],
  );

  const recTenant = await tx.query<{ id: string }>(
    `INSERT INTO receivable_accounts (user_id, payer_name, payer_phone_e164, payer_email, payment_purpose)
     VALUES ($1, 'Debashis Paul (Room 2B)', '+919831177889', 'debashis.tenant@example.com', 'Monthly Room Rent')
     RETURNING id`,
    [userId],
  );
  const schTenant = await tx.query<{ id: string }>(
    `INSERT INTO receivable_schedules (receivable_account_id, expected_amount_paise, frequency, start_date, next_due_date)
     VALUES ($1, 650000, 'MONTHLY', $2, $3) RETURNING id`,
    [recTenant.rows[0].id, startDt, shiftIsoDays(today, 20)],
  );
  await tx.query(
    `INSERT INTO receivable_installments (
       receivable_account_id, schedule_id, period_start, period_end, due_date,
       opening_outstanding_paise, scheduled_amount_paise, amount_paid_cache_paise, status
     ) VALUES ($1, $2, $3, $3, $3, 0, 650000, 650000, 'PAID')`,
    [recTenant.rows[0].id, schTenant.rows[0].id, yesterday],
  );

  // Sample Support Ticket
  await tx.query(
    `INSERT INTO support_tickets (ticket_reference, user_id, category_label, description, assigned_admin_id, status)
     VALUES ('TKT-2026-0101', $1, 'Bill Release Scheduling', 'Confirming how Model A notifies when Rent category reaches due date.', $2, 'ASSIGNED')`,
    [userId, adminId],
  );
  await tx.query(
    `INSERT INTO notifications (user_id, notification_type, title, message, language_code, channel, delivery_status)
     VALUES ($1, 'GOAL_REMINDER', 'Daily Target Active', 'Your ₹25,000 family goal is active in Model A tracking + sandbox mode.', 'hi', 'IN_APP', 'DELIVERED')`,
    [userId],
  );

  void commit;
}
