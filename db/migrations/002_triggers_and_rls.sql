-- SURE SAVINGS — Database-Level Integrity Triggers & Row-Level Security (Section 3.7, 3.10.3, 3.11, 3.13)

-- 1. Seven-Active-Admin Seat Limit Trigger (INV-09 / Section 3.10.3)
CREATE OR REPLACE FUNCTION enforce_admin_seat_limit()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  active_count INTEGER;
  seat_value INTEGER;
BEGIN
  IF NEW.status = 'ACTIVE' THEN
    PERFORM pg_advisory_xact_lock(740027);
    SELECT COUNT(*) INTO active_count
    FROM admin_accounts
    WHERE status = 'ACTIVE' AND id <> NEW.id;
    IF active_count >= 7 THEN
      RAISE EXCEPTION 'Maximum of seven active admin seats reached';
    END IF;
    IF NEW.seat_number IS NULL THEN
      SELECT candidate INTO seat_value
      FROM generate_series(1, 7) AS candidate
      WHERE NOT EXISTS (
        SELECT 1 FROM admin_accounts a
        WHERE a.status = 'ACTIVE'
          AND a.seat_number = candidate
          AND a.id <> NEW.id
      )
      ORDER BY candidate
      LIMIT 1;
      IF seat_value IS NULL THEN
        RAISE EXCEPTION 'No active admin seat available';
      END IF;
      NEW.seat_number := seat_value;
    END IF;
  ELSE
    NEW.seat_number := NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_admin_seat_limit ON admin_accounts;
CREATE TRIGGER trg_admin_seat_limit
BEFORE INSERT OR UPDATE OF status, seat_number
ON admin_accounts
FOR EACH ROW
EXECUTE FUNCTION enforce_admin_seat_limit();

-- 2. Recursive Category Cycle & Cross-Goal Ownership Prevention Trigger (Section 3.7.2)
CREATE OR REPLACE FUNCTION prevent_category_cycle()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  cursor_id UUID;
  cursor_goal UUID;
  hop_count INTEGER := 0;
BEGIN
  IF NEW.parent_category_id IS NULL THEN
    RETURN NEW;
  END IF;
  IF NEW.parent_category_id = NEW.id THEN
    RAISE EXCEPTION 'CYCLE_ERROR: Category cannot be its own parent';
  END IF;

  SELECT goal_id INTO cursor_goal FROM goal_categories WHERE id = NEW.parent_category_id;
  IF cursor_goal IS NULL OR cursor_goal <> NEW.goal_id THEN
    RAISE EXCEPTION 'OWNERSHIP_ERROR: Parent category must belong to the same goal';
  END IF;

  cursor_id := NEW.parent_category_id;
  WHILE cursor_id IS NOT NULL LOOP
    hop_count := hop_count + 1;
    IF hop_count > 64 THEN
      RAISE EXCEPTION 'CYCLE_ERROR: Category hierarchy exceeds max depth or contains a cycle';
    END IF;
    IF cursor_id = NEW.id THEN
      RAISE EXCEPTION 'CYCLE_ERROR: Circular category hierarchy detected';
    END IF;
    SELECT parent_category_id INTO cursor_id FROM goal_categories WHERE id = cursor_id;
  END LOOP;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_category_cycle ON goal_categories;
CREATE TRIGGER trg_prevent_category_cycle
BEFORE INSERT OR UPDATE OF parent_category_id, goal_id
ON goal_categories
FOR EACH ROW
EXECUTE FUNCTION prevent_category_cycle();

-- 3. Ledger Double-Entry Posting Function & Immutability Triggers (Section 3.7.5 / INV-04)
CREATE OR REPLACE FUNCTION post_ledger_journal(p_journal_id UUID)
RETURNS VOID
LANGUAGE plpgsql
AS $$
DECLARE
  v_journal RECORD;
  v_debit_total BIGINT;
  v_credit_total BIGINT;
  v_line_count INTEGER;
  v_book_mismatch INTEGER;
  v_currency_mismatch INTEGER;
BEGIN
  SELECT * INTO v_journal
  FROM ledger_journal_entries
  WHERE id = p_journal_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Journal % not found', p_journal_id;
  END IF;
  IF v_journal.status <> 'DRAFT' THEN
    RAISE EXCEPTION 'Journal % is already %', p_journal_id, v_journal.status;
  END IF;

  SELECT
    COUNT(*),
    COALESCE(SUM(amount_paise) FILTER (WHERE side = 'DEBIT'), 0),
    COALESCE(SUM(amount_paise) FILTER (WHERE side = 'CREDIT'), 0)
  INTO v_line_count, v_debit_total, v_credit_total
  FROM ledger_postings
  WHERE journal_entry_id = p_journal_id;

  IF v_line_count < 2 THEN
    RAISE EXCEPTION 'LEDGER_IMBALANCE: Journal requires at least two postings';
  END IF;
  IF v_debit_total <> v_credit_total OR v_debit_total <= 0 THEN
    RAISE EXCEPTION 'LEDGER_IMBALANCE: Debit (%) must equal Credit (%)', v_debit_total, v_credit_total;
  END IF;

  SELECT COUNT(*) INTO v_book_mismatch
  FROM ledger_postings lp
  JOIN ledger_accounts la ON la.id = lp.account_id
  WHERE lp.journal_entry_id = p_journal_id
    AND la.ledger_book_id <> v_journal.ledger_book_id;

  IF v_book_mismatch > 0 THEN
    RAISE EXCEPTION 'LEDGER_IMBALANCE: Posting account belongs to different ledger book';
  END IF;

  SELECT COUNT(*) INTO v_currency_mismatch
  FROM ledger_postings lp
  JOIN ledger_books lb ON lb.id = v_journal.ledger_book_id
  WHERE lp.journal_entry_id = p_journal_id
    AND lp.currency_code <> lb.currency_code;

  IF v_currency_mismatch > 0 THEN
    RAISE EXCEPTION 'LEDGER_IMBALANCE: Posting currency mismatch';
  END IF;

  UPDATE ledger_journal_entries
  SET status = 'POSTED', posted_at = now()
  WHERE id = p_journal_id;
END;
$$;

CREATE OR REPLACE FUNCTION block_posted_journal_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status <> 'DRAFT' THEN
      RAISE EXCEPTION 'Posted financial records cannot be deleted';
    END IF;
    RETURN OLD;
  END IF;
  IF OLD.status <> 'DRAFT' THEN
    IF OLD.status = 'POSTED' AND NEW.status = 'REVERSED'
       AND NEW.ledger_book_id = OLD.ledger_book_id
       AND NEW.source_reference = OLD.source_reference THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'Posted financial journal % is immutable', OLD.id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_block_posted_journal ON ledger_journal_entries;
CREATE TRIGGER trg_block_posted_journal
BEFORE UPDATE OR DELETE ON ledger_journal_entries
FOR EACH ROW
EXECUTE FUNCTION block_posted_journal_mutation();

CREATE OR REPLACE FUNCTION block_posted_posting_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_status journal_status;
BEGIN
  SELECT status INTO v_status
  FROM ledger_journal_entries
  WHERE id = COALESCE(OLD.journal_entry_id, NEW.journal_entry_id);

  IF v_status IS NOT NULL AND v_status <> 'DRAFT' THEN
    RAISE EXCEPTION 'Postings of a posted financial journal are immutable';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_block_posted_posting ON ledger_postings;
CREATE TRIGGER trg_block_posted_posting
BEFORE INSERT OR UPDATE OR DELETE ON ledger_postings
FOR EACH ROW
EXECUTE FUNCTION block_posted_posting_mutation();

-- 4. Append-Only Audit Log Trigger (Section 3.11)
CREATE OR REPLACE FUNCTION block_audit_mutation()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Audit history is append-only';
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_no_update ON audit_logs;
CREATE TRIGGER trg_audit_no_update
BEFORE UPDATE OR DELETE ON audit_logs
FOR EACH ROW EXECUTE FUNCTION block_audit_mutation();

-- 5. Row-Level Security (RLS) Tenant Isolation Defence-in-Depth (Section 3.13)
-- Create non-superuser role so PostgreSQL RLS is enforced even under local dev connections.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_user') THEN
    CREATE ROLE app_user NOLOGIN NOBYPASSRLS;
  END IF;
END $$;

GRANT USAGE ON SCHEMA public TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO app_user;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO app_user;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO app_user;

DO $$
DECLARE
  tbl TEXT;
  user_tables TEXT[] := ARRAY[
    'user_profiles',
    'identity_verifications',
    'income_sources',
    'income_entries',
    'essential_expense_profiles',
    'affordability_profiles',
    'savings_goals',
    'goal_participants',
    'savings_calendar_entries',
    'calculation_snapshots',
    'emergency_pockets',
    'protected_commitments',
    'deposit_intents',
    'withdrawal_requests',
    'bill_release_instructions',
    'receivable_accounts',
    'notifications',
    'support_tickets',
    'ai_interaction_logs',
    'consent_records',
    'privacy_rights_requests',
    'aa_data_sessions',
    'report_exports',
    'user_financial_balance_snapshots'
  ];
BEGIN
  FOREACH tbl IN ARRAY user_tables LOOP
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
