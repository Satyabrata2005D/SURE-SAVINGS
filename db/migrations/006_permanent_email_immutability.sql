-- =============================================================================
-- Migration 006: Enforce Permanent Immutable Registered Email ID on `users`
-- =============================================================================

CREATE OR REPLACE FUNCTION block_registered_email_mutation()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.email IS NOT NULL AND NEW.email IS DISTINCT FROM OLD.email THEN
    RAISE EXCEPTION 'EMAIL_IMMUTABLE: Registered email ID is permanent and cannot be modified.';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_users_immutable_email ON users;
CREATE TRIGGER trg_users_immutable_email
BEFORE UPDATE ON users
FOR EACH ROW
EXECUTE FUNCTION block_registered_email_mutation();
