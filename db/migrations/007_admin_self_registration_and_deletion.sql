-- =============================================================================
-- Migration 007: Production-Safe Admin Roles, Admin Self-Registration,
-- Permanent Admin Email Immutability & Permanent Admin Account Deletion
-- =============================================================================

-- 1. Ensure core system Admin RBAC role definitions always exist even when
--    DISABLE_DEMO_SEED=true / SURE_SAVINGS_ENV=PRODUCTION (Railway deployment).
INSERT INTO admin_roles (role_code, display_name, description, permissions)
VALUES
  (
    'SUPER_ADMIN',
    'Super Administrator',
    'Governance, admin seats, roles & full audit visibility',
    '["GOVERNANCE","AUDIT_READ","CUSTOMER_SEARCH_MASKED","CUSTOMER_READ","WITHDRAWAL_APPROVE","KYC_REVIEW","RECONCILIATION_WRITE","SUPPORT_MANAGE"]'::jsonb
  ),
  (
    'FINANCIAL_APPROVER',
    'Financial Approver',
    'Independent first/second withdrawal approval (dual-control)',
    '["WITHDRAWAL_APPROVE","CUSTOMER_READ","AUDIT_READ"]'::jsonb
  ),
  (
    'KYC_REVIEWER',
    'KYC Reviewer',
    'Tokenized identity verification case review',
    '["KYC_REVIEW","CUSTOMER_READ"]'::jsonb
  ),
  (
    'OPERATIONS_REVIEWER',
    'Operations & Reconciliation Reviewer',
    'Reconciliation exception resolution & ledger invariants',
    '["RECONCILIATION_WRITE","CUSTOMER_READ","WITHDRAWAL_REVIEW"]'::jsonb
  ),
  (
    'SUPPORT_AGENT',
    'Customer Support Agent',
    'Customer ticket support & masked customer status',
    '["SUPPORT_MANAGE","CUSTOMER_SEARCH_MASKED","CUSTOMER_READ"]'::jsonb
  )
ON CONFLICT (role_code) DO NOTHING;

-- 2. Extend admin_accounts for full self-registration & identity documentation
ALTER TABLE admin_accounts
  ADD COLUMN IF NOT EXISTS phone_e164 TEXT,
  ADD COLUMN IF NOT EXISTS email_verified_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS email_verification_provider TEXT,
  ADD COLUMN IF NOT EXISTS profile_photo_data_url TEXT,
  ADD COLUMN IF NOT EXISTS gov_id_type TEXT,
  ADD COLUMN IF NOT EXISTS gov_id_number_masked TEXT,
  ADD COLUMN IF NOT EXISTS gov_id_number_hash TEXT,
  ADD COLUMN IF NOT EXISTS gov_id_photo_data_url TEXT,
  ADD COLUMN IF NOT EXISTS portal_login_id_label TEXT,
  ADD COLUMN IF NOT EXISTS supporting_doc_type TEXT,
  ADD COLUMN IF NOT EXISTS supporting_doc_number_masked TEXT,
  ADD COLUMN IF NOT EXISTS supporting_doc_photo_data_url TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_admin_gov_id_type'
  ) THEN
    ALTER TABLE admin_accounts
      ADD CONSTRAINT chk_admin_gov_id_type CHECK (
        gov_id_type IS NULL
        OR gov_id_type IN ('PAN', 'AADHAAR', 'VOTER_ID', 'PASSPORT', 'DRIVING_LICENCE', 'OTHER')
      );
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_admin_accounts_phone_e164
  ON admin_accounts(phone_e164)
  WHERE phone_e164 IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_admin_accounts_gov_id_hash
  ON admin_accounts(gov_id_number_hash)
  WHERE gov_id_number_hash IS NOT NULL;

-- 3. Enforce permanent, immutable admin email addresses once set
CREATE OR REPLACE FUNCTION block_admin_email_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.email IS NOT NULL AND NEW.email IS DISTINCT FROM OLD.email THEN
    RAISE EXCEPTION 'ADMIN_EMAIL_IMMUTABLE: A registered admin email address is permanent and cannot be modified.';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_block_admin_email_mutation ON admin_accounts;
CREATE TRIGGER trg_block_admin_email_mutation
BEFORE UPDATE OF email ON admin_accounts
FOR EACH ROW
EXECUTE FUNCTION block_admin_email_mutation();

-- 4. Allow Email OTP challenges for Admin registration and Admin login MFA
DO $$
DECLARE
  v_constraint_name TEXT;
BEGIN
  FOR v_constraint_name IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'email_otp_challenges'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%purpose%'
  LOOP
    EXECUTE format('ALTER TABLE email_otp_challenges DROP CONSTRAINT %I', v_constraint_name);
  END LOOP;
END $$;

ALTER TABLE email_otp_challenges
  ADD CONSTRAINT chk_email_otp_purpose CHECK (
    purpose IN ('REGISTER_EMAIL', 'EMAIL_VERIFY', 'EMAIL_CHANGE', 'REGISTER_ADMIN_EMAIL', 'ADMIN_LOGIN_MFA')
  );

-- 5. Enable clean permanent admin account deletion while preserving dual-approval snapshots
ALTER TABLE withdrawal_approvals
  ADD COLUMN IF NOT EXISTS admin_code_snapshot TEXT;

ALTER TABLE withdrawal_approvals
  ALTER COLUMN admin_account_id DROP NOT NULL;

DO $$
DECLARE
  v_fk_name TEXT;
BEGIN
  FOR v_fk_name IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'withdrawal_approvals'::regclass
      AND contype = 'f'
      AND confrelid = 'admin_accounts'::regclass
  LOOP
    EXECUTE format('ALTER TABLE withdrawal_approvals DROP CONSTRAINT %I', v_fk_name);
  END LOOP;
END $$;

ALTER TABLE withdrawal_approvals
  ADD CONSTRAINT fk_withdrawal_approvals_admin
  FOREIGN KEY (admin_account_id)
  REFERENCES admin_accounts(id)
  ON DELETE SET NULL;
