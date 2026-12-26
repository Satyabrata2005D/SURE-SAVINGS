-- Migration 009: Admin-Only Encrypted KYC Document Vault
-- Customers can upload supporting government ID documents into kyc_documents.
-- PostgreSQL privileges & RLS strictly block customer SELECT/UPDATE/DELETE;
-- only the Admin KYC Verification Queue (bypass_rls system context) can decrypt and view.

ALTER TABLE identity_verifications
  ADD COLUMN IF NOT EXISTS has_uploaded_document BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS uploaded_doc_mime TEXT,
  ADD COLUMN IF NOT EXISTS uploaded_doc_name TEXT,
  ADD COLUMN IF NOT EXISTS uploaded_doc_size INTEGER,
  ADD COLUMN IF NOT EXISTS document_number_masked TEXT;

CREATE TABLE IF NOT EXISTS kyc_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  identity_verification_id UUID NOT NULL UNIQUE REFERENCES identity_verifications(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  document_type TEXT NOT NULL,
  document_number_masked TEXT NOT NULL,
  original_filename TEXT NOT NULL,
  mime_type TEXT NOT NULL CHECK (mime_type IN ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')),
  byte_size INTEGER NOT NULL CHECK (byte_size > 0 AND byte_size <= 5242880),
  sha256_checksum TEXT NOT NULL,
  encrypted_payload_b64 TEXT NOT NULL,
  encryption_iv_b64 TEXT NOT NULL,
  encryption_auth_tag_b64 TEXT NOT NULL,
  encryption_alg TEXT NOT NULL DEFAULT 'AES-256-GCM',
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_kyc_documents_user ON kyc_documents(user_id);

-- Enforce strict least-privilege at DB role level: app_user can ONLY INSERT its own document row.
REVOKE ALL ON kyc_documents FROM app_user;
GRANT INSERT ON kyc_documents TO app_user;

-- Enforce Row Level Security: SELECT and DELETE strictly restricted to audited Admin/System context.
ALTER TABLE kyc_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE kyc_documents FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS kyc_documents_insert_owner ON kyc_documents;
CREATE POLICY kyc_documents_insert_owner ON kyc_documents
  FOR INSERT TO PUBLIC
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'true'
    OR user_id = NULLIF(current_setting('app.user_id', true), '')::UUID
  );

DROP POLICY IF EXISTS kyc_documents_select_admin_only ON kyc_documents;
CREATE POLICY kyc_documents_select_admin_only ON kyc_documents
  FOR SELECT TO PUBLIC
  USING (current_setting('app.bypass_rls', true) = 'true');

DROP POLICY IF EXISTS kyc_documents_update_admin_only ON kyc_documents;
CREATE POLICY kyc_documents_update_admin_only ON kyc_documents
  FOR UPDATE TO PUBLIC
  USING (current_setting('app.bypass_rls', true) = 'true')
  WITH CHECK (current_setting('app.bypass_rls', true) = 'true');

DROP POLICY IF EXISTS kyc_documents_delete_admin_only ON kyc_documents;
CREATE POLICY kyc_documents_delete_admin_only ON kyc_documents
  FOR DELETE TO PUBLIC
  USING (current_setting('app.bypass_rls', true) = 'true');
