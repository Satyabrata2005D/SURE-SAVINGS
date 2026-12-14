# SURE SAVINGS — Architecture Decisions Record Alignment

Implements all 10 binding Architecture Decision Records (`ADR-01` – `ADR-10`) and 15 Non-Negotiable Invariants (`INV-01` – `INV-15`) from Section 1 & Document Control of the Technical Implementation Plan:

- **ADR-01 Modular Monolith & Clean Boundaries**: Pure domain logic in `src/domain/*` has zero HTTP, database, or Next.js imports; transactional API controllers call domain engines + database/infrastructure adapters.
- **ADR-02 Pluggable Custody Boundary (`IFinancialCustodyProvider`)**: `TrackingOnlyProvider` and `SimulatedCustodyProvider` live cleanly behind [src/integrations/financial-provider/index.ts](../src/integrations/financial-provider/index.ts); Model A server checks reject `REGULATED_PARTNER` in browsers and reject `SIMULATED` events in `PRODUCTION`.
- **ADR-03 Preserved Prototypes (`CUR-01` – `CUR-05`)**:
  - `CUR-01`: Versioned `POLICY_SAVING_RATE_BPS = 7_000n` + protected cash floor in `src/domain/affordability/engine.ts`.
  - `CUR-02`: Analytics dashboards & What-If simulator powered directly by PostgreSQL projections (`src/app/app/analytics/page.tsx`).
  - `CUR-03`: Isolated read-only Gemini gateway (`src/integrations/gemini/index.ts`).
  - `CUR-04`: Separate Setu AA sandbox adapter (`src/integrations/setu-aa/index.ts`).
  - `CUR-05`: Shared EN/BN/HI translation dictionaries (`src/i18n/messages.ts`, `LocaleProvider.tsx`).
- **ADR-04 Double-Entry Immutable Ledger**: `ledger_books`, `ledger_accounts`, `ledger_journal_entries`, `ledger_postings` + PL/pgSQL `post_ledger_journal()` + immutability triggers in `db/migrations/002_triggers_and_rls.sql`.
- **ADR-05 Integer-Paise Only (`bigint`)**: Zero binary floating-point math; JSON serializes `bigint` as decimal strings (`PaiseStringSchema`); half-even division via `divideRoundHalfEven`.
- **ADR-06 Fully Dynamic Customer Data**: Recursive `goal_categories`, `goal_participants`, custom `income_sources`, `receivable_accounts`, soft archival via `archived_at`.
- **ADR-07 Source-of-Truth Separation**: `SELF_REPORTED` calendar tracking entries never alter verified ledger custody balances.
- **ADR-08 Dynamic Target + 70% Surplus Reconciliation**: Exact formulas for `R`, `F`, `U`, `Q`, `T_new`, `T_affordable`, `T_recommended`, and `Daily Shortfall`.
- **ADR-09 Protected Commitments, Bill Releases (`ADV-01`), Terminations (`Q-04`) & Withdrawal SLA (`Q-05`)**: Dual approval, cooling-off, medical emergency fast-track, and 3-business-day SLA escalation.
- **ADR-10 UIDAI Zero Raw Aadhaar & Demo Isolation (`Q-06`, `Q-07`)**: Tokenized KYC only (rejects raw 12-digit numbers); separate ₹30,000, ₹25,000, ₹12,000, and ₹14,200 fixtures gated strictly to non-production staging.
