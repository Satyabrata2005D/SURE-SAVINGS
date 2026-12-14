# SURE SAVINGS — Deployment & Environment Operations Guide

## 1. Local / Staging Quickstart
```bash
npm install
npm run db:migrate      # Applies 001 + 002 PostgreSQL DDL and seeds demo personas (SS-0000000001..3, ADM-001..004)
npm run typecheck       # tsc --noEmit
npm run build           # Production Next.js build
npm run start           # Starts production Next.js server
```

## 2. Database Modes (`src/infrastructure/db/client.ts`)
- **Local Staging Default**: Embedded persistent PostgreSQL 18 WASM (`@electric-sql/pglite` at `.data/suresavings-pg/`) with real `pgcrypto`, `citext`, PL/pgSQL triggers, advisory locks, and `FORCE ROW LEVEL SECURITY`.
- **Managed PostgreSQL / RDS Production (`DATABASE_URL`)**: Set `DATABASE_URL="postgres://..."` to connect via `pg.Pool` seamlessly using identical migrations (`001_initial_schema.sql`, `002_triggers_and_rls.sql`).

## 3. Staging Credentials (Non-Production Only)
Demo seed records run strictly when `SURE_SAVINGS_ENV !== "PRODUCTION"`:
- **Customers** (password `SureSave@2026`):
  - `rohan.delivery@demo.suresavings.in` (`SS-0000000001` — Delivery Partner, ₹12,000/mo, ₹900 goal)
  - `ananya.gig@demo.suresavings.in` (`SS-0000000002` — Part-Time Gig Worker, ₹14,200/mo, ₹1,200 goal)
  - `arjun.family@demo.suresavings.in` (`SS-0000000003` — Family Planner, independent ₹25,000 + ₹30,000 goal fixtures & tuition receivables)
- **Admins** (password `AdminVault@2026`, staging MFA `246810`):
  - `superadmin@suresavings.in` (`ADM-001`, Seat 1 — `SUPER_ADMIN`)
  - `approver1@suresavings.in` (`ADM-002`, Seat 2 — `FINANCIAL_APPROVER`)
  - `approver2@suresavings.in` (`ADM-003`, Seat 3 — `FINANCIAL_APPROVER`)
  - `kyc.ops@suresavings.in` (`ADM-004`, Seat 4 — `KYC_REVIEWER`, `SUPPORT_AGENT`)

## 4. Model B Production Readiness Sign-Off Gates
Live customer custody, regulated KYC, Account Aggregator FIU retrieval, and live UPI payment links remain cleanly behind server adapters until partner onboarding, RBI classification, and legal compliance sign-off are configured.
