# SURE SAVINGS — Database & Ledger Implementation

## 1. Dual-Engine PostgreSQL Compatibility
[src/infrastructure/db/client.ts](../src/infrastructure/db/client.ts) targets PostgreSQL 18 (`DATABASE_URL` with `pg.Pool`) in production/staging and embedded persistent PostgreSQL (`@electric-sql/pglite` in `.data/suresavings-pg/`) locally — running the exact same DDL migrations, enums, generated columns, advisory locks, PL/pgSQL triggers, and `FORCE ROW LEVEL SECURITY` policies without substituting SQLite.

## 2. Schema Summary (`db/migrations/`)
- **[001_initial_schema.sql](../db/migrations/001_initial_schema.sql)**: Defines 49 tables across Identity (`users` with generated `SS-*` code, `user_profiles`, `identity_verifications`, `auth_sessions`), Income (`income_sources`, `income_entries`, `essential_expense_profiles`), Goals & Recursive Categories (`savings_goals`, `goal_categories`, `goal_participants`, `goal_category_allocations`), Double-Entry Ledger (`ledger_books`, `ledger_accounts`, `ledger_journal_entries`, `ledger_postings`, `idempotency_keys`, `savings_calendar_entries`, `deposit_intents`, `provider_webhook_events`), Commitments & Withdrawals (`emergency_pockets`, `protected_commitments`, `withdrawal_requests`, `otp_challenges`, `bill_release_instructions`), Receivables (`receivable_accounts` with `REC-*`, `receivable_schedules`, `receivable_installments`, `receivable_payments`, `receivable_adjustments`, `reminder_logs`), Governance (`admin_accounts`, `admin_roles`, `admin_role_assignments`, `withdrawal_approvals`, `audit_chain_heads`, `audit_logs`), Outbox (`outbox_events`), Notifications/Support/AI/Consents/DPDP/Reports.
- **[002_triggers_and_rls.sql](../db/migrations/002_triggers_and_rls.sql)**:
  - `enforce_admin_seat_limit()` with `pg_advisory_xact_lock(740027)` strictly capping active seats at 7.
  - `prevent_category_cycle()` recursive parent cycle guard.
  - `post_ledger_journal()` atomic balanced posting + `block_posted_journal_mutation()` / `block_posted_posting_mutation()`.
  - `block_audit_mutation()` append-only `audit_logs` trigger.
  - `app_user` non-superuser role + `FORCE ROW LEVEL SECURITY` across 24 customer-scoped tables using transaction-local `app.user_id`.
