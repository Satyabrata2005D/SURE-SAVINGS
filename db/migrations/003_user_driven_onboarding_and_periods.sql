-- Migration 003: User-Driven Progressive Onboarding, Period-Based Expenses, and Personal Pockets
-- Preserves all INV-01..INV-15 ledger & RLS guarantees. Safe/idempotent across fresh & existing DBs.

ALTER TABLE user_profiles
  ADD COLUMN IF NOT EXISTS has_current_income BOOLEAN,
  ADD COLUMN IF NOT EXISTS onboarding_step INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS onboarding_completed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS onboarding_draft JSONB NOT NULL DEFAULT '{}'::jsonb;

DO $$ BEGIN
  ALTER TABLE user_profiles
    ADD CONSTRAINT chk_onboarding_step CHECK (onboarding_step >= 1 AND onboarding_step <= 11);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Backfill pre-existing active customers who already saved goals or income sources
UPDATE user_profiles up
SET onboarding_completed_at = COALESCE(up.onboarding_completed_at, now()),
    onboarding_step = 11
WHERE up.onboarding_completed_at IS NULL
  AND (
    EXISTS (SELECT 1 FROM savings_goals sg WHERE sg.user_id = up.user_id AND sg.archived_at IS NULL)
    OR EXISTS (SELECT 1 FROM income_sources inc WHERE inc.user_id = up.user_id AND inc.archived_at IS NULL)
    OR EXISTS (SELECT 1 FROM receivable_accounts ra WHERE ra.user_id = up.user_id AND ra.archived_at IS NULL)
  );

ALTER TABLE essential_expense_profiles
  ADD COLUMN IF NOT EXISTS expense_frequency income_frequency NOT NULL DEFAULT 'MONTHLY',
  ADD COLUMN IF NOT EXISTS payment_date DATE,
  ADD COLUMN IF NOT EXISTS description TEXT;

ALTER TABLE emergency_pockets
  ADD COLUMN IF NOT EXISTS description TEXT;
