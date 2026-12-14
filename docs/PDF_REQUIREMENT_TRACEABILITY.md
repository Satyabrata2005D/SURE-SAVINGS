# SURE SAVINGS — PDF Requirement Traceability Matrix

Maps every major requirement from `SURE_SAVINGS_End-to-End_System_Design_Implementation_Plan_v1.0.pdf` (Sections 1–10) to concrete repository code and verification tests.

## 1. Non-Negotiable Engineering Invariants (`INV-01` – `INV-15`)
| ID | Requirement Summary | Backend / DB Enforcement | Frontend Dependency | Verification |
| :--- | :--- | :--- | :--- | :--- |
| `INV-01` | Dynamic goals, categories, participants, income, receivables | [001_initial_schema.sql](../db/migrations/001_initial_schema.sql) | [goals/[id]/page.tsx](../src/app/app/goals/%5Bid%5D/page.tsx), [receivables/page.tsx](../src/app/app/receivables/page.tsx) | `postgres-invariants.test.ts` + E2E |
| `INV-02` | Integer paise `bigint` only, no binary floats | [money.ts](../src/domain/money/money.ts), [affordability/engine.ts](../src/domain/affordability/engine.ts) | Formatted via `formatInrPaise` | `domain.test.ts` + `invariants.test.ts` |
| `INV-03` | PostgreSQL is ledger truth, never Excel | [001_initial_schema.sql](../db/migrations/001_initial_schema.sql), [reports/exports](../src/app/api/v1/reports/exports/route.ts) | [reports/page.tsx](../src/app/app/reports/page.tsx) | `postgres-invariants.test.ts` |
| `INV-04` | Immutable posted journals/postings/audit logs | [002_triggers_and_rls.sql](../db/migrations/002_triggers_and_rls.sql) | Read-only ledger table | `postgres-invariants.test.ts` |
| `INV-05` | Self-reported savings never shown as verified custody | [goals/[id]/calendar](../src/app/api/v1/goals/%5Bid%5D/calendar/route.ts), [ledgerService.ts](../src/infrastructure/ledger/ledgerService.ts) | `SixBalanceTaxonomyGrid`, [dashboard/page.tsx](../src/app/app/dashboard/page.tsx) | E2E Journey B |
| `INV-06` | Planned allocation != money saved | [validator.ts](../src/domain/allocations/validator.ts), `computeAndSnapshotSixBalances` | Separate `Planned allocation` card | `invariants.test.ts` + E2E |
| `INV-07` | Model A never holds/controls real customer money | [financial-provider/index.ts](../src/integrations/financial-provider/index.ts) (`TrackingOnlyProvider`, `SimulatedCustodyProvider`) | Persistent `Model A Mode` banner | `domain.test.ts` + API |
| `INV-08` | Model B gated until regulated partner & sign-offs | `getFinancialProvider()` rejects `SIMULATED` in `PRODUCTION` | Explicit disclosure copy | Server startup / adapter check |
| `INV-09` | Max 7 active admin seats | `enforce_admin_seat_limit()` in [002_triggers_and_rls.sql](../db/migrations/002_triggers_and_rls.sql) | [admin/dashboard/page.tsx](../src/app/admin/dashboard/page.tsx) | `CT-009` in `postgres-invariants.test.ts` |
| `INV-10` | Ordinary admins cannot manually edit balances | RBAC in [routeHelpers.ts](../src/infrastructure/http/routeHelpers.ts) + zero balance-override endpoints | Read-only masked admin overview | `ADMIN` RBAC & E2E |
| `INV-11` | Dual-person distinct approval + customer OTP for unlocks | `withdrawal_approvals` + `/api/v1/admin/withdrawals` | [commitments/page.tsx](../src/app/app/commitments/page.tsx), [admin/dashboard/page.tsx](../src/app/admin/dashboard/page.tsx) | `CT-008` + E2E Dual Approval |
| `INV-12` | No silent history erasure (`archived_at` + audit chain) | `trg_audit_no_update`, [audit.ts](../src/infrastructure/security/audit.ts) | Audit chain explorer & archive controls | `postgres-invariants.test.ts` |
| `INV-13` | Read-only AI gateway (no financial write authority) | [gemini/index.ts](../src/integrations/gemini/index.ts), `/api/v1/ai/explanations` | [ai/page.tsx](../src/app/app/ai/page.tsx) | E2E prompt-injection test |
| `INV-14` | Withdrawal 3-business-day SLA & timeout escalation | [commitments/engine.ts](../src/domain/commitments/engine.ts), [workers.ts](../src/infrastructure/outbox/workers.ts) | Withdrawal SLA status & escalation view | `domain.test.ts` + Worker runner |
| `INV-15` | Forecasts/estimates/self-reported tagged by provenance | Provenance fields & tags across APIs | [RiveStatePulseBadge.tsx](../src/components/motion/RiveStatePulseBadge.tsx) | E2E across portal |

## 2. Preserved Prototypes (`CUR-01` – `CUR-05`) & Advanced Features (`ADV-01` – `ADV-12`)
All `CUR-01`–`CUR-05` and Top-5 `ADV-01`–`ADV-05` features are implemented directly in Model A scope; Phase 3 extensions (`ADV-06`–`ADV-11`) maintain clean domain/API boundaries with `ADV-12` child-protection safeguards already enforced in the API/data layer ([receivables/route.ts](../src/app/api/v1/receivables/route.ts)).
