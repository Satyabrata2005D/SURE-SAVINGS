# SURE SAVINGS — Security Review & Compliance Controls

Matches Section 9 (`TH-01` – `TH-18` STRIDE model, RBI boundaries, UIDAI controls, DPDP Act 2023 & Rules 2025):

1. **Authentication & Sessions (`TH-01`, `TH-08`)**:
   - Argon2id (`memoryCost: 65536`, `timeCost: 3`, `parallelism: 1`) via `@node-rs/argon2`.
   - Separate HTTP-only customer and admin session cookies (`ss_customer_session`, `ss_admin_session`); SHA-256 session token hashes persisted in `auth_sessions`.
   - Transaction-scoped `SET LOCAL ROLE app_user` + `app.user_id` enforces `FORCE ROW LEVEL SECURITY` on all customer tables (`tests/integration/postgres-invariants.test.ts` passes cross-tenant RLS isolation).
2. **Double-Entry Immutability & Webhook Defense (`TH-02`, `TH-04`, `TH-13`)**:
   - No `POST /ledger/change-balance` endpoint exists anywhere.
   - `post_ledger_journal()` rejects any debit/credit mismatch (`LEDGER_IMBALANCE`), and PostgreSQL triggers block edits/deletes on posted journals, postings, and audit rows.
   - `provider_webhook_events` enforces `(provider_name, provider_event_id)` uniqueness.
3. **Admin Governance & Segregation of Duties (`INV-09`, `INV-10`, `INV-11`, `TH-11`, `TH-15`)**:
   - Database trigger `enforce_admin_seat_limit()` caps active seats at 7 under `pg_advisory_xact_lock(740027)`.
   - `withdrawal_approvals` enforces `(withdrawal_request_id, admin_account_id)` uniqueness plus API dual-approver check so a single operator cannot approve both stages (`409 SAME_APPROVER`).
4. **UIDAI & DPDP Compliance (`Q-06`, `TH-07`, `ADV-12`)**:
   - `containsRawAadhaarNumber()` rejects any 12-digit Aadhaar sequence (`UIDAI_POLICY_BLOCK`); zero raw Aadhaar numbers/images are stored.
   - `receivables` API rejects minor/student receivables without an adult/guardian phone (`422 CHILD_PROTECTION_VIOLATION`) and restricts outbound reminders strictly to `PARENT_OR_GUARDIAN` / `AUTHORIZED_CONTACT`.
   - Export generator sanitizes spreadsheet formula prefixes (`= + - @ \t \r`) against CSV/XLSX injection.
5. **AI Gateway Isolation (`INV-13`, `TH-12`)**:
   - Gemini gateway receives precomputed numerical facts only with zero DB write permissions or tool calling, verifies numerical claims post-generation, and passes adversarial prompt-injection tests cleanly.
