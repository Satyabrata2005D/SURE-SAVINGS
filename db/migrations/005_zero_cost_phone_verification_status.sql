-- =============================================================================
-- Migration 005: Zero-Cost Authentication Policy (Phone UNVERIFIED Tracking)
-- =============================================================================

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS phone_verification_status TEXT NOT NULL DEFAULT 'UNVERIFIED'
  CHECK (phone_verification_status IN ('UNVERIFIED', 'TEST_VERIFIED', 'VERIFIED'));

UPDATE users
SET phone_verification_status = 'VERIFIED'
WHERE phone_verified_at IS NOT NULL
  AND phone_verification_status = 'UNVERIFIED';

CREATE INDEX IF NOT EXISTS idx_users_phone_ver_status
  ON users(phone_verification_status);
