# SURE SAVINGS — Live Implementation Traceability (All 27 Modules, 5 Prototypes, 12 Advanced Features)

> Status Legend: `IMPLEMENTED` · `TESTED` · `BLOCKED BY EXTERNAL DEPENDENCY` (Model B / live regulated credentials)

## 1. Functional Modules (`M-01` – `M-27`)
| ID | Authoritative Name | Primary Code / Routes | Status |
| :--- | :--- | :--- | :--- |
| `M-01` | Registration Management | `/api/v1/auth/register`, [register/page.tsx](../src/app/auth/register/page.tsx), `customer_code_seq` | TESTED |
| `M-02` | Authentication | `/api/v1/auth/login`, `/api/v1/auth/otp`, [login/page.tsx](../src/app/auth/login/page.tsx) | TESTED |
| `M-03` | Profile Management | `/api/v1/profile/me`, [settings/page.tsx](../src/app/app/settings/page.tsx) | TESTED |
| `M-04` | Identity Verification | `/api/v1/profile/me`, [kyc/index.ts](../src/integrations/kyc/index.ts), `identity_verifications` | TESTED (Tokenized Model A; live UIDAI/DigiLocker Phase 3 gate) |
| `M-05` | Income Management | `/api/v1/income`, [income/page.tsx](../src/app/app/income/page.tsx), `income_sources` | IMPLEMENTED |
| `M-06` | Dynamic Goal Management | `/api/v1/goals`, `/api/v1/goals/[id]`, [goals/page.tsx](../src/app/app/goals/page.tsx) | TESTED |
| `M-07` | Category Management | `/api/v1/goals/[id]/categories`, `prevent_category_cycle()`, [goals/[id]/page.tsx](../src/app/app/goals/%5Bid%5D/page.tsx) | TESTED |
| `M-08` | Allocation Management | `/api/v1/goals/[id]/allocations`, [validator.ts](../src/domain/allocations/validator.ts) | TESTED |
| `M-09` | Savings Calculator | [affordability/engine.ts](../src/domain/affordability/engine.ts), `/api/v1/goals/[id]/what-if`, [analytics/page.tsx](../src/app/app/analytics/page.tsx) | TESTED |
| `M-10` | Calendar Management | `/api/v1/goals/[id]/calendar`, [workers.ts](../src/infrastructure/outbox/workers.ts), [dashboard/page.tsx](../src/app/app/dashboard/page.tsx) | TESTED |
| `M-11` | Emergency Fund | `/api/v1/emergency`, [emergency/page.tsx](../src/app/app/emergency/page.tsx) | IMPLEMENTED |
| `M-12` | Protected Savings | `/api/v1/commitments`, [commitments/engine.ts](../src/domain/commitments/engine.ts), [commitments/page.tsx](../src/app/app/commitments/page.tsx) | TESTED |
| `M-13` | Deposit Management | `/api/v1/deposits`, `/api/v1/webhooks/financial/[provider]`, [financial-provider/index.ts](../src/integrations/financial-provider/index.ts) | TESTED (Model A Tracking/Sandbox; Live custody Phase 3 gate) |
| `M-14` | Withdrawal Management | `/api/v1/commitments`, `/api/v1/admin/withdrawals`, [admin/dashboard/page.tsx](../src/app/admin/dashboard/page.tsx) | TESTED (Model A/Simulated release; Live payout Phase 3 gate) |
| `M-15` | Receivables Management | `/api/v1/receivables`, `receivable_code_seq`, [receivables/page.tsx](../src/app/app/receivables/page.tsx) | TESTED |
| `M-16` | Recurring Payment Mgmt | `/api/v1/receivables`, [receivables/engine.ts](../src/domain/receivables/engine.ts), [workers.ts](../src/infrastructure/outbox/workers.ts) | TESTED |
| `M-17` | Financial Ledger | `/api/v1/ledger`, [ledgerService.ts](../src/infrastructure/ledger/ledgerService.ts), [reports/page.tsx](../src/app/app/reports/page.tsx) | TESTED |
| `M-18` | Search and Filter | `/api/v1/receivables?q=`, `/api/v1/admin/overview?q=` | IMPLEMENTED |
| `M-19` | Admin Management | `/api/v1/admin/auth`, `/api/v1/admin/governance`, [admin/page.tsx](../src/app/admin/page.tsx) | TESTED |
| `M-20` | Approval Management | `/api/v1/admin/withdrawals`, `withdrawal_approvals` | TESTED |
| `M-21` | Notification Management | [notifications/index.ts](../src/integrations/notifications/index.ts), [notifications/page.tsx](../src/app/app/notifications/page.tsx) | IMPLEMENTED (Audit/outbox adapter; SMS/Email vendor credentials Phase 3) |
| `M-22` | Analytics | `/api/v1/goals/[id]/what-if`, [analytics/page.tsx](../src/app/app/analytics/page.tsx) | TESTED |
| `M-23` | AI Assistant | `/api/v1/ai/explanations`, [gemini/index.ts](../src/integrations/gemini/index.ts), [ai/page.tsx](../src/app/app/ai/page.tsx) | TESTED |
| `M-24` | Reports | `/api/v1/reports/exports`, `/download`, [reports/page.tsx](../src/app/app/reports/page.tsx) | TESTED |
| `M-25` | Customer Support | `/api/v1/portal-extras`, [support/page.tsx](../src/app/app/support/page.tsx), [admin/dashboard/page.tsx](../src/app/admin/dashboard/page.tsx) | IMPLEMENTED |
| `M-26` | Security Management | [crypto.ts](../src/infrastructure/security/crypto.ts), [session.ts](../src/infrastructure/security/session.ts), [audit.ts](../src/infrastructure/security/audit.ts) | TESTED |
| `M-27` | Privacy Management | `/api/v1/portal-extras`, [privacy/page.tsx](../src/app/app/privacy/page.tsx), `consent_records` | IMPLEMENTED |

## 2. Prototypes (`CUR-01` – `CUR-05`) & Advanced Features (`ADV-01` – `ADV-12`)
| Feature | Scope / Phasing | Implementation Status |
| :--- | :--- | :--- |
| `CUR-01` Cash floor & 70% surplus rule | Core + P2 | TESTED (`src/domain/affordability/engine.ts`) |
| `CUR-02` Analytics & What-If dashboards | Core + P2 | TESTED (`src/app/app/analytics/page.tsx`) |
| `CUR-03` Read-only Gemini gateway | P2 | TESTED (`src/integrations/gemini/index.ts`) |
| `CUR-04` Setu AA Sandbox adapter | P2 | IMPLEMENTED (`src/integrations/setu-aa/index.ts`, live FIU gated Phase 3) |
| `CUR-05` EN / বাংলা / हिन्दी UI | P2 | TESTED (`src/i18n/messages.ts`, `LocaleProvider.tsx`) |
| `ADV-01` Bill-date release | P2 eligibility / P3 real pay | IMPLEMENTED (`bill_release_instructions`, Model A notice) |
| `ADV-02` Priority filling | P2 | TESTED (`priorityFill` in `affordability/engine.ts`) |
| `ADV-03` Goal reality check | P2 | TESTED (`checkGoalReality` & `/app/analytics`) |
| `ADV-04` Recovery mode | P2 | TESTED (`computeRecoveryOptions` & `/app/analytics`) |
| `ADV-05` Think-before-unlock | P2 | TESTED (`/app/commitments`) |
| `ADV-06` Partial unlock | P3 extension | IMPLEMENTED domain interface; live payout gated Phase 3 |
| `ADV-07` Two-admin + OTP safe unlock | P2 workflow / P3 payout | TESTED (`withdrawal_approvals` + OTP; live payout gated Phase 3) |
| `ADV-08` Income-pattern targets | P3 extension | `income_sources` + `income_entries` provenance ready |
| `ADV-09` Collect and save | P3 extension | `receivable_payments` separate from `savings_calendar_entries` |
| `ADV-10` UPI payment links | P3 extension | BLOCKED BY EXTERNAL DEPENDENCY (PA/UPI partner onboarding) |
| `ADV-11` EN/BN/HI voice entry | P3 extension | BLOCKED BY EXTERNAL DEPENDENCY (ASR pipeline Phase 3) |
| `ADV-12` Parent-safe reminders | API/DB enforced | TESTED (`CHILD_PROTECTION_VIOLATION` + `PARENT_OR_GUARDIAN` guard) |
