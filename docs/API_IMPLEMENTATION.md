# SURE SAVINGS — API Implementation & OpenAPI 3.1 Contract

Live OpenAPI 3.1 contract endpoint: `GET /api/v1/openapi` ([openapi/route.ts](../src/app/api/v1/openapi/route.ts)).

## 1. Conventions Implemented
- Versioned `/api/v1/*` JSON envelope (`apiSuccess` / `apiError` in [src/contracts/api.ts](../src/contracts/api.ts)) with Zod schema validation and decimal-string `BIGINT` paise formatting.
- Distinct HTTP-only cookies separating customer and admin audiences (`ss_customer_session` vs. `ss_admin_session` in [session.ts](../src/infrastructure/security/session.ts)).
- Transactional idempotency via `idempotency_keys` (`Idempotency-Key` header + SHA-256 request hash check in [idempotency.ts](../src/infrastructure/security/idempotency.ts)).

## 2. Implemented Route Inventory
| Domain | Endpoints | Auth Audience |
| :--- | :--- | :--- |
| Health / Demo / OpenAPI | `GET /api/v1/health`, `GET /api/v1/demo/public-preview`, `GET /api/v1/openapi` | Public (demo-labeled preview) |
| Auth & OTP (M-01/M-02) | `POST /auth/register`, `POST/DELETE /auth/login`, `GET/POST/DELETE /auth/otp` | Public / Customer |
| Profile & KYC (M-03/M-04) | `GET/PATCH/POST /profile/me` | Customer |
| Income & Affordability (M-05) | `GET/POST /income` | Customer |
| Goals, Categories, Calendar, What-If (M-06..M-10) | `GET/POST /goals`, `GET/PATCH /goals/[id]`, `/categories`, `/allocations`, `/calendar`, `/what-if` | Customer (Owner + RLS) |
| Deposits, Webhooks, Ledger (M-13/M-17) | `POST /deposits`, `POST /webhooks/financial/[provider]`, `GET /ledger` | Customer / Provider |
| Emergency & Commitments (M-11/M-12/M-14) | `GET/POST /emergency`, `GET/POST /commitments` | Customer |
| Receivables & Recurring (M-15/M-16) | `GET/POST /receivables` | Customer |
| Reports & Downloads (M-24) | `GET/POST /reports/exports`, `GET /reports/exports/[id]/download` | Customer |
| Read-Only AI & Setu AA (M-23/CUR-04) | `GET/POST /ai/explanations`, `GET/POST /integrations/aa` | Customer |
| Notifications, Support, DPDP (M-21/M-25/M-27) | `GET/POST /portal-extras` | Customer |
| Isolated Admin Portal (M-19/M-20) | `GET/POST/DELETE /admin/auth`, `GET/POST /admin/overview`, `/admin/withdrawals`, `/admin/governance` | Admin + MFA + RBAC |
