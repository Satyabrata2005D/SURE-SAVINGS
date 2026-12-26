-- Migration 010: Dual PAN Card + Identity Card Slots for KYC Document Vault
-- Allows each KYC submission to store BOTH an encrypted PAN Card AND an encrypted Identity Card.

ALTER TABLE kyc_documents
  ADD COLUMN IF NOT EXISTS doc_slot TEXT NOT NULL DEFAULT 'IDENTITY_CARD';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_kyc_documents_slot'
  ) THEN
    ALTER TABLE kyc_documents
      ADD CONSTRAINT chk_kyc_documents_slot
      CHECK (doc_slot IN ('PAN_CARD', 'IDENTITY_CARD'));
  END IF;
END $$;

-- Drop single-column UNIQUE(identity_verification_id) if present so both PAN_CARD & IDENTITY_CARD fit
DO $$
DECLARE
  cname TEXT;
BEGIN
  SELECT c.conname INTO cname
  FROM pg_constraint c
  JOIN pg_class t ON t.oid = c.conrelid
  WHERE t.relname = 'kyc_documents'
    AND c.contype = 'u'
    AND array_length(c.conkey, 1) = 1
    AND (
      SELECT a.attname FROM pg_attribute a
      WHERE a.attrelid = t.oid AND a.attnum = c.conkey[1]
    ) = 'identity_verification_id'
  LIMIT 1;

  IF cname IS NOT NULL THEN
    EXECUTE format('ALTER TABLE kyc_documents DROP CONSTRAINT %I', cname);
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_kyc_documents_case_slot
  ON kyc_documents(identity_verification_id, doc_slot);

-- Backfill existing PAN uploads to PAN_CARD slot
UPDATE kyc_documents
SET doc_slot = 'PAN_CARD'
WHERE document_type = 'PAN' AND doc_slot = 'IDENTITY_CARD';

-- Add dual-slot metadata columns on identity_verifications
ALTER TABLE identity_verifications
  ADD COLUMN IF NOT EXISTS has_pan_document BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS pan_number_masked TEXT,
  ADD COLUMN IF NOT EXISTS pan_doc_mime TEXT,
  ADD COLUMN IF NOT EXISTS pan_doc_name TEXT,
  ADD COLUMN IF NOT EXISTS pan_doc_size INTEGER,
  ADD COLUMN IF NOT EXISTS has_identity_document BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS identity_doc_type TEXT,
  ADD COLUMN IF NOT EXISTS identity_doc_mime TEXT,
  ADD COLUMN IF NOT EXISTS identity_doc_name TEXT,
  ADD COLUMN IF NOT EXISTS identity_doc_size INTEGER;
