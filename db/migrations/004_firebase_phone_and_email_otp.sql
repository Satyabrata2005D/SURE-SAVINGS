-- =============================================================================
-- Migration 004: Firebase Phone Auth & Backend Six-Digit Email OTP Verification
-- =============================================================================

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS firebase_uid TEXT,
  ADD COLUMN IF NOT EXISTS phone_verification_provider TEXT,
  ADD COLUMN IF NOT EXISTS email_verification_provider TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS uq_users_firebase_uid
  ON users(firebase_uid)
  WHERE firebase_uid IS NOT NULL;

-- Pre-registration & authenticated backend 6-digit email OTP challenges.
-- Raw OTP codes are NEVER stored; only keyed HMAC-SHA256 digests are persisted.
CREATE TABLE IF NOT EXISTS email_otp_challenges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id),
  target_email CITEXT NOT NULL,
  purpose TEXT NOT NULL CHECK (purpose IN ('REGISTER_EMAIL', 'EMAIL_VERIFY', 'EMAIL_CHANGE')),
  otp_hmac_digest TEXT NOT NULL,
  attempts_count INTEGER NOT NULL DEFAULT 0 CHECK (attempts_count >= 0),
  max_attempts INTEGER NOT NULL DEFAULT 5 CHECK (max_attempts > 0),
  delivery_provider TEXT NOT NULL DEFAULT 'smtp',
  delivery_status TEXT NOT NULL DEFAULT 'SENT',
  ip_hash TEXT,
  session_hint_hash TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  CONSTRAINT chk_email_otp_expiry CHECK (expires_at > created_at)
);

CREATE INDEX IF NOT EXISTS idx_email_otp_lookup
  ON email_otp_challenges(target_email, purpose, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_email_otp_active
  ON email_otp_challenges(target_email, purpose)
  WHERE consumed_at IS NULL AND revoked_at IS NULL;

-- Server-side single-use verification proofs emitted after email OTP or Firebase ID token verification.
-- Registration validates and atomically consumes BOTH email and phone proofs inside PostgreSQL.
CREATE TABLE IF NOT EXISTS verification_proofs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id),
  channel TEXT NOT NULL CHECK (channel IN ('EMAIL', 'PHONE')),
  target_normalized TEXT NOT NULL,
  firebase_uid TEXT,
  provider_name TEXT NOT NULL,
  proof_token_hash TEXT NOT NULL UNIQUE,
  verified_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  CONSTRAINT chk_verification_proof_expiry CHECK (expires_at > verified_at)
);

CREATE INDEX IF NOT EXISTS idx_verification_proofs_target
  ON verification_proofs(channel, target_normalized, verified_at DESC);

-- Server-side persistent rate-limit tracking by email, IP hash, and session hint hash.
CREATE TABLE IF NOT EXISTS otp_rate_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  action TEXT NOT NULL CHECK (action IN ('EMAIL_SEND', 'EMAIL_VERIFY', 'PHONE_VERIFY')),
  target_hash TEXT,
  ip_hash TEXT,
  session_hint_hash TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_otp_rate_action_created
  ON otp_rate_events(action, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_otp_rate_target
  ON otp_rate_events(action, target_hash, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_otp_rate_ip
  ON otp_rate_events(action, ip_hash, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_otp_rate_session
  ON otp_rate_events(action, session_hint_hash, created_at DESC);
