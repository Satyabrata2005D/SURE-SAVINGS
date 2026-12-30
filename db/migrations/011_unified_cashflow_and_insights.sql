-- =============================================================================
-- Migration 011: Unified Transaction History, Daily Suggestions, Bills,
-- Earnings Receipt Dates, Expense Anomalies, Heatmap, Subscriptions, Shield,
-- Goal Prioritization Overrides & Flexible Streak Badges
-- All monetary amounts are strictly BIGINT integer paise (INV-02 / ADR-05).
-- =============================================================================

CREATE TABLE IF NOT EXISTS bills_commitments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  title TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('RENT','ELECTRICITY','EMI','INTERNET','EDUCATION','OTHER')),
  expected_amount_paise BIGINT NOT NULL CHECK (expected_amount_paise >= 0),
  is_variable BOOLEAN NOT NULL DEFAULT FALSE,
  due_date DATE NOT NULL,
  recurrence TEXT NOT NULL DEFAULT 'MONTHLY' CHECK (recurrence IN ('ONE_TIME','WEEKLY','MONTHLY','QUARTERLY','YEARLY')),
  month_end_policy TEXT NOT NULL DEFAULT 'LAST_DAY' CHECK (month_end_policy IN ('LAST_DAY','FIXED_DAY')),
  confirmed BOOLEAN NOT NULL DEFAULT TRUE,
  is_essential BOOLEAN NOT NULL DEFAULT TRUE,
  linked_goal_id UUID REFERENCES savings_goals(id) ON DELETE SET NULL,
  linked_category_id UUID REFERENCES goal_categories(id) ON DELETE SET NULL,
  paid_amount_paise BIGINT NOT NULL DEFAULT 0 CHECK (paid_amount_paise >= 0),
  reminder_days_before INTEGER CHECK (reminder_days_before IS NULL OR reminder_days_before >= 0),
  source TEXT NOT NULL DEFAULT 'USER_ADDED' CHECK (source IN ('USER_ADDED','DETECTED_SUGGESTION')),
  notes TEXT,
  is_demo_fixture BOOLEAN NOT NULL DEFAULT FALSE,
  archived_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_bills_user_due ON bills_commitments(user_id, due_date) WHERE archived_at IS NULL;

CREATE TABLE IF NOT EXISTS transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  local_date DATE NOT NULL,
  transaction_type TEXT NOT NULL CHECK (
    transaction_type IN ('INCOME_RECEIPT','EXPENSE','REFUND','SAVINGS_TRANSFER','BILL_PAYMENT','ADJUSTMENT')
  ),
  amount_paise BIGINT NOT NULL CHECK (amount_paise >= 0),
  currency_code CHAR(3) NOT NULL DEFAULT 'INR',
  category TEXT NOT NULL DEFAULT 'General',
  merchant_raw TEXT,
  merchant_normalized TEXT,
  account_label TEXT NOT NULL DEFAULT 'Primary Bank',
  status TEXT NOT NULL DEFAULT 'POSTED' CHECK (status IN ('POSTED','REVERSED')),
  external_reference TEXT,
  earning_entry_id UUID REFERENCES income_entries(id) ON DELETE SET NULL,
  receivable_payment_id UUID REFERENCES receivable_payments(id) ON DELETE SET NULL,
  bill_id UUID REFERENCES bills_commitments(id) ON DELETE SET NULL,
  goal_id UUID REFERENCES savings_goals(id) ON DELETE SET NULL,
  calendar_entry_id UUID REFERENCES savings_calendar_entries(id) ON DELETE SET NULL,
  refund_of_transaction_id UUID REFERENCES transactions(id) ON DELETE SET NULL,
  reverses_transaction_id UUID REFERENCES transactions(id) ON DELETE SET NULL,
  duplicate_of_transaction_id UUID REFERENCES transactions(id) ON DELETE SET NULL,
  notes TEXT,
  is_demo_fixture BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_tx_user_date ON transactions(user_id, local_date DESC);
CREATE INDEX IF NOT EXISTS idx_tx_user_type_cat ON transactions(user_id, transaction_type, category, local_date DESC);
CREATE UNIQUE INDEX IF NOT EXISTS uq_tx_user_ext_ref
  ON transactions(user_id, external_reference)
  WHERE external_reference IS NOT NULL AND status = 'POSTED';
CREATE UNIQUE INDEX IF NOT EXISTS uq_tx_user_rec_payment
  ON transactions(user_id, receivable_payment_id)
  WHERE receivable_payment_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS bill_payment_matches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  bill_id UUID NOT NULL REFERENCES bills_commitments(id) ON DELETE CASCADE,
  transaction_id UUID NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
  amount_paise BIGINT NOT NULL CHECK (amount_paise > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_bill_tx_match UNIQUE(bill_id, transaction_id)
);
CREATE INDEX IF NOT EXISTS idx_bill_matches_bill ON bill_payment_matches(bill_id);

CREATE TABLE IF NOT EXISTS daily_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  local_date DATE NOT NULL,
  no_work_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
  zero_spend_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
  records_complete BOOLEAN NOT NULL DEFAULT FALSE,
  notes TEXT,
  is_demo_fixture BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_daily_records_user_date UNIQUE(user_id, local_date)
);
CREATE INDEX IF NOT EXISTS idx_daily_records_user_date ON daily_records(user_id, local_date DESC);

CREATE TABLE IF NOT EXISTS daily_savings_suggestions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  suggestion_date DATE NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1,
  planning_period_days INTEGER NOT NULL CHECK (planning_period_days > 0),
  period_end_date DATE NOT NULL,
  days_remaining_incl_today INTEGER NOT NULL CHECK (days_remaining_incl_today > 0),
  available_cash_paise BIGINT NOT NULL,
  protected_essentials_paise BIGINT NOT NULL CHECK (protected_essentials_paise >= 0),
  unpaid_commitments_paise BIGINT NOT NULL CHECK (unpaid_commitments_paise >= 0),
  buffer_paise BIGINT NOT NULL CHECK (buffer_paise >= 0),
  unallocated_remainder_paise BIGINT NOT NULL CHECK (unallocated_remainder_paise >= 0),
  suggested_daily_paise BIGINT NOT NULL CHECK (suggested_daily_paise >= 0),
  inputs_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  assumptions_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_demo_fixture BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_daily_suggestion_rev UNIQUE(user_id, suggestion_date, revision)
);
CREATE INDEX IF NOT EXISTS idx_daily_suggestions_user_date
  ON daily_savings_suggestions(user_id, suggestion_date DESC, revision DESC);

CREATE TABLE IF NOT EXISTS expense_detection_settings (
  user_id UUID PRIMARY KEY REFERENCES users(id),
  min_valid_days INTEGER NOT NULL DEFAULT 14 CHECK (min_valid_days >= 1 AND min_valid_days <= 28),
  multiplier_bps INTEGER NOT NULL DEFAULT 20000 CHECK (multiplier_bps >= 10000),
  min_excess_paise BIGINT NOT NULL DEFAULT 30000 CHECK (min_excess_paise >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS expense_anomaly_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  review_date DATE NOT NULL,
  category TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','PLANNED','SNOOZED','DISMISSED')),
  snooze_until DATE,
  observed_paise BIGINT NOT NULL CHECK (observed_paise >= 0),
  baseline_paise BIGINT NOT NULL CHECK (baseline_paise >= 0),
  valid_days_count INTEGER NOT NULL DEFAULT 0,
  multiplier_bps INTEGER,
  transaction_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  notes TEXT,
  is_demo_fixture BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_anomaly_user_date_cat UNIQUE(user_id, review_date, category)
);
CREATE INDEX IF NOT EXISTS idx_anomaly_user_status ON expense_anomaly_reviews(user_id, status, review_date DESC);

CREATE TABLE IF NOT EXISTS emergency_shield_config (
  user_id UUID PRIMARY KEY REFERENCES users(id),
  coverage_months_tenths INTEGER NOT NULL DEFAULT 20 CHECK (coverage_months_tenths > 0 AND coverage_months_tenths <= 120),
  alert_threshold_days INTEGER NOT NULL DEFAULT 15 CHECK (alert_threshold_days >= 0),
  alert_active BOOLEAN NOT NULL DEFAULT FALSE,
  alert_triggered_at TIMESTAMPTZ,
  essentials_confirmed_at TIMESTAMPTZ,
  source_mode TEXT NOT NULL DEFAULT 'MANUAL_BUDGET' CHECK (source_mode IN ('MANUAL_BUDGET','COMPLETE_MONTHS_AVG')),
  selected_months JSONB NOT NULL DEFAULT '[]'::jsonb,
  monthly_budget_rows JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS goal_prioritization_overrides (
  goal_id UUID PRIMARY KEY REFERENCES savings_goals(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id),
  locked_daily_paise BIGINT CHECK (locked_daily_paise IS NULL OR locked_daily_paise >= 0),
  is_paused BOOLEAN NOT NULL DEFAULT FALSE,
  linked_bill_id UUID REFERENCES bills_commitments(id) ON DELETE SET NULL,
  surplus_share_bps INTEGER CHECK (surplus_share_bps IS NULL OR (surplus_share_bps >= 0 AND surplus_share_bps <= 10000)),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  merchant_normalized TEXT NOT NULL,
  display_name TEXT NOT NULL,
  charge_amount_paise BIGINT NOT NULL CHECK (charge_amount_paise > 0),
  frequency TEXT NOT NULL CHECK (frequency IN ('WEEKLY','MONTHLY','QUARTERLY','YEARLY')),
  next_renewal_date DATE,
  status TEXT NOT NULL DEFAULT 'SUGGESTED' CHECK (status IN ('SUGGESTED','CONFIRMED','KEEP','REVIEW_LATER','REJECTED')),
  selected_for_savings BOOLEAN NOT NULL DEFAULT FALSE,
  usage_flag TEXT NOT NULL DEFAULT 'NORMAL' CHECK (usage_flag IN ('NORMAL','RARELY_USED')),
  price_hike_from_paise BIGINT,
  overlap_group TEXT,
  linked_bill_id UUID REFERENCES bills_commitments(id) ON DELETE SET NULL,
  cancellation_steps TEXT,
  reminder_days_before INTEGER CHECK (reminder_days_before IS NULL OR reminder_days_before >= 0),
  transaction_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_demo_fixture BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_sub_user_merchant_freq UNIQUE(user_id, merchant_normalized, frequency)
);
CREATE INDEX IF NOT EXISTS idx_subs_user_renewal ON subscriptions(user_id, next_renewal_date);

CREATE TABLE IF NOT EXISTS streak_badges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  badge_code TEXT NOT NULL,
  badge_title TEXT NOT NULL,
  badge_description TEXT,
  period_key TEXT NOT NULL,
  awarded_on DATE NOT NULL,
  is_demo_fixture BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_streak_badge_unique UNIQUE(user_id, badge_code, period_key)
);

-- Additive columns on existing tables
ALTER TABLE income_entries
  ADD COLUMN IF NOT EXISTS receipt_status TEXT NOT NULL DEFAULT 'PAID_NOW'
    CHECK (receipt_status IN ('PAID_NOW','PARTIAL','UNPAID')),
  ADD COLUMN IF NOT EXISTS expected_receipt_date DATE,
  ADD COLUMN IF NOT EXISTS linked_invoice_installment_id UUID,
  ADD COLUMN IF NOT EXISTS source_label TEXT,
  ADD COLUMN IF NOT EXISTS is_demo_fixture BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE income_sources
  ADD COLUMN IF NOT EXISTS is_demo_fixture BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE essential_expense_profiles
  ADD COLUMN IF NOT EXISTS is_demo_fixture BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE emergency_pockets
  ADD COLUMN IF NOT EXISTS is_demo_fixture BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE savings_goals
  ADD COLUMN IF NOT EXISTS is_demo_fixture BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE receivable_accounts
  ADD COLUMN IF NOT EXISTS is_demo_fixture BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE receivable_installments
  ADD COLUMN IF NOT EXISTS expected_payment_date DATE,
  ADD COLUMN IF NOT EXISTS client_group_label TEXT;

ALTER TABLE receivable_payments
  ADD COLUMN IF NOT EXISTS linked_transaction_id UUID,
  ADD COLUMN IF NOT EXISTS earning_entry_id UUID,
  ADD COLUMN IF NOT EXISTS external_ref_user TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS uq_rec_payment_user_ref
  ON receivable_payments(installment_id, external_ref_user)
  WHERE external_ref_user IS NOT NULL;

ALTER TABLE savings_calendar_entries
  ADD COLUMN IF NOT EXISTS confirmed_deposit_transaction_id UUID;

ALTER TABLE user_profiles
  ADD COLUMN IF NOT EXISTS unallocated_cash_paise BIGINT,
  ADD COLUMN IF NOT EXISTS planning_period_days INTEGER NOT NULL DEFAULT 7,
  ADD COLUMN IF NOT EXISTS planning_buffer_paise BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_balance_updated_at TIMESTAMPTZ;

-- Grant app_user permissions and enforce RLS on all new user-owned tables
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO app_user;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO app_user;

DO $$
DECLARE
  tbl TEXT;
  new_user_tables TEXT[] := ARRAY[
    'bills_commitments',
    'transactions',
    'bill_payment_matches',
    'daily_records',
    'daily_savings_suggestions',
    'expense_detection_settings',
    'expense_anomaly_reviews',
    'emergency_shield_config',
    'goal_prioritization_overrides',
    'subscriptions',
    'streak_badges'
  ];
BEGIN
  FOREACH tbl IN ARRAY new_user_tables LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', tbl);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation_policy ON %I', tbl);
    EXECUTE format($p$
      CREATE POLICY tenant_isolation_policy ON %I
      TO PUBLIC
      USING (
        current_setting('app.bypass_rls', true) = 'true'
        OR user_id = NULLIF(current_setting('app.user_id', true), '')::UUID
      )
      WITH CHECK (
        current_setting('app.bypass_rls', true) = 'true'
        OR user_id = NULLIF(current_setting('app.user_id', true), '')::UUID
      )
    $p$, tbl);
  END LOOP;
END $$;
