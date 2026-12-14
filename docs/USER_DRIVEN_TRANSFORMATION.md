# SURE SAVINGS — User-Driven Platform Transformation Report

## 1. Objective & Architectural Authority

This document records the transformation of **SURE SAVINGS (Smart Income Buffer)** from reliance on pre-populated demo defaults into a database-backed, personalized, customer-driven application aligned with the System Design & Implementation Plan (`v1.0`).

### Preserved Technical & Security Invariants
- **Integer-Paise & Deterministic Rounding**: All currency values use integer `BIGINT` paise and `RoundHalfEven` arithmetic in domain engines (`src/domain/money/money.ts`, `src/domain/affordability/engine.ts`).
- **Six Balance Taxonomy**: Strict separation across `planned_allocation`, `self_reported_savings`, `pending_deposit`, `verified_deposited_balance`, `available_emergency_balance`, and `locked_commitment_balance` computed in PostgreSQL (`computeAndSnapshotSixBalances`).
- **PostgreSQL Multi-Tenant Ownership & RLS**: Every customer entity is bound to `user_id` (`owner_user_id`), scoped by `withUserContext` / `set_config('app.user_id', ...)`, blocking cross-customer IDOR/writes.
- **Double-Entry Ledger Immutability**: Posted journals (`ledger_journal_entries` + `ledger_postings`) cannot be edited in place; adjustments require balancing reversal/posting entries.
- **UIDAI Compliance Boundary**: Raw 12-digit Aadhaar numbers and photocopy uploads are blocked by `initiateTokenizedKycSession` (`UIDAI_POLICY_BLOCK`).
- **Seven Active Admin Seat Limit**: Enforced at the PostgreSQL trigger layer (`admin_accounts` status `'ACTIVE'` max 7).

---

## 2. Database Schema Evolution (`db/migrations/003_user_driven_onboarding_and_periods.sql`)

| Change | Table | Purpose | Status |
| :--- | :--- | :--- | :--- |
| `has_current_income BOOLEAN` | `user_profiles` | Explicit customer declaration of active earnings vs zero-income onboarding | APPLIED & TESTED |
| `onboarding_step INTEGER` (`1..11`) | `user_profiles` | Persistent step checkpoint for save-and-resume across sessions | APPLIED & TESTED |
| `onboarding_completed_at TIMESTAMPTZ` | `user_profiles` | Distinguishes incomplete guided setups from activated workspaces | APPLIED & TESTED |
| `onboarding_draft JSONB` | `user_profiles` | Stores progressive draft state across logout/login cycles | APPLIED & TESTED |
| `expense_frequency`, `payment_date`, `description` | `essential_expense_profiles` | Supports user-defined period expenses (`DAILY..CUSTOM`, recurring vs one-time) | APPLIED & TESTED |
| `description TEXT` | `emergency_pockets` | Customer notes and context per emergency savings pocket | APPLIED & TESTED |

---

## 3. Backend APIs Updated & Added

| Endpoint | Operations Implemented | Status |
| :--- | :--- | :--- |
| `/api/v1/onboarding` (`GET`, `PATCH`, `POST`) | Load step/draft state, Save & Continue Later (`PATCH`), atomic `ACTIVATE` (`POST` -> `onboarding_step = 11`) with audit log | IMPLEMENTED |
| `/api/v1/goals/[id]/participants` (`GET`, `POST`, `DELETE`) | Customer-owned family/beneficiary participants list, creation, and soft archival on `goal_participants` | IMPLEMENTED |
| `/api/v1/goals/[id]/allocations` (`POST`) | Accepts optional `participantId` per leaf category allocation without double-counting | IMPLEMENTED |
| `/api/v1/income` (`GET`, `POST`) | Full CRUD (`SOURCE`, `EDIT_SOURCE`, `ARCHIVE_SOURCE`, `ENTRY`, `EXPENSE`, `EDIT_EXPENSE`, `ARCHIVE_EXPENSE`, `AFFORDABILITY_PROFILE`) + `hasIncomeInputs` / `hasExpenseInputs` flags | IMPLEMENTED |
| `/api/v1/emergency` (`GET`, `POST`) | Pocket `description`, `CREATE_POCKET`, `EDIT_POCKET`, `ARCHIVE_POCKET`, isolated `WITHDRAW_EMERGENCY` | IMPLEMENTED |
| `/api/v1/commitments` (`GET`, `POST`) | Replaced fixed affordability stub with customer's real `evaluateAffordability(...)` daily capacity calculation from PostgreSQL | IMPLEMENTED |
| `/api/v1/auth/register`, `login`, `otp` | New registrations default to incomplete onboarding (`nextStep: "ONBOARDING"`), returning `onboardingStep` and `onboardingCompleted` on session start | IMPLEMENTED |
| `/api/v1/demo/public-preview` & `src/infrastructure/db/seed.ts` | Disables demo persona seeding and demo login shortcuts when `SURE_SAVINGS_ENV === "PRODUCTION"` or `DISABLE_DEMO_SEED === "true"` | IMPLEMENTED |

---

## 4. Frontend Transformation Summary

- **11-Step Guided Onboarding (`src/app/app/onboarding/page.tsx`)**: Progressive flow covering Profile (Step 1), Tokenized KYC (Step 2), Income Sources & `hasCurrentIncome` toggle (Step 3), Unlimited Customer Expenses (Step 4), Protected Cash Floor + live 70% surplus preview (Step 5), First Goal Creation (Step 6), Recursive Categories/Subcategories + Allocation Validator (Step 7), Optional Family Participants (Step 8), Emergency Reserve Pockets (Step 9), Money to Receive Payers (Step 10), and Review & Activate (Step 11) with automatic draft save and "Save & Continue Later".
- **Resume Banner (`src/components/portals/CustomerPortalShell.tsx`)**: Persistent status prompt routing incomplete customers back to their saved step.
- **Auth Pages (`src/app/auth/register/page.tsx`, `src/app/auth/login/page.tsx`)**: Cleared hardcoded registration amounts/goal labels; routes incomplete users into `/app/onboarding`; hides staging demo credentials in Production mode.
- **Customer Portal Subpages**:
  - `src/app/app/dashboard/page.tsx`: Personalized IST greeting for the authenticated customer, honest empty states (`"You haven't created a savings goal yet."`, `"Add someone who needs to pay you."`), zero fake chart fallbacks, provisional label when income is unset.
  - `src/app/app/goals/page.tsx` & `src/app/app/goals/[id]/page.tsx`: Empty-goal guidance, inline category renaming, optional Participant (`goal_participants`) management, and empty calendar banner.
  - `src/app/app/income/page.tsx`: Cleared hardcoded amounts, added full Edit/Archive for both sources and custom expenses, plus Provisional Affordability alert when income is missing.
  - `src/app/app/emergency/page.tsx`: Cleared sample withdrawal/pocket values, added Edit/Archive pockets and empty-pocket guidance (`"Create your own emergency savings pocket."`).
  - `src/app/app/commitments/page.tsx` & `src/app/app/receivables/page.tsx`: Cleared hardcoded input defaults and added empty states.
  - `src/app/app/analytics/page.tsx`: Hydrates What-If parameters from customer DB data (`goals` & `income`) and removes synthetic `W1..W4` chart data.
- **Public Homepage Production Isolation (`src/app/page.tsx`, `src/components/landing/CinematicHomepage.tsx`, `src/components/landing/HeroInteractiveLedgerCard.tsx`, `src/components/landing/InteractiveSandboxSection.tsx`)**: Hides synthetic staging personas and renders a `₹0.00` user-driven starter card in `PRODUCTION` mode; clearly distinguishes interactive formula sandboxes from saved user records.

---

## 5. Verification Matrix (Tests A–G, Build Gate & Browser E2E)

| Check | Scope & Target | Observed Result |
| :--- | :--- | :--- |
| `npm run build` | Next.js 16.5.1 Turbopack production build across all 47 app/API routes | Passed (exit 0) |
| `npm run typecheck` | `tsc --noEmit` strict project-wide TypeScript verification | Passed (exit 0) |
| `npm test` (`vitest run`) | 4 test suites: `tests/unit/domain.test.ts` (13), `tests/property/invariants.test.ts` (6), `tests/integration/postgres-invariants.test.ts` (8), `tests/integration/user-driven-flows.test.ts` (7 Tests A–G) | 34 / 34 passed |
| `NO_PROXY=127.0.0.1,localhost npm run test:e2e` | 4 Playwright Chromium specs: Hero/mobile layout, customer 6-balance & What-If, Admin 7-seat & dual-approval, plus brand-new user registration -> Save & Continue Later at Step 4 -> logout/login auto-resume -> Step 11 activation -> empty-state Dashboard, Income, Emergency, Receivables & Analytics | 4 / 4 passed |
