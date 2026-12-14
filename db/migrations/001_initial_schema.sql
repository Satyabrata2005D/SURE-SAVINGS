-- SURE SAVINGS — Authoritative PostgreSQL Schema (Section 3 of Implementation Plan v1.0)
-- All monetary amounts are strictly BIGINT integer paise (INV-02 / ADR-05).

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS citext;

-- Foundational Enumerations (Section 3.4 & 3.9.2)
DO $$ BEGIN CREATE TYPE account_status AS ENUM ('PENDING_VERIFICATION', 'ACTIVE', 'SUSPENDED', 'CLOSED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE verification_status AS ENUM ('NOT_SUBMITTED', 'SUBMITTED', 'UNDER_REVIEW', 'VERIFIED', 'REJECTED', 'CORRECTION_REQUIRED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE income_frequency AS ENUM ('DAILY', 'WEEKLY', 'MONTHLY', 'QUARTERLY', 'YEARLY', 'IRREGULAR', 'CUSTOM'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE goal_status AS ENUM ('DRAFT', 'ACTIVE', 'PAUSED', 'EXTENDED', 'COMPLETED', 'SHORTFALL_REVIEW', 'CANCELLED', 'ARCHIVED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE ledger_book_type AS ENUM ('TRACKING_MEMO', 'CUSTODY_MIRROR', 'EMERGENCY_FUND', 'COMMITMENT'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE ledger_account_class AS ENUM ('ASSET', 'LIABILITY', 'EQUITY', 'INCOME', 'EXPENSE', 'MEMORANDUM'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE journal_status AS ENUM ('DRAFT', 'POSTED', 'REVERSED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE posting_side AS ENUM ('DEBIT', 'CREDIT'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE savings_entry_type AS ENUM ('SELF_REPORTED', 'PARTNER_VERIFIED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE savings_entry_status AS ENUM ('PENDING', 'RECORDED', 'VERIFIED', 'FAILED', 'REVERSED', 'REFUNDED', 'CANCELLED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE deposit_status AS ENUM ('INITIATED', 'PENDING', 'PROCESSING', 'SUCCEEDED', 'FAILED', 'REVERSED', 'REFUNDED', 'EXPIRED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE commitment_status AS ENUM ('ACTIVE', 'PARTIALLY_RELEASED', 'RELEASE_PENDING', 'RELEASED', 'EXPIRED', 'CANCELLED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE withdrawal_status AS ENUM ('SUBMITTED', 'COOLING_OFF', 'UNDER_REVIEW', 'DUAL_APPROVAL_PENDING', 'APPROVED', 'PROCESSING', 'COMPLETED', 'REJECTED', 'CANCELLED', 'SLA_ESCALATED', 'FAILED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE calendar_status AS ENUM ('UPCOMING', 'SAVED', 'PARTIALLY_SAVED', 'ABOVE_TARGET', 'MISSED', 'PAUSED', 'COMPLETED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE receivable_status AS ENUM ('SCHEDULED', 'DUE', 'PARTIALLY_PAID', 'PAID', 'OVERDUE', 'ARCHIVED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE receivable_payment_source AS ENUM ('USER_CONFIRMED', 'PARTNER_VERIFIED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE receivable_frequency AS ENUM ('ONE_TIME', 'DAILY', 'WEEKLY', 'MONTHLY', 'QUARTERLY', 'YEARLY', 'CUSTOM'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE admin_status AS ENUM ('INVITED', 'ACTIVE', 'SUSPENDED', 'REVOKED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE consent_status AS ENUM ('PENDING', 'GRANTED', 'REVOKED', 'EXPIRED', 'REJECTED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE environment_mode AS ENUM ('DEVELOPMENT', 'STAGING', 'PRODUCTION'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE OR REPLACE FUNCTION assert_positive_paise(p_amount BIGINT)
RETURNS BIGINT LANGUAGE plpgsql IMMUTABLE AS $$
BEGIN
  IF p_amount < 0 THEN
    RAISE EXCEPTION 'Monetary amount cannot be negative';
  END IF;
  RETURN p_amount;
END;
$$;

-- 3.5 Identity and Profile Schema
CREATE SEQUENCE IF NOT EXISTS customer_code_seq START WITH 1 INCREMENT BY 1;

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_number BIGINT NOT NULL UNIQUE DEFAULT nextval('customer_code_seq'),
  customer_code TEXT GENERATED ALWAYS AS ('SS-' || lpad(customer_number::TEXT, 10, '0')) STORED UNIQUE,
  phone_e164 TEXT UNIQUE,
  email CITEXT UNIQUE,
  password_hash TEXT,
  status account_status NOT NULL DEFAULT 'PENDING_VERIFICATION',
  phone_verified_at TIMESTAMPTZ,
  email_verified_at TIMESTAMPTZ,
  legal_name_verified BOOLEAN NOT NULL DEFAULT FALSE,
  is_demo_fixture BOOLEAN NOT NULL DEFAULT FALSE,
  account_created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_login_at TIMESTAMPTZ,
  archived_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_customer_contact CHECK (phone_e164 IS NOT NULL OR email IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS idx_users_status ON users(status);
CREATE INDEX IF NOT EXISTS idx_users_created ON users(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_users_active ON users(id) WHERE archived_at IS NULL;

CREATE TABLE IF NOT EXISTS user_profiles (
  user_id UUID PRIMARY KEY REFERENCES users(id),
  full_legal_name TEXT NOT NULL,
  profile_photo_object_key TEXT,
  address_line_1 TEXT,
  address_line_2 TEXT,
  locality TEXT,
  city TEXT,
  district TEXT,
  state TEXT,
  pin_code TEXT,
  country_code CHAR(2) NOT NULL DEFAULT 'IN',
  profession_group_label TEXT,
  occupation_label TEXT,
  income_range_label TEXT,
  preferred_language VARCHAR(5) NOT NULL DEFAULT 'en',
  timezone_name TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  version INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_pin_code CHECK (pin_code IS NULL OR pin_code ~ '^[0-9]{6}$')
);
CREATE INDEX IF NOT EXISTS idx_profiles_occupation ON user_profiles(occupation_label);
CREATE INDEX IF NOT EXISTS idx_profiles_language ON user_profiles(preferred_language);

CREATE TABLE IF NOT EXISTS identity_verifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  provider_name TEXT NOT NULL,
  provider_case_reference TEXT NOT NULL,
  document_type TEXT NOT NULL,
  status verification_status NOT NULL DEFAULT 'NOT_SUBMITTED',
  provider_token_reference TEXT,
  masked_identifier TEXT,
  verified_legal_name TEXT,
  verification_method TEXT NOT NULL,
  consent_reference TEXT,
  submitted_at TIMESTAMPTZ,
  reviewed_at TIMESTAMPTZ,
  verified_at TIMESTAMPTZ,
  rejection_reason TEXT,
  correction_instructions TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_provider_case UNIQUE(provider_name, provider_case_reference)
);
CREATE INDEX IF NOT EXISTS idx_identity_user_status ON identity_verifications(user_id, status);
CREATE INDEX IF NOT EXISTS idx_identity_pending ON identity_verifications(status, created_at)
  WHERE status IN ('SUBMITTED', 'UNDER_REVIEW');

CREATE TABLE IF NOT EXISTS auth_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  session_token_hash TEXT NOT NULL UNIQUE,
  refresh_token_hash TEXT,
  device_label TEXT,
  device_fingerprint_hash TEXT,
  ip_address INET,
  user_agent TEXT,
  issued_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  last_activity_at TIMESTAMPTZ,
  CONSTRAINT chk_session_expiry CHECK (expires_at > issued_at)
);
CREATE INDEX IF NOT EXISTS idx_auth_sessions_user ON auth_sessions(user_id, expires_at DESC);
CREATE INDEX IF NOT EXISTS idx_auth_sessions_active ON auth_sessions(user_id, expires_at)
  WHERE revoked_at IS NULL;

-- 3.6 Income and Affordability Schema
CREATE TABLE IF NOT EXISTS income_sources (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  source_name TEXT NOT NULL,
  income_frequency income_frequency NOT NULL,
  custom_frequency_description TEXT,
  expected_amount_paise BIGINT CHECK (expected_amount_paise >= 0),
  is_variable BOOLEAN NOT NULL DEFAULT TRUE,
  started_on DATE,
  ended_on DATE,
  notes TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  archived_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_income_frequency CHECK (
    income_frequency <> 'CUSTOM' OR custom_frequency_description IS NOT NULL
  )
);
CREATE INDEX IF NOT EXISTS idx_income_sources_user ON income_sources(user_id, started_on DESC);
CREATE INDEX IF NOT EXISTS idx_income_sources_active ON income_sources(user_id, created_at DESC)
  WHERE archived_at IS NULL;

CREATE TABLE IF NOT EXISTS income_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  income_source_id UUID NOT NULL REFERENCES income_sources(id),
  amount_paise BIGINT NOT NULL CHECK (amount_paise >= 0),
  currency_code CHAR(3) NOT NULL DEFAULT 'INR',
  earning_date DATE NOT NULL,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  provenance TEXT NOT NULL CHECK (provenance IN ('SELF_REPORTED', 'PARTNER_OBSERVED', 'VERIFIED')),
  external_reference TEXT,
  correction_of UUID REFERENCES income_entries(id),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_income_entries_user_date ON income_entries(user_id, earning_date DESC);
CREATE INDEX IF NOT EXISTS idx_income_entries_source_date ON income_entries(income_source_id, earning_date DESC);
CREATE UNIQUE INDEX IF NOT EXISTS uq_income_external_ref ON income_entries(external_reference)
  WHERE external_reference IS NOT NULL;

CREATE TABLE IF NOT EXISTS essential_expense_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  expense_label TEXT NOT NULL,
  amount_paise BIGINT NOT NULL CHECK (amount_paise >= 0),
  period_start DATE NOT NULL,
  period_end DATE NOT NULL,
  recurring BOOLEAN NOT NULL DEFAULT FALSE,
  user_confirmed_at TIMESTAMPTZ,
  archived_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_expense_period CHECK (period_end >= period_start)
);
CREATE INDEX IF NOT EXISTS idx_expense_profiles_user_period ON essential_expense_profiles(user_id, period_start, period_end)
  WHERE archived_at IS NULL;

CREATE TABLE IF NOT EXISTS affordability_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  committed_obligations_paise BIGINT NOT NULL DEFAULT 0 CHECK (committed_obligations_paise >= 0),
  protected_cash_floor_paise BIGINT NOT NULL DEFAULT 0 CHECK (protected_cash_floor_paise >= 0),
  saving_rate_bps INTEGER NOT NULL DEFAULT 7000 CHECK (saving_rate_bps = 7000),
  period_days INTEGER NOT NULL DEFAULT 30 CHECK (period_days > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_affordability_profile_user ON affordability_profiles(user_id);

-- 3.7 Dynamic Goals, Recursive Categories & Allocations
CREATE TABLE IF NOT EXISTS savings_goals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  goal_name TEXT NOT NULL,
  description TEXT,
  target_amount_paise BIGINT NOT NULL CHECK (target_amount_paise >= 0),
  currency_code CHAR(3) NOT NULL DEFAULT 'INR',
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  timezone_name TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  status goal_status NOT NULL DEFAULT 'DRAFT',
  priority_rank INTEGER,
  allow_unallocated_activation BOOLEAN NOT NULL DEFAULT FALSE,
  progress_counts_self_reported BOOLEAN NOT NULL DEFAULT TRUE,
  calculation_policy_version INTEGER NOT NULL DEFAULT 1,
  version INTEGER NOT NULL DEFAULT 1,
  pause_started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  archived_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_goal_dates CHECK (end_date >= start_date)
);
CREATE INDEX IF NOT EXISTS idx_goals_user_status ON savings_goals(user_id, status, start_date);
CREATE INDEX IF NOT EXISTS idx_goals_active_deadline ON savings_goals(end_date) WHERE status IN ('ACTIVE', 'EXTENDED');
CREATE INDEX IF NOT EXISTS idx_goals_user_active ON savings_goals(user_id, updated_at DESC) WHERE archived_at IS NULL;

CREATE TABLE IF NOT EXISTS goal_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  goal_id UUID NOT NULL REFERENCES savings_goals(id),
  parent_category_id UUID REFERENCES goal_categories(id),
  category_name TEXT NOT NULL,
  description TEXT,
  priority_rank INTEGER,
  priority_tier TEXT CHECK (priority_tier IS NULL OR priority_tier IN ('ESSENTIAL', 'IMPORTANT', 'DESIRABLE')),
  is_bill_linked BOOLEAN NOT NULL DEFAULT FALSE,
  bill_due_date DATE,
  version INTEGER NOT NULL DEFAULT 1,
  archived_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_no_direct_self_parent CHECK (parent_category_id IS NULL OR parent_category_id <> id),
  CONSTRAINT chk_bill_due_date CHECK (is_bill_linked = FALSE OR bill_due_date IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS idx_categories_goal_parent ON goal_categories(goal_id, parent_category_id);
CREATE INDEX IF NOT EXISTS idx_categories_active ON goal_categories(goal_id, created_at) WHERE archived_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_categories_parent_lookup ON goal_categories(parent_category_id) WHERE parent_category_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS goal_participants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  goal_id UUID NOT NULL REFERENCES savings_goals(id),
  display_name TEXT NOT NULL,
  relationship_label TEXT,
  notes TEXT,
  archived_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_goal_participants_goal ON goal_participants(goal_id) WHERE archived_at IS NULL;

CREATE TABLE IF NOT EXISTS goal_category_allocations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  goal_id UUID NOT NULL REFERENCES savings_goals(id),
  category_id UUID NOT NULL REFERENCES goal_categories(id),
  participant_id UUID REFERENCES goal_participants(id),
  allocated_amount_paise BIGINT NOT NULL CHECK (allocated_amount_paise >= 0),
  version INTEGER NOT NULL DEFAULT 1,
  effective_from DATE NOT NULL DEFAULT CURRENT_DATE,
  effective_to DATE,
  archived_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_allocation_dates CHECK (effective_to IS NULL OR effective_to >= effective_from)
);
CREATE INDEX IF NOT EXISTS idx_allocations_goal ON goal_category_allocations(goal_id);
CREATE INDEX IF NOT EXISTS idx_allocations_category ON goal_category_allocations(category_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_current_category_allocation ON goal_category_allocations(
  category_id,
  COALESCE(participant_id, '00000000-0000-0000-0000-000000000000'::UUID)
) WHERE archived_at IS NULL AND effective_to IS NULL;

-- 3.7 Double-Entry Financial Ledger
CREATE TABLE IF NOT EXISTS ledger_books (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id UUID REFERENCES users(id),
  book_type ledger_book_type NOT NULL,
  currency_code CHAR(3) NOT NULL DEFAULT 'INR',
  environment environment_mode NOT NULL,
  provider_reference TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_ledger_books_owner ON ledger_books(owner_user_id, book_type);

CREATE TABLE IF NOT EXISTS ledger_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ledger_book_id UUID NOT NULL REFERENCES ledger_books(id),
  owner_user_id UUID REFERENCES users(id),
  account_code TEXT NOT NULL,
  account_name TEXT NOT NULL,
  account_class ledger_account_class NOT NULL,
  normal_side posting_side NOT NULL,
  is_control_account BOOLEAN NOT NULL DEFAULT FALSE,
  archived_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_ledger_account_code UNIQUE(ledger_book_id, account_code)
);
CREATE INDEX IF NOT EXISTS idx_ledger_accounts_owner ON ledger_accounts(owner_user_id, ledger_book_id) WHERE archived_at IS NULL;

CREATE TABLE IF NOT EXISTS ledger_journal_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ledger_book_id UUID NOT NULL REFERENCES ledger_books(id),
  owner_user_id UUID REFERENCES users(id),
  journal_reference TEXT NOT NULL UNIQUE,
  journal_type TEXT NOT NULL,
  source_type TEXT NOT NULL,
  source_reference TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  status journal_status NOT NULL DEFAULT 'DRAFT',
  description TEXT,
  reverses_journal_id UUID REFERENCES ledger_journal_entries(id),
  initiated_by UUID,
  transaction_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  posted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_journal_source UNIQUE(ledger_book_id, source_type, source_reference),
  CONSTRAINT uq_journal_idempotency UNIQUE(ledger_book_id, idempotency_key),
  CONSTRAINT chk_journal_posted_time CHECK (status = 'DRAFT' OR posted_at IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS idx_journal_owner_date ON ledger_journal_entries(owner_user_id, transaction_at DESC);
CREATE INDEX IF NOT EXISTS idx_journal_source ON ledger_journal_entries(source_type, source_reference);

CREATE TABLE IF NOT EXISTS ledger_postings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  journal_entry_id UUID NOT NULL REFERENCES ledger_journal_entries(id),
  account_id UUID NOT NULL REFERENCES ledger_accounts(id),
  line_number INTEGER NOT NULL,
  side posting_side NOT NULL,
  amount_paise BIGINT NOT NULL CHECK (amount_paise > 0),
  currency_code CHAR(3) NOT NULL DEFAULT 'INR',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_journal_line UNIQUE(journal_entry_id, line_number)
);
CREATE INDEX IF NOT EXISTS idx_postings_account ON ledger_postings(account_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_postings_journal ON ledger_postings(journal_entry_id);

CREATE TABLE IF NOT EXISTS idempotency_keys (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_reference TEXT NOT NULL,
  operation_name TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  response_status INTEGER,
  response_body JSONB,
  processing_state TEXT NOT NULL CHECK (processing_state IN ('PROCESSING','COMPLETED','FAILED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ NOT NULL,
  CONSTRAINT uq_idempotency_actor_operation UNIQUE(actor_reference, operation_name, idempotency_key)
);
CREATE INDEX IF NOT EXISTS idx_idempotency_expiry ON idempotency_keys(expires_at);

CREATE TABLE IF NOT EXISTS savings_calendar_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  goal_id UUID NOT NULL REFERENCES savings_goals(id),
  category_id UUID NOT NULL REFERENCES goal_categories(id),
  entry_date DATE NOT NULL,
  amount_paise BIGINT NOT NULL CHECK (amount_paise >= 0),
  entry_type savings_entry_type NOT NULL,
  entry_status savings_entry_status NOT NULL,
  partner_transaction_reference TEXT,
  provider_name TEXT,
  verification_timestamp TIMESTAMPTZ,
  journal_entry_id UUID REFERENCES ledger_journal_entries(id),
  correction_of UUID REFERENCES savings_calendar_entries(id),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_partner_verification CHECK (
    entry_type <> 'PARTNER_VERIFIED'
    OR (partner_transaction_reference IS NOT NULL AND verification_timestamp IS NOT NULL)
  )
);
CREATE INDEX IF NOT EXISTS idx_calendar_user_goal_date ON savings_calendar_entries(user_id, goal_id, entry_date);
CREATE INDEX IF NOT EXISTS idx_calendar_goal_status ON savings_calendar_entries(goal_id, entry_status);
CREATE UNIQUE INDEX IF NOT EXISTS uq_calendar_provider_transaction ON savings_calendar_entries(provider_name, partner_transaction_reference)
  WHERE partner_transaction_reference IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_calendar_self_reported ON savings_calendar_entries(goal_id, entry_date DESC)
  WHERE entry_type = 'SELF_REPORTED';
CREATE INDEX IF NOT EXISTS idx_calendar_verified ON savings_calendar_entries(goal_id, entry_date DESC)
  WHERE entry_type = 'PARTNER_VERIFIED' AND entry_status = 'VERIFIED';

CREATE TABLE IF NOT EXISTS calculation_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  goal_id UUID NOT NULL REFERENCES savings_goals(id),
  business_date DATE NOT NULL,
  calculation_version INTEGER NOT NULL,
  target_paise BIGINT NOT NULL CHECK (target_paise >= 0),
  self_reported_paise BIGINT NOT NULL CHECK (self_reported_paise >= 0),
  verified_paise BIGINT NOT NULL CHECK (verified_paise >= 0),
  remaining_paise BIGINT NOT NULL CHECK (remaining_paise >= 0),
  remaining_days INTEGER NOT NULL CHECK (remaining_days >= 0),
  required_daily_paise BIGINT NOT NULL CHECK (required_daily_paise >= 0),
  affordable_daily_paise BIGINT NOT NULL CHECK (affordable_daily_paise >= 0),
  feasibility TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_calc_snapshot_goal_date UNIQUE(goal_id, business_date, calculation_version)
);
CREATE INDEX IF NOT EXISTS idx_calc_snapshot_goal ON calculation_snapshots(goal_id, business_date DESC);

-- 3.8 Emergency Fund and Protected Commitments
CREATE TABLE IF NOT EXISTS emergency_pockets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  pocket_name TEXT NOT NULL,
  target_amount_paise BIGINT CHECK (target_amount_paise >= 0),
  currency_code CHAR(3) NOT NULL DEFAULT 'INR',
  contribution_frequency income_frequency,
  withdrawal_preferences JSONB,
  archived_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_emergency_pockets_user ON emergency_pockets(user_id) WHERE archived_at IS NULL;

CREATE TABLE IF NOT EXISTS protected_commitments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  goal_id UUID NOT NULL REFERENCES savings_goals(id),
  category_id UUID REFERENCES goal_categories(id),
  commitment_name TEXT NOT NULL,
  commitment_status commitment_status NOT NULL DEFAULT 'ACTIVE',
  protected_from DATE NOT NULL,
  maturity_date DATE,
  cooling_off_seconds INTEGER NOT NULL DEFAULT 86400 CHECK (cooling_off_seconds >= 0),
  release_sla_business_days SMALLINT NOT NULL DEFAULT 3 CHECK (release_sla_business_days = 3),
  terms_version TEXT NOT NULL,
  terms_accepted_at TIMESTAMPTZ NOT NULL,
  bill_release_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  permitted_release_rules JSONB,
  archived_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_commitment_maturity CHECK (maturity_date IS NULL OR maturity_date >= protected_from)
);
CREATE INDEX IF NOT EXISTS idx_commitments_user_status ON protected_commitments(user_id, commitment_status);
CREATE INDEX IF NOT EXISTS idx_commitments_maturity ON protected_commitments(maturity_date) WHERE commitment_status = 'ACTIVE';

CREATE TABLE IF NOT EXISTS deposit_intents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  goal_id UUID REFERENCES savings_goals(id),
  emergency_pocket_id UUID REFERENCES emergency_pockets(id),
  protected_commitment_id UUID REFERENCES protected_commitments(id),
  amount_paise BIGINT NOT NULL CHECK (amount_paise > 0),
  currency_code CHAR(3) NOT NULL DEFAULT 'INR',
  provider_name TEXT NOT NULL,
  provider_intent_reference TEXT,
  environment environment_mode NOT NULL,
  status deposit_status NOT NULL DEFAULT 'INITIATED',
  idempotency_key TEXT NOT NULL,
  initiated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  confirmed_at TIMESTAMPTZ,
  failed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_deposit_idempotency UNIQUE(user_id, idempotency_key),
  CONSTRAINT uq_provider_intent UNIQUE(provider_name, provider_intent_reference),
  CONSTRAINT chk_deposit_single_destination CHECK (num_nonnulls(goal_id, emergency_pocket_id, protected_commitment_id) = 1)
);
CREATE INDEX IF NOT EXISTS idx_deposits_user_status ON deposit_intents(user_id, status, initiated_at DESC);
CREATE INDEX IF NOT EXISTS idx_deposits_pending ON deposit_intents(status, initiated_at) WHERE status IN ('INITIATED','PENDING','PROCESSING');

CREATE TABLE IF NOT EXISTS provider_webhook_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_name TEXT NOT NULL,
  provider_event_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  provider_transaction_reference TEXT,
  signature_verified BOOLEAN NOT NULL DEFAULT FALSE,
  payload_hash TEXT NOT NULL,
  sanitized_payload JSONB,
  provider_event_at TIMESTAMPTZ,
  received_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  processed_at TIMESTAMPTZ,
  processing_state TEXT NOT NULL CHECK (processing_state IN ('RECEIVED','PROCESSING','PROCESSED','RETRY','DEAD_LETTER','REJECTED')),
  attempt_count INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  CONSTRAINT uq_provider_event UNIQUE(provider_name, provider_event_id)
);
CREATE INDEX IF NOT EXISTS idx_webhook_unprocessed ON provider_webhook_events(received_at) WHERE processing_state IN ('RECEIVED','RETRY');
CREATE INDEX IF NOT EXISTS idx_webhook_transaction ON provider_webhook_events(provider_name, provider_transaction_reference);

CREATE TABLE IF NOT EXISTS withdrawal_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  protected_commitment_id UUID REFERENCES protected_commitments(id),
  emergency_pocket_id UUID REFERENCES emergency_pockets(id),
  request_reference TEXT NOT NULL UNIQUE,
  requested_amount_paise BIGINT NOT NULL CHECK (requested_amount_paise > 0),
  currency_code CHAR(3) NOT NULL DEFAULT 'INR',
  reason TEXT NOT NULL,
  is_medical_emergency BOOLEAN NOT NULL DEFAULT FALSE,
  status withdrawal_status NOT NULL DEFAULT 'SUBMITTED',
  impact_preview JSONB,
  impact_calculation_version INTEGER,
  cooling_off_started_at TIMESTAMPTZ,
  cooling_off_completed_at TIMESTAMPTZ,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  review_deadline_at TIMESTAMPTZ NOT NULL,
  sla_deadline_at TIMESTAMPTZ NOT NULL,
  customer_otp_verified_at TIMESTAMPTZ,
  beneficiary_provider_token TEXT,
  beneficiary_ownership_verified_at TIMESTAMPTZ,
  provider_release_reference TEXT,
  declined_persuasion_call BOOLEAN NOT NULL DEFAULT FALSE,
  completed_at TIMESTAMPTZ,
  rejection_reason TEXT,
  cancelled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_withdrawal_destination CHECK (num_nonnulls(protected_commitment_id, emergency_pocket_id) = 1),
  CONSTRAINT chk_withdrawal_deadlines CHECK (review_deadline_at >= submitted_at AND sla_deadline_at >= review_deadline_at)
);
CREATE INDEX IF NOT EXISTS idx_withdrawal_user_status ON withdrawal_requests(user_id, status, submitted_at DESC);
CREATE INDEX IF NOT EXISTS idx_withdrawal_sla ON withdrawal_requests(sla_deadline_at)
  WHERE status IN ('SUBMITTED','COOLING_OFF','UNDER_REVIEW','DUAL_APPROVAL_PENDING','APPROVED','PROCESSING');
CREATE INDEX IF NOT EXISTS idx_withdrawal_pending_review ON withdrawal_requests(submitted_at)
  WHERE status IN ('SUBMITTED','UNDER_REVIEW','DUAL_APPROVAL_PENDING');

CREATE TABLE IF NOT EXISTS otp_challenges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  purpose TEXT NOT NULL,
  challenge_hash TEXT NOT NULL,
  destination_masked TEXT NOT NULL,
  provider_name TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  max_attempts INTEGER NOT NULL CHECK (max_attempts > 0),
  issued_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  CONSTRAINT chk_otp_expiry CHECK (expires_at > issued_at)
);
CREATE INDEX IF NOT EXISTS idx_otp_user_purpose ON otp_challenges(user_id, purpose, issued_at DESC);

CREATE TABLE IF NOT EXISTS bill_release_instructions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  protected_commitment_id UUID NOT NULL REFERENCES protected_commitments(id),
  category_id UUID REFERENCES goal_categories(id),
  bill_description TEXT NOT NULL,
  payee_reference_token TEXT NOT NULL,
  due_date DATE NOT NULL,
  maximum_amount_paise BIGINT NOT NULL CHECK (maximum_amount_paise > 0),
  user_mandate_reference TEXT,
  status TEXT NOT NULL CHECK (status IN ('SCHEDULED','ELIGIBLE','PROCESSING','PAID','FAILED','CANCELLED')),
  provider_release_reference TEXT,
  executed_at TIMESTAMPTZ,
  archived_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_bill_release_due ON bill_release_instructions(due_date) WHERE status IN ('SCHEDULED','ELIGIBLE');

-- 3.9 Money to Receive — Receivables Schema
CREATE SEQUENCE IF NOT EXISTS receivable_code_seq START WITH 1 INCREMENT BY 1;

CREATE TABLE IF NOT EXISTS receivable_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  receivable_number BIGINT NOT NULL UNIQUE DEFAULT nextval('receivable_code_seq'),
  receivable_code TEXT GENERATED ALWAYS AS ('REC-' || lpad(receivable_number::TEXT, 10, '0')) STORED UNIQUE,
  user_id UUID NOT NULL REFERENCES users(id),
  payer_name TEXT NOT NULL,
  payer_phone_e164 TEXT,
  payer_email CITEXT,
  payment_purpose TEXT NOT NULL,
  is_minor_or_student BOOLEAN NOT NULL DEFAULT FALSE,
  guardian_name TEXT,
  guardian_phone_e164 TEXT,
  notes TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  archived_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_receivables_user ON receivable_accounts(user_id, receivable_number);
CREATE INDEX IF NOT EXISTS idx_receivables_name ON receivable_accounts(user_id, payer_name);
CREATE INDEX IF NOT EXISTS idx_receivables_phone ON receivable_accounts(user_id, payer_phone_e164) WHERE payer_phone_e164 IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_receivables_email ON receivable_accounts(user_id, payer_email) WHERE payer_email IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_receivables_active ON receivable_accounts(user_id, created_at DESC) WHERE archived_at IS NULL;

CREATE TABLE IF NOT EXISTS receivable_schedules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  receivable_account_id UUID NOT NULL REFERENCES receivable_accounts(id),
  expected_amount_paise BIGINT NOT NULL CHECK (expected_amount_paise > 0),
  currency_code CHAR(3) NOT NULL DEFAULT 'INR',
  frequency receivable_frequency NOT NULL,
  custom_interval_description TEXT,
  start_date DATE NOT NULL,
  next_due_date DATE,
  end_date DATE,
  paused_at TIMESTAMPTZ,
  terminated_at TIMESTAMPTZ,
  archived_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_custom_schedule CHECK (frequency <> 'CUSTOM' OR custom_interval_description IS NOT NULL),
  CONSTRAINT chk_schedule_dates CHECK (end_date IS NULL OR end_date >= start_date)
);
CREATE INDEX IF NOT EXISTS idx_receivable_schedules_active ON receivable_schedules(next_due_date)
  WHERE terminated_at IS NULL AND archived_at IS NULL AND paused_at IS NULL;

CREATE TABLE IF NOT EXISTS receivable_installments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  receivable_account_id UUID NOT NULL REFERENCES receivable_accounts(id),
  schedule_id UUID REFERENCES receivable_schedules(id),
  period_start DATE NOT NULL,
  period_end DATE NOT NULL,
  due_date DATE NOT NULL,
  opening_outstanding_paise BIGINT NOT NULL DEFAULT 0 CHECK (opening_outstanding_paise >= 0),
  scheduled_amount_paise BIGINT NOT NULL CHECK (scheduled_amount_paise >= 0),
  amount_paid_cache_paise BIGINT NOT NULL DEFAULT 0 CHECK (amount_paid_cache_paise >= 0),
  approved_adjustment_cache_paise BIGINT NOT NULL DEFAULT 0 CHECK (approved_adjustment_cache_paise >= 0),
  total_due_paise BIGINT GENERATED ALWAYS AS (opening_outstanding_paise + scheduled_amount_paise) STORED,
  outstanding_amount_paise BIGINT GENERATED ALWAYS AS (
    opening_outstanding_paise + scheduled_amount_paise - amount_paid_cache_paise - approved_adjustment_cache_paise
  ) STORED,
  status receivable_status NOT NULL DEFAULT 'SCHEDULED',
  archived_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_schedule_period UNIQUE(schedule_id, period_start, period_end),
  CONSTRAINT chk_installment_period CHECK (period_end >= period_start),
  CONSTRAINT chk_installment_not_overpaid CHECK (
    amount_paid_cache_paise + approved_adjustment_cache_paise <= opening_outstanding_paise + scheduled_amount_paise
  )
);
CREATE INDEX IF NOT EXISTS idx_installments_account_due ON receivable_installments(receivable_account_id, due_date);
CREATE INDEX IF NOT EXISTS idx_installments_due_status ON receivable_installments(due_date, status);
CREATE INDEX IF NOT EXISTS idx_installments_overdue ON receivable_installments(due_date) WHERE status IN ('DUE','OVERDUE','PARTIALLY_PAID');

CREATE TABLE IF NOT EXISTS receivable_payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  installment_id UUID NOT NULL REFERENCES receivable_installments(id),
  amount_paise BIGINT NOT NULL CHECK (amount_paise > 0),
  payment_date DATE NOT NULL,
  source receivable_payment_source NOT NULL DEFAULT 'USER_CONFIRMED',
  external_transaction_reference TEXT,
  provider_name TEXT,
  confirmed_by UUID NOT NULL,
  verified_at TIMESTAMPTZ,
  journal_entry_id UUID REFERENCES ledger_journal_entries(id),
  reversal_of UUID REFERENCES receivable_payments(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_receivable_verified_source CHECK (
    source <> 'PARTNER_VERIFIED'
    OR (external_transaction_reference IS NOT NULL AND provider_name IS NOT NULL AND verified_at IS NOT NULL)
  )
);
CREATE INDEX IF NOT EXISTS idx_receivable_payments_installment ON receivable_payments(installment_id, payment_date);
CREATE UNIQUE INDEX IF NOT EXISTS uq_receivable_external_payment ON receivable_payments(provider_name, external_transaction_reference)
  WHERE external_transaction_reference IS NOT NULL;

CREATE TABLE IF NOT EXISTS receivable_adjustments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  installment_id UUID NOT NULL REFERENCES receivable_installments(id),
  adjustment_amount_paise BIGINT NOT NULL CHECK (adjustment_amount_paise > 0),
  adjustment_reason TEXT NOT NULL,
  approved_by UUID NOT NULL,
  approved_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_receivable_adjustments_installment ON receivable_adjustments(installment_id);

CREATE TABLE IF NOT EXISTS reminder_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  receivable_account_id UUID NOT NULL REFERENCES receivable_accounts(id),
  installment_id UUID REFERENCES receivable_installments(id),
  reminder_channel TEXT NOT NULL,
  recipient_name TEXT,
  recipient_reference_masked TEXT,
  recipient_type TEXT NOT NULL CHECK (recipient_type IN ('ADULT_PAYER','PARENT_OR_GUARDIAN','AUTHORIZED_CONTACT')),
  message_preview TEXT NOT NULL,
  preview_approved_at TIMESTAMPTZ,
  dispatch_consent_id UUID,
  delivery_status TEXT NOT NULL CHECK (delivery_status IN ('DRAFT','APPROVED','QUEUED','SENT','DELIVERED','FAILED','CANCELLED')),
  provider_message_reference TEXT,
  sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_reminder_logs_account ON reminder_logs(receivable_account_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reminder_logs_delivery ON reminder_logs(delivery_status, created_at);

-- 3.10 Admin Governance & Seven-Seat Enforcement
CREATE TABLE IF NOT EXISTS admin_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_code TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  email CITEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  status admin_status NOT NULL DEFAULT 'INVITED',
  seat_number SMALLINT,
  mfa_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  mfa_secret TEXT,
  activated_at TIMESTAMPTZ,
  suspended_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_admin_seat_number CHECK (seat_number IS NULL OR seat_number BETWEEN 1 AND 7),
  CONSTRAINT chk_active_admin_seat CHECK (
    (status = 'ACTIVE' AND seat_number IS NOT NULL)
    OR (status <> 'ACTIVE' AND seat_number IS NULL)
  )
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_active_admin_seat ON admin_accounts(seat_number) WHERE status = 'ACTIVE';
CREATE INDEX IF NOT EXISTS idx_admin_status ON admin_accounts(status);

CREATE TABLE IF NOT EXISTS admin_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_account_id UUID NOT NULL REFERENCES admin_accounts(id),
  session_token_hash TEXT NOT NULL UNIQUE,
  mfa_verified_at TIMESTAMPTZ,
  step_up_verified_at TIMESTAMPTZ,
  ip_address INET,
  user_agent TEXT,
  issued_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_admin_sessions_active ON admin_sessions(admin_account_id, expires_at) WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS admin_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  role_code TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  description TEXT,
  permissions JSONB NOT NULL DEFAULT '[]'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS admin_role_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_account_id UUID NOT NULL REFERENCES admin_accounts(id),
  admin_role_id UUID NOT NULL REFERENCES admin_roles(id),
  assigned_by UUID REFERENCES admin_accounts(id),
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  revoked_at TIMESTAMPTZ,
  CONSTRAINT uq_admin_role_active UNIQUE(admin_account_id, admin_role_id)
);

CREATE TABLE IF NOT EXISTS withdrawal_approvals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  withdrawal_request_id UUID NOT NULL REFERENCES withdrawal_requests(id),
  admin_account_id UUID NOT NULL REFERENCES admin_accounts(id),
  approval_stage SMALLINT NOT NULL DEFAULT 1 CHECK (approval_stage IN (1, 2)),
  decision TEXT NOT NULL CHECK (decision IN ('APPROVED','REJECTED','MORE_INFORMATION_REQUIRED')),
  review_notes TEXT,
  decided_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_withdrawal_admin_approval UNIQUE(withdrawal_request_id, admin_account_id),
  CONSTRAINT uq_withdrawal_stage UNIQUE(withdrawal_request_id, approval_stage)
);
CREATE INDEX IF NOT EXISTS idx_withdrawal_approvals_request ON withdrawal_approvals(withdrawal_request_id);

-- 3.11 Tamper-Evident Audit Logs
CREATE TABLE IF NOT EXISTS audit_chain_heads (
  chain_id TEXT PRIMARY KEY,
  last_sequence BIGINT NOT NULL DEFAULT 0,
  last_hash BYTEA,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  chain_id TEXT NOT NULL,
  sequence_number BIGINT NOT NULL,
  actor_type TEXT NOT NULL,
  actor_id UUID,
  action TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id UUID,
  customer_id UUID,
  previous_state JSONB,
  new_state JSONB,
  reason TEXT,
  metadata JSONB,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  prev_hash BYTEA,
  record_hash BYTEA NOT NULL,
  CONSTRAINT uq_audit_chain_sequence UNIQUE(chain_id, sequence_number)
);
CREATE INDEX IF NOT EXISTS idx_audit_customer ON audit_logs(customer_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_actor ON audit_logs(actor_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_resource ON audit_logs(resource_type, resource_id, occurred_at DESC);

-- 3.12 Notifications, Support, AI, Consent, Reconciliation, AA, Exports
CREATE TABLE IF NOT EXISTS notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  notification_type TEXT NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  language_code VARCHAR(5) NOT NULL DEFAULT 'en',
  channel TEXT NOT NULL,
  delivery_status TEXT NOT NULL CHECK (delivery_status IN ('PENDING','QUEUED','SENT','DELIVERED','FAILED','READ','CANCELLED')),
  related_resource_type TEXT,
  related_resource_id UUID,
  scheduled_at TIMESTAMPTZ,
  sent_at TIMESTAMPTZ,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_unread ON notifications(user_id, created_at DESC) WHERE read_at IS NULL;

CREATE TABLE IF NOT EXISTS support_tickets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_reference TEXT NOT NULL UNIQUE,
  user_id UUID NOT NULL REFERENCES users(id),
  category_label TEXT NOT NULL,
  description TEXT NOT NULL,
  assigned_admin_id UUID REFERENCES admin_accounts(id),
  status TEXT NOT NULL CHECK (status IN ('OPEN','ASSIGNED','UNDER_REVIEW','WAITING_FOR_CUSTOMER','RESOLVED','CLOSED')),
  priority TEXT NOT NULL DEFAULT 'NORMAL',
  resolution_summary TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at TIMESTAMPTZ,
  archived_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_support_user ON support_tickets(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_support_assignment ON support_tickets(assigned_admin_id, status);

CREATE TABLE IF NOT EXISTS ai_interaction_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  provider_name TEXT NOT NULL,
  model_identifier TEXT NOT NULL,
  context_reference JSONB,
  context_version TEXT NOT NULL,
  provenance_summary JSONB NOT NULL,
  prompt_hash TEXT NOT NULL,
  response_hash TEXT,
  output_validation_status TEXT CHECK (output_validation_status IN ('ACCEPTED','REJECTED','REVIEW_REQUIRED')),
  rating SMALLINT,
  feedback TEXT,
  latency_ms INTEGER,
  tokens_input INTEGER,
  tokens_output INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_ai_logs_user ON ai_interaction_logs(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS consent_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  consent_purpose TEXT NOT NULL,
  provider_name TEXT,
  provider_consent_reference TEXT,
  notice_version TEXT NOT NULL,
  purpose_description TEXT NOT NULL,
  status consent_status NOT NULL DEFAULT 'PENDING',
  granted_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ,
  capture_method TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_consent_user_purpose ON consent_records(user_id, consent_purpose, status);

CREATE TABLE IF NOT EXISTS privacy_rights_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  request_type TEXT NOT NULL CHECK (request_type IN ('ACCESS','CORRECTION','ERASURE','GRIEVANCE','NOMINATION')),
  details TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'SUBMITTED' CHECK (status IN ('SUBMITTED','IN_REVIEW','COMPLETED','REJECTED')),
  resolution_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_privacy_rights_user ON privacy_rights_requests(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS aa_data_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  consent_id UUID NOT NULL REFERENCES consent_records(id),
  provider_session_reference TEXT NOT NULL UNIQUE,
  environment environment_mode NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('INITIATED','READY','COMPLETED','FAILED','EXPIRED')),
  observed_data JSONB,
  fetched_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS reconciliation_cases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_name TEXT NOT NULL,
  provider_transaction_reference TEXT NOT NULL,
  user_id UUID REFERENCES users(id),
  expected_amount_paise BIGINT CHECK (expected_amount_paise >= 0),
  provider_amount_paise BIGINT CHECK (provider_amount_paise >= 0),
  reconciliation_result TEXT NOT NULL CHECK (
    reconciliation_result IN ('MATCHED','PENDING','MISSING_INTERNAL_RECORD','MISSING_PROVIDER_RECORD','AMOUNT_MISMATCH','DUPLICATE','REVERSED','REFUNDED','MANUAL_REVIEW')
  ),
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','RESOLVED','DISMISSED')),
  resolution_notes TEXT,
  resolved_by UUID REFERENCES admin_accounts(id),
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS report_exports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  format TEXT NOT NULL CHECK (format IN ('CSV','XLSX','PDF')),
  section TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'READY' CHECK (status IN ('QUEUED','READY','FAILED','EXPIRED')),
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  content_base64 TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS user_financial_balance_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  as_of TIMESTAMPTZ NOT NULL DEFAULT now(),
  planned_allocation_paise BIGINT NOT NULL DEFAULT 0 CHECK (planned_allocation_paise >= 0),
  self_reported_savings_paise BIGINT NOT NULL DEFAULT 0 CHECK (self_reported_savings_paise >= 0),
  pending_deposit_paise BIGINT NOT NULL DEFAULT 0 CHECK (pending_deposit_paise >= 0),
  verified_deposited_balance_paise BIGINT NOT NULL DEFAULT 0 CHECK (verified_deposited_balance_paise >= 0),
  available_emergency_balance_paise BIGINT NOT NULL DEFAULT 0 CHECK (available_emergency_balance_paise >= 0),
  locked_commitment_balance_paise BIGINT NOT NULL DEFAULT 0 CHECK (locked_commitment_balance_paise >= 0),
  calculation_version INTEGER NOT NULL,
  source_watermark TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_balance_snapshots_user_date ON user_financial_balance_snapshots(user_id, as_of DESC);

CREATE TABLE IF NOT EXISTS outbox_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  aggregate_type TEXT NOT NULL,
  aggregate_id UUID NOT NULL,
  event_type TEXT NOT NULL,
  event_version INTEGER NOT NULL DEFAULT 1,
  payload JSONB NOT NULL,
  correlation_id UUID,
  idempotency_reference TEXT NOT NULL UNIQUE,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  published_at TIMESTAMPTZ,
  attempt_count INTEGER NOT NULL DEFAULT 0,
  next_attempt_at TIMESTAMPTZ,
  last_error TEXT,
  CONSTRAINT chk_outbox_attempts CHECK (attempt_count >= 0)
);
CREATE INDEX IF NOT EXISTS idx_outbox_unpublished ON outbox_events(occurred_at) WHERE published_at IS NULL;
