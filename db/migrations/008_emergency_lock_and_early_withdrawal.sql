-- =============================================================================
-- Migration 008: Time-Locked Emergency Deposits & Early Withdrawal Admin Approval
-- =============================================================================

ALTER TABLE emergency_pockets
  ADD COLUMN IF NOT EXISTS lock_period_days INTEGER NOT NULL DEFAULT 0 CHECK (lock_period_days >= 0),
  ADD COLUMN IF NOT EXISTS maturity_date DATE,
  ADD COLUMN IF NOT EXISTS locked_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS withdrawn_amount_paise BIGINT NOT NULL DEFAULT 0 CHECK (withdrawn_amount_paise >= 0);

ALTER TABLE withdrawal_requests
  ADD COLUMN IF NOT EXISTS is_early_emergency_request BOOLEAN NOT NULL DEFAULT FALSE;

CREATE INDEX IF NOT EXISTS idx_emergency_pockets_maturity
  ON emergency_pockets(user_id, maturity_date)
  WHERE archived_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_withdrawal_early_emergency
  ON withdrawal_requests(is_early_emergency_request, status, submitted_at DESC)
  WHERE is_early_emergency_request = TRUE;
