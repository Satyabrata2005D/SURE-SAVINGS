<div align="center">

<img src="public/brand/sure-savings-logo.png" alt="SURE SAVINGS Logo" width="108" />

# SURE SAVINGS — Smart Income Buffer

**Goal-Protected Personal Finance Platform, Irregular-Income Planning & Double-Entry Ledger Architecture**

[![Next.js](https://img.shields.io/badge/Next.js-16.5.1-11150f?style=flat-square&logo=nextdotjs)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-19.2.4-485735?style=flat-square&logo=react)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9.3-292f21?style=flat-square&logo=typescript)](https://www.typescriptlang.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4-485735?style=flat-square&logo=tailwindcss)](https://tailwindcss.com/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-52_Tables_+_RLS-292f21?style=flat-square&logo=postgresql)](https://www.postgresql.org/)
[![PWA](https://img.shields.io/badge/PWA-Standalone_Installable-485735?style=flat-square)](#pwa--offline-behavior)
[![Mode](https://img.shields.io/badge/Custody_Mode-Model_A_(Tracking_%26_Sandbox)-6a4d22?style=flat-square)](#operational-boundary-model-a-vs-model-b)

[Overview](#overview) · [Features](#key-features) · [Architecture](#system-architecture) · [Saving Formulas](#saving-method-formulas) · [Security](#security-privacy--governance) · [API Reference](#api-reference-39-routes) · [Quickstart](#local-setup--quickstart) · [Testing](#testing--verification) · [Roadmap](#roadmap)

</div>

---

## Overview

**SURE SAVINGS** (*Smart Income Buffer*) is a full-stack, goal-protected financial planning platform engineered for **irregular- and variable-income earners** — including app-based delivery partners, part-time shift workers, private tutors, independent practitioners, retail owners, micro-entrepreneurs, and families managing competing priorities.

Instead of relying on floating-point counters or flat monthly-salary assumptions, SURE SAVINGS anchors every rupee in:

- **Exact `BigInt` integer-paise arithmetic** with banker's (half-to-even) rounding and zero-drift daily remainder distribution.
- **A PostgreSQL-enforced double-entry ledger** (`SUM(DEBIT) === SUM(CREDIT)`) separating **six isolated balance categories** so planned targets and self-reported entries never inflate verified reserves.
- **Irregular-income affordability mathematics** combining rolling period-windowed income, frequency-normalized expenses, a volatility-adjusted safe baseline ($I_{\text{safe}}$), an emergency-gated dynamic saving rate (`40%–75%`), and a shared multi-goal portfolio allocator.
- **Privacy-by-design & isolated governance** featuring Argon2id hashing, 6-digit Email OTP, permanent email immutability, PostgreSQL `FORCE ROW LEVEL SECURITY`, append-only SHA-256 v2 hash-chained audit logs, UIDAI raw-Aadhaar blocking, DPDP consent management, and a strictly isolated seven-seat dual-control admin plane.

---

### Operational Boundary: Model A vs. Model B

| Mode | Status | Behavior |
| :--- | :--- | :--- |
| **Model A — Tracking & Sandbox** | **Active** | Customer funds stay strictly in the customer's own bank account. In `DEVELOPMENT` / `STAGING`, deposit/withdrawal flows and Setu Account Aggregator observations run exclusively behind clearly labeled server-side sandbox adapters (`SimulatedCustodyProvider`, `SetuSandboxAdapter`). In `PRODUCTION`, custody **fails closed** to `TrackingOnlyProvider`. |
| **Model B — Regulated Custody** | **Future Scope** | Live movement/custody of customer funds, production UPI autopay mandates, live Account Aggregator FIU telemetry, and live DigiLocker e-KYC remain gated behind partner onboarding, RBI classification, and legal compliance sign-off. |

### Visual Preview & Six-Balance Isolation

<table>
  <tr>
    <td align="center" width="33%"><img src="public/textures/studio/hero-sanctuary.jpg" alt="Botanical Sanctuary Visual" width="260" /><br/><sub><b>Botanical Design Language</b><br/>Calm high-contrast palette (<code>#292F21</code> · <code>#485735</code> · <code>#F7F7F5</code>)</sub></td>
    <td align="center" width="33%"><img src="public/textures/studio/moss-capsule.jpg" alt="Protected Savings Capsule" width="260" /><br/><sub><b>Isolated Savings Pockets</b><br/>Emergency liquidity separated from locked commitments</sub></td>
    <td align="center" width="33%"><img src="public/textures/studio/lagoon-horizon.jpg" alt="Horizon Planning Visual" width="260" /><br/><sub><b>Long-Term Forecasting</b><br/>Inflation &amp; yield sinking-fund projections</sub></td>
  </tr>
</table>

```mermaid
flowchart LR
    subgraph Tracking["Tracking Tier - Never Inflates Verified Custody"]
        B1["1. Planned Allocation<br/>Target & Category Plan"]
        B2["2. Self-Reported Savings<br/>Manual Calendar Entries"]
        B3["3. Pending Deposit<br/>Awaiting Verification"]
    end

    subgraph Verified["Verified Tier - Double-Entry Ledger Enforced"]
        B4["4. Verified Deposited<br/>Posted Custody Mirror"]
        B5["5. Available Emergency<br/>Instant Access - No Lock"]
        B6["6. Locked Commitment<br/>Dual-Control Release"]
    end

    B1 -.->|Guides| B2
    B2 -.->|Separate Provenance| B4
    B3 -->|Verified Callback| B4
    B4 --- B5
    B4 --- B6
```

---

## Key Features

### Customer Workspace (15 Screens + Overview & Auth)
- **Identity, Email OTP & Immutable Email (`/auth/register`, `/auth/login`, `/app/settings`)**
  - Exclusive email ownership verified via 6-digit Nodemailer SMTP OTP (`300s` TTL, `5` attempts, `60s` cooldown, HMAC-SHA256 proof envelopes).
  - Generated `SS-*` customer codes, optional Indian (`+91`) mobile normalization, and database-enforced permanent email immutability.
  - Client-side profile photo compression (`224×224` JPEG), active session management, and a customer **Recent Security Activity** log from `audit_logs`.
- **Income, Essential Expenses & On-Device CSV Import (`/app/income`)**
  - Tracks recurring and variable income sources and daily earning entries (`SELF_REPORTED`) alongside recurring expenses across `DAILY`, `WEEKLY`, `MONTHLY`, `QUARTERLY`, `YEARLY`, `IRREGULAR`, and `CUSTOM` cadences.
  - Rolling-window income aggregation and frequency-normalized expenses computed through a single shared query helper (`loadNormalizedCustomerCashflow()`).
  - **100% browser-local CSV statement import** (`date,description,amount,type`, up to `50` rows/batch) with preview before saving — raw CSV files never leave the device.
- **Goals, Recursive Categories & Daily Calendar (`/app/goals`, `/app/goals/[id]`)**
  - Create, activate, pause, resume, extend, and archive goals with nested, cycle-free parent-child categories (`prevent_category_cycle()` trigger + leaf-only allocation checks preventing double-counting).
  - Interactive daily savings calendar (`SAVED`, `ABOVE_TARGET`, `PARTIALLY_SAVED`, `MISSED`, `PAUSED`, `COMPLETED`, `UPCOMING`), exact remainder-safe schedules, **2-day grace-day streak tracking**, participant tags, and voice quick-fill on the dashboard.
- **Double-Entry Ledger & Six-Balance Taxonomy (`/app/reports`)**
  - Four segregated books: `TRACKING_MEMO`, `CUSTODY_MIRROR`, `EMERGENCY_FUND`, and `COMMITMENT`.
  - Six strictly separated balances: **Planned Allocation**, **Self-Reported Savings**, **Pending Deposit**, **Verified Deposited Balance**, **Available Emergency Balance**, and **Locked Commitment Balance**.
  - Immutable posted journals (`JRN-*`) with `100%` parity verification and downloadable **XLSX** (`exceljs`), **CSV**, and **PDF** (`pdf-lib`) exports.
- **Isolated Emergency Reserve & Runway Meter (`/app/emergency`)**
  - Instant-access emergency pockets strictly separated from locked commitments — **no admin approval required**.
  - Supports repeated deposits to the same pocket using unique `source_reference` keys, instant withdrawals, and an **Emergency Runway Meter** displaying months of essential-expense coverage plus suggested Emergency/Goal splits.
- **Protected Commitments & IST Holiday SLA (`/app/commitments`)**
  - Voluntary goal lock-ins with a non-mutating **Think-Before-Unlock** impact preview, cooling-off periods, medical-emergency exemptions, and bill-date release instructions.
  - Review (`+1` business day) and resolution (`+3` business days) SLA deadlines calculated in **`Asia/Kolkata` (IST)**, skipping weekends and Indian national holidays (`01-26`, `05-01`, `08-15`, `10-02`, `12-25`).
- **Money to Collect — Receivables Ledger (`/app/receivables`)**
  - Dedicated `REC-*` accounts for tuition fees, rent, and external dues using exact balance math ($O + D - P - A$), recurring schedules, overpayment rejection, and filter/sort/export tools.
  - Enforces **child/student safety**: reminders for minor/student records route **exclusively** to `PARENT_OR_GUARDIAN` with explicit consent and message-preview approval.
- **Planning Insights, Forecasts & `upi://pay` Links (`/app/analytics`)**
  - Live cards for Windowed Income, Normalized Essentials, Safe Baseline ($I_{\text{safe}}$), Volatility Tier, Emergency Runway, Dynamic Saving Rate, and Streak/Grace Days.
  - **Multi-Goal Portfolio Allocator** comparing **Priority Waterfall** vs. **Urgency × Priority Weighted Split** against one shared daily ceiling.
  - Non-mutating **What-If Reality Check** with deduplicated recovery options, **1.20× catch-up spike cap**, planning-only **Inflation & Yield Sinking-Fund Calculator**, and validated **`upi://pay` deep-link generator** for voluntary self-transfers.
- **Multilingual UI, Privacy/DPDP & Read-Only AI (`/app/privacy`, `/app/notifications`, `/app/support`, `/app/ai`)**
  - Built-in **English (`en`)**, **Bengali (`বাংলা`)**, and **Hindi (`हिन्दी`)** language switcher.
  - Purpose-specific DPDP consents, data-rights requests (`ACCESS`, `CORRECTION`, `ERASURE`, `GRIEVANCE`, `NOMINATION`), notifications, and support tickets.
  - **Read-Only AI Financial Explanation Coach & Support Chatbot**: backed by Google Gemini (`@google/genai`) with route-aware KB grounding, confidentiality/prompt-injection guards, post-response numerical fact checking against PostgreSQL, SHA-256 prompt/response audit logs, and graceful **`DETERMINISTIC_FALLBACK`** when upstream AI is unavailable.

### Isolated Administrative Governance Plane (`/admin`, `/admin/dashboard`)
- Completely separate session cookie (`ss_admin_session`, `SameSite=Strict`) and credential audience.
- Self-registration with verified Email OTP, masked government ID storage, permanent account deletion, and MFA verification (Email Login OTP, RFC 6238 TOTP helper, non-production staging code).
- Hard **seven-active-seat cap** enforced by PostgreSQL `pg_advisory_xact_lock(740027)`.
- **Dual-control withdrawal approval queue** requiring two distinct administrators (neither equal to the requesting customer) enforced at both domain and DB constraint layers, plus KYC review and reconciliation mismatch queues.

---

## System Architecture

```mermaid
flowchart TD
    subgraph Client["Client & PWA Shell Layer"]
        UI["20 App Screens<br/>15 Customer - 2 Auth - 2 Admin - 1 Overview"]
        PWA["PWA Manifest & Service Worker<br/>Standalone Install - Partial Shell Cache"]
        CSV["On-Device CSV Parser<br/>Zero External Upload"]
    end

    subgraph API["API Gateway Layer - v1 REST"]
        ROUTES["39 REST Route Handlers<br/>Zod Validation - Auth Guards - Idempotency"]
    end

    subgraph Domain["Pure Domain Engines - BigInt Paise, Zero I/O"]
        MONEY["money.ts<br/>Half-Even & Remainder Dist."]
        GOALS["goals/engine.ts & upiLink.ts<br/>Dynamic Target, Streaks & UPI"]
        AFF["affordability/engine.ts<br/>I_safe, Dynamic Rate & Portfolio"]
        ALLOC["allocations/validator.ts<br/>Recursive Cycle Guard & Leaf Sum"]
        LEDGER["ledger/engine.ts<br/>Balanced Postings & 6-Balance Guard"]
        COMM["commitments & receivables<br/>IST Holiday SLA & Guardian Rule"]
    end

    subgraph Infra["Infrastructure, Security & Persistence"]
        SEC["Argon2id - HMAC OTP - RFC 6238 TOTP<br/>SHA-256 v2 Audit - Isolated Cookies"]
        RLS["Tx-Scoped RLS Wrapper<br/>withUserContext / withSystemContext"]
        DB["PostgreSQL - 52 Tables + schema_migrations<br/>Triggers - Advisory Locks - FORCE RLS"]
    end

    subgraph Adapters["External Service Adapter Boundary"]
        CUST["Custody Provider<br/>TrackingOnly / Simulated"]
        AA["Setu AA Sandbox<br/>Read-Only Observations"]
        KYC["Tokenized KYC Gateway<br/>Raw-Aadhaar Block"]
        SMTP["Nodemailer SMTP<br/>6-Digit Email OTP"]
        AI["Gemini Read-Only Coach<br/>Fact Guard + Fallback"]
    end

    PWA --> UI
    UI --> ROUTES
    CSV --> ROUTES
    ROUTES --> MONEY
    ROUTES --> GOALS
    ROUTES --> AFF
    ROUTES --> ALLOC
    ROUTES --> LEDGER
    ROUTES --> COMM
    ROUTES --> SEC
    ROUTES --> RLS
    RLS --> DB
    ROUTES --> CUST
    ROUTES --> AA
    ROUTES --> KYC
    ROUTES --> SMTP
    ROUTES --> AI
```

### Dual-Engine PostgreSQL Compatibility
[`src/infrastructure/db/client.ts`](src/infrastructure/db/client.ts) runs the **exact same** SQL migrations, PL/pgSQL triggers, enums, advisory locks, and `FORCE ROW LEVEL SECURITY` policies against:
- **Local / Staging Default**: Embedded persistent PostgreSQL WASM (`@electric-sql/pglite` at `.data/suresavings-pg/`, overridable via `SURE_SAVINGS_PG_DIR`).
- **Managed Production**: Standard PostgreSQL (`DATABASE_URL` via `pg.Pool`).

A runtime `schema_migrations` table records applied filenames and SHA-256 checksums so already-applied migrations are skipped on cold starts.

---

## Saving-Method Formulas

All monetary computations execute strictly in **`BigInt` integer paise** (`₹1.00 = 100n`), eliminating IEEE-754 floating-point drift.

```mermaid
flowchart LR
    S1["1. Normalize<br/>Rolling N-day Income &<br/>Mixed Expense Cadences"]
    S2["2. Safe Baseline<br/>I_safe = max(0, mu - 0.5*sigma)<br/>+ 50% Windfall Boost"]
    S3["3. Surplus<br/>F = I_N - E_N - K<br/>U = max(0, F - C)"]
    S4["4. Dynamic Rate<br/>70% Default - 40% to 75%<br/>Emergency-Gated Q"]
    S5["5. Shared Allocation<br/>Waterfall & Weighted Split<br/>1.20x Catch-Up Cap"]
    S1 --> S2 --> S3 --> S4 --> S5
```

1. **Banker's (Half-to-Even) Rounding & Zero-Drift Schedules**
   - `divideRoundHalfEven(a, b)` rounds halfway ties to the nearest even integer (`100.5 → 100`, `101.5 → 102`).
   - `distributeRemainderPaise(R, D)` assigns $q + 1$ paise to the first $r = R \bmod D$ days and $q = \lfloor R/D \rfloor$ to the remaining $D - r$ days, guaranteeing $\sum_{i=1}^{D} s_i = R$.
2. **Rolling Period Normalization (`periodDays` = $N$)**
   $$e_{j,N} = \text{HalfEven}\!\left(e_j \cdot N,\; p_j\right), \quad p_j \in \{1, 7, 30, 91, 365, c\}$$
   Filters `income_entries` strictly to `[istToday - (N - 1), istToday]` while reporting lifetime income separately.
3. **Volatility-Adjusted Safe Income ($I_{\text{safe}}$)**
   $$I_{\text{safe}} = \max\!\left(0,\; \mu - z \cdot \sigma\right) \quad (z = 0.5\text{ default})$$
   Uses exact integer Newton square root for $\sigma$, reports empirical $P_{25}$ floor and volatility tier (`STABLE`, `MODERATE`, `HIGH`), and recommends saving **50%** of windfall bursts above $I_{\text{safe}}$.
4. **Disposable Surplus & Emergency-Gated Dynamic Saving Rate**
   $$F = I_N - E_N - K, \qquad U = \max(0,\; F - C), \qquad Q = \text{HalfEven}\!\left(U \cdot r_{\text{bps}},\; 10000\right)$$
   $$T_{\text{affordable}} = \text{HalfEven}(Q,\; N), \qquad T_{\text{new}} = \text{HalfEven}\!\left(\max(0, G - S_{\text{eligible}}),\; D_{\text{rem}}\right)$$
   Default policy uses $r_{\text{bps}} = 7000$ (**70%**). Dynamic mode scales $r_{\text{bps}}$ within **`40%–75%`** based on volatility and emergency runway $\rho = B_{\text{emerg}} / E_{\text{month}}$:

   | Emergency Runway ($\rho$) | Status | Emergency Share | Goals Share | Visual Split |
   | :--- | :--- | :---: | :---: | :--- |
   | `< 1.0 month` | `CRITICAL` | `60%` | `40%` | `██████░░░░` Emerg / Goals |
   | `1.0 – 2.9 months` | `BUILDING` | `35%` | `65%` | `███▌░░░░░░` Emerg / Goals |
   | `3.0 – 5.9 months` | `HEALTHY` | `15%` | `85%` | `█▌░░░░░░░░` Emerg / Goals |
   | `≥ 6.0 months` | `STRONG` | `0%` | `100%` | `░░░░░░░░░░` All to Goals |

```text
Emergency Reserve vs. Goals Share by Runway Coverage

< 1.0 mo  [CRITICAL]  Emerg: ████████████ 60%  |  Goals: ████████     40%
1.0-2.9m  [BUILDING]  Emerg: ███████      35%  |  Goals: █████████████ 65%
3.0-5.9m  [HEALTHY]   Emerg: ███          15%  |  Goals: █████████████████ 85%
>= 6.0 m  [STRONG]    Emerg:               0%  |  Goals: ████████████████████ 100%
```

5. **Multi-Goal Portfolio Allocator, Catch-Up Cap & Sinking Fund**
   - Allocates one shared $T_{\text{affordable}}$ across all active goals via **Priority Waterfall** (`priorityFill()`) and **Urgency × Priority Weighted Split** using consistent half-even rounding so Dashboard, Goals, and Analytics agree to the single paise.
   - `computeCatchUpPlan()` caps missed-day target jumps at **`1.20×`** affordable daily pace and computes minimum extension days $\Delta D = \lceil R / T_{\text{affordable}} \rceil - D_{\text{rem}}$.
   - `projectSinkingFundTarget()` (planning-only; nominal ledger untouched) models inflation-adjusted target $G_{\text{real}} = G(1+i)^{D/365}$ and daily compound deposit $P = \frac{G_{\text{real}} \cdot r_d}{(1+r_d)^D - 1}$.
6. **Receivables Arithmetic**
   $$\text{Outstanding} = O + D - P - A \ge 0 \quad (\text{rejects } P + A > O + D)$$

---

## Security, Privacy & Governance

```mermaid
sequenceDiagram
    actor U as Customer
    participant API as Commitments and Admin API
    participant A1 as Admin 1 - MFA
    participant A2 as Admin 2 - Distinct
    participant DB as PostgreSQL RLS and Audit

    U->>API: POST PREVIEW_UNLOCK (non-mutating impact)
    API-->>U: Revised daily target and cooling-off duration
    U->>API: Submit unlock request
    API->>DB: Compute IST holiday SLA (1d / 3d) and INSERT request
    A1->>API: Approve Step 1
    API->>DB: INSERT withdrawal_approvals for A1, status DUAL_APPROVAL_PENDING
    A2->>API: Approve Step 2 (must differ from A1 and Customer)
    API->>DB: Unique constraint, Balanced Journal and SHA-256 v2 Audit
    API-->>U: Status COMPLETED (Simulated in Model A)
```

| Control | Implementation |
| :--- | :--- |
| **Password Hashing** | Argon2id (`@node-rs/argon2`, `64 MiB` memory, `timeCost: 3`, `parallelism: 1`) |
| **OTP Proof Envelopes** | HMAC-SHA256 signed tokens (`otpEnvelope.ts`); **fails closed** in `PRODUCTION` if secret missing or `< 16` chars |
| **Session Cookies** | Isolated `ss_customer_session` (`SameSite=Lax`) & `ss_admin_session` (`SameSite=Strict`), `HttpOnly`, `secure` default `true` in production (configurable via `COOKIE_SECURE`) |
| **Tenant Isolation** | PostgreSQL `SET LOCAL ROLE app_user` + `FORCE ROW LEVEL SECURITY` bound to transaction-local `app.user_id` |
| **Tamper-Evident Audit Chain** | Append-only `audit_logs` trigger (`block_audit_mutation()`) + canonical sorted-key JSON **SHA-256 v2** payload-and-link verification (`verifyAuditHashChain()`) |
| **Ledger Immutability** | `post_ledger_journal()` enforces `DEBIT === CREDIT`; triggers block `UPDATE`/`DELETE` on posted journals and postings |
| **Admin Seat Cap & Dual Control** | `pg_advisory_xact_lock(740027)` caps active seats at `7`; unique constraint enforces two distinct approvers on protected unlocks |
| **TOTP Helper** | Pure Node `crypto` **RFC 6238** 6-digit TOTP generator/verifier (`src/infrastructure/security/totp.ts`) |
| **UIDAI & DPDP Controls** | Blocks raw 12-digit Aadhaar strings (`+91` mobile safe) + Verhoeff checksum helper (`isValidVerhoeffAadhaar()`); DPDP consents/rights; guardian-only minor reminders |
| **AI Safety Boundary** | Read-only context, prompt-injection & mutation blocking, output sanitization, PostgreSQL numerical citations, SHA-256 prompt/response hashing |

---

## Database Schema Summary

The schema comprises **52 tables** across 7 sequential migrations in [`db/migrations/`](db/migrations/) (plus runtime `schema_migrations`):

1. `001_initial_schema.sql` — Identity, cashflow, goals/categories, double-entry ledger, commitments, receivables, governance, audit, outbox, DPDP, AI logs, exports
2. `002_triggers_and_rls.sql` — 7-seat lock trigger, recursive cycle guard, balanced posting & immutability triggers, append-only audit trigger, `app_user` role & `FORCE RLS`
3. `003_user_driven_onboarding_and_periods.sql` — User-driven onboarding state and period frequency fields
4. `004_firebase_phone_and_email_otp.sql` — 6-digit Email OTP challenge tables and verification state
5. `005_zero_cost_phone_verification_status.sql` — Phone verification status tracking
6. `006_permanent_email_immutability.sql` — Database-enforced permanent email immutability
7. `007_admin_self_registration_and_deletion.sql` — Admin self-registration and permanent account deletion

---

## API Reference (39 Routes)

All endpoints reside under `/api/v1/*`, validate payloads with **Zod**, and return `{ success: true, data }` or `{ success: false, error }`. The live **OpenAPI `3.1.0`** specification is served at `GET /api/v1/openapi`.

<details>
<summary><strong>Customer Auth & OTP (7 routes)</strong></summary>

| Route | Methods | Auth | Purpose |
| :--- | :--- | :--- | :--- |
| `/api/v1/auth/register` | `POST` | Public | Register customer with verified Email OTP proof, Argon2id hash & `SS-*` code |
| `/api/v1/auth/login` | `POST`, `DELETE` | Public | Sign in (`ss_customer_session`) or sign out / revoke session |
| `/api/v1/auth/email-otp/send` | `POST` | Public / Customer* | Send 6-digit Email OTP via SMTP (*`EMAIL_VERIFY` requires customer auth) |
| `/api/v1/auth/email-otp/verify` | `POST` | Public / Customer | Verify Email OTP and return signed HMAC proof envelope |
| `/api/v1/auth/otp` | `GET`, `POST`, `DELETE` | Customer | Active sessions, purpose-bound OTP challenges & session revocation |
| `/api/v1/auth/verification-status` | `GET` | Public | Non-sensitive email/phone verification flags |
| `/api/v1/auth/delivery-health` | `GET` | Public | SMTP Email OTP configuration health check |

</details>

<details>
<summary><strong>Goals, Categories & Calendar (7 routes)</strong></summary>

| Route | Methods | Auth | Purpose |
| :--- | :--- | :--- | :--- |
| `/api/v1/goals` | `GET`, `POST` | Customer | List goals + shared portfolio allocation; create goal (idempotent) |
| `/api/v1/goals/[id]` | `GET`, `POST` | Customer | Detail, tree, schedule, catch-up, streaks, sinking fund & lifecycle actions |
| `/api/v1/goals/[id]/categories` | `GET`, `POST`, `PATCH` | Customer | Recursive category CRUD with cycle prevention |
| `/api/v1/goals/[id]/allocations` | `POST` | Customer | Leaf-only category allocations & validation |
| `/api/v1/goals/[id]/participants` | `GET`, `POST`, `DELETE` | Customer | Manage goal participant labels |
| `/api/v1/goals/[id]/calendar` | `GET`, `POST`, `PATCH` | Customer | Daily savings calendar entries & statuses |
| `/api/v1/goals/[id]/what-if` | `POST` | Customer | Non-mutating reality check, recovery & sinking-fund simulator |

</details>

<details>
<summary><strong>Cashflow, Reserves, Ledger & Planning (7 routes)</strong></summary>

| Route | Methods | Auth | Purpose |
| :--- | :--- | :--- | :--- |
| `/api/v1/income` | `GET`, `POST` | Customer | Windowed income, normalized expenses, `I_safe`, dynamic rate & CRUD |
| `/api/v1/planning/insights` | `GET`, `POST` | Customer | Insights bundle (`GET`); `SINKING_FUND` & `UPI_LINK` builder (`POST`) |
| `/api/v1/deposits` | `GET`, `POST` | Customer | Deposit intents via custody adapter |
| `/api/v1/emergency` | `GET`, `POST` | Customer | Isolated emergency pockets, repeated deposits & instant withdrawals |
| `/api/v1/commitments` | `GET`, `POST` | Customer | Locked commitments, impact preview, IST SLA unlocks & bill instructions |
| `/api/v1/receivables` | `GET`, `POST` | Customer | `REC-*` accounts, installments ($O+D-P-A$) & guardian-safe reminders |
| `/api/v1/ledger` | `GET` | Customer | Immutable double-entry journals & six separated balances |

</details>

<details>
<summary><strong>Profile, AI, Reports, Integrations & System (12 routes)</strong></summary>

| Route | Methods | Auth | Purpose |
| :--- | :--- | :--- | :--- |
| `/api/v1/onboarding` | `GET`, `PATCH`, `POST` | Customer | Guided onboarding progress |
| `/api/v1/profile/me` | `GET`, `PATCH`, `POST` | Customer | Profile, KYC history, security activity log & tokenized KYC submission |
| `/api/v1/integrations/aa` | `GET`, `POST` | Customer | Setu AA sandbox consents & read-only bank observations |
| `/api/v1/portal-extras` | `GET`, `POST` | Customer | Notifications, support tickets, DPDP consents & rights requests |
| `/api/v1/reports/exports` | `GET`, `POST` | Customer | List & generate XLSX, CSV, or PDF exports |
| `/api/v1/reports/exports/[id]/download` | `GET` | Customer | Download owner-scoped exported statement |
| `/api/v1/ai/explanations` | `GET`, `POST` | Customer | Read-only grounded explanations & provenance audit history |
| `/api/v1/chatbot` | `GET`, `POST` | Public | Multilingual support chatbot with KB grounding & guards |
| `/api/v1/webhooks/financial/[provider]` | `POST` | Webhook | Signature-verified, deduplicated provider webhook receiver |
| `/api/v1/demo/public-preview` | `GET` | Public | Non-sensitive staging preview metrics (disabled in production) |
| `/api/v1/health` | `GET` | Public | DB readiness, custody mode, admin seats & SHA-256 v2 audit chain check |
| `/api/v1/openapi` | `GET` | Public | OpenAPI `3.1.0` contract JSON |

</details>

<details>
<summary><strong>Isolated Admin Governance Plane (6 routes)</strong></summary>

| Route | Methods | Auth | Purpose |
| :--- | :--- | :--- | :--- |
| `/api/v1/admin/register` | `GET`, `POST` | Public | Check open seats (`≤ 7`) & register admin with Email OTP + masked ID |
| `/api/v1/admin/auth` | `GET`, `POST`, `DELETE` | Admin / Login | Admin MFA login & isolated `ss_admin_session` management |
| `/api/v1/admin/account` | `GET`, `PATCH`, `DELETE` | Admin | Profile update or permanent account deletion (frees seat) |
| `/api/v1/admin/overview` | `GET`, `POST` | Admin | KYC review, reconciliation mismatches & support queues |
| `/api/v1/admin/governance` | `GET`, `POST` | Admin | 7-seat management, RBAC roles & audit-chain verification |
| `/api/v1/admin/withdrawals` | `GET`, `POST` | Admin | Distinct dual-control approval queue for locked commitment unlocks |

</details>

---

## App Screens (20 Routes)

```mermaid
flowchart TD
    HOME["Overview & Sandbox<br/>/"] --> LOGIN["Sign In<br/>/auth/login"]
    HOME --> REG["Create Account + Email OTP<br/>/auth/register"]
    HOME --> ADMLOG["Isolated Admin Sign-In<br/>/admin"]

    REG --> ONB["Guided Onboarding<br/>/app/onboarding"] --> DASH["Dashboard<br/>/app/dashboard"]
    LOGIN --> DASH

    DASH --> G["Goals<br/>/app/goals"] --> GD["Goal Detail & Calendar<br/>/app/goals/:id"]
    DASH --> INC["Income & CSV<br/>/app/income"]
    DASH --> EMG["Emergency & Runway<br/>/app/emergency"]
    DASH --> COM["Commitments<br/>/app/commitments"]
    DASH --> REC["Money to Collect<br/>/app/receivables"]
    DASH --> ANA["Analytics & UPI<br/>/app/analytics"]
    DASH --> REP["Reports & Ledger<br/>/app/reports"]
    DASH --> AI["Read-Only AI<br/>/app/ai"]
    DASH --> OPS["Notifications - Support<br/>Privacy - Settings"]

    ADMLOG --> ADMDASH["Admin Governance Console<br/>/admin/dashboard"]
```

| Plane | Routes |
| :--- | :--- |
| **Public Overview (1)** | `/` (Editorial overview, persona switcher & interactive 70% surplus sandbox) |
| **Authentication (2)** | `/auth/login` · `/auth/register` |
| **Customer Workspace (15)** | `/app/onboarding` · `/app/dashboard` · `/app/income` · `/app/goals` · `/app/goals/[id]` · `/app/emergency` · `/app/commitments` · `/app/receivables` · `/app/analytics` · `/app/reports` · `/app/ai` · `/app/notifications` · `/app/support` · `/app/privacy` · `/app/settings` |
| **Admin Governance (2)** | `/admin` · `/admin/dashboard` |

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Framework & Language** | Next.js `^16.5.1` (App Router, Webpack bundler), React `^19.2.4`, TypeScript `^5.9.3` |
| **Styling & Visuals** | Tailwind CSS `^4.3.5`, GSAP `^3.15.1`, Lucide Icons `^1.91.0`, Rive `^4.43.0`, Recharts `^3.11.3`, Three.js `^0.187.0`, `@react-three/fiber` `^9.8.2` |
| **State & Forms** | `@tanstack/react-query` `^5.90.0`, `zustand` `^5.0.11`, `react-hook-form` `^7.71.1`, Zod `^4.6.7` |
| **Database** | PostgreSQL (`pg` `^8.16.3`) & embedded `@electric-sql/pglite` `^0.6.3` |
| **Security & Email** | `@node-rs/argon2` `^2.2.2`, Node `crypto`, `nodemailer` `^10.6.7` |
| **AI & Exports** | `@google/genai` `^3.9.0`, `exceljs` `^4.4.0`, `pdf-lib` `^1.17.1` |
| **Testing** | Vitest `^5.1.2`, `fast-check` `^4.11.0`, `@playwright/test` `^1.66.0` |

---

## Project Structure

```text
├── db/migrations/          # 7 sequential PostgreSQL DDL, trigger & FORCE RLS migrations
├── docs/                   # Architecture, API, DB, security, QA & OTP reports
├── public/                 # PWA icons, studio textures & service worker (sw.js)
├── scripts/                # Database migrate & staging seed script
├── src/
│   ├── app/                # Next.js App Router screens & 39 /api/v1/* handlers
│   ├── chatbot/            # Route-aware KB, safety guards & Gemini client
│   ├── components/         # UI shell, planning insights, CSV import, charts & 3D
│   ├── contracts/          # Shared Zod & API envelope contracts
│   ├── domain/             # Pure BigInt engines (money, goals, affordability, ledger, etc.)
│   ├── i18n/               # en / bn / hi localization dictionaries
│   ├── infrastructure/     # DB client, cashflow queries, ledger, auth & security (audit, TOTP)
│   ├── integrations/       # Custody, Setu AA sandbox, tokenized KYC, Gemini & OTP adapters
│   ├── lib/                # Graphics capabilities & onboarding draft helpers
│   └── styles/             # Botanical design system tokens (tokens.css)
└── tests/                  # Unit, fast-check property, PostgreSQL integration & Playwright E2E
```

---

## Local Setup & Quickstart

### Prerequisites
- **Node.js `20+`** (verified on `v24.18.0` / npm `11.16.0`)
- No external PostgreSQL daemon required locally (uses embedded `@electric-sql/pglite` automatically when `DATABASE_URL` is unset).

### 1. Install Dependencies & Configure Environment
```bash
npm install
cp .env.example .env.local
```
> **Never commit `.env.local` or real API keys / SMTP passwords.**

### 2. Migrate, Seed & Verify
```bash
npm run db:migrate      # Applies migrations 001–007 + seeds staging personas
npm run typecheck       # tsc --noEmit
```

### 3. Run Locally
```bash
# Development mode (hot reload)
npm run dev             # Uses next dev --webpack (Windows/OneDrive safe)

# Or production mode
npm run build           # Uses next build --webpack
npm run start           # Serves at http://localhost:3000
```

> **Windows & OneDrive Tips**
> - Both `npm run dev` and `npm run build` use `--webpack` to avoid Next.js 16 Turbopack NTFS junction errors (`os error 5`) inside OneDrive folders (`dev:turbopack` and `build:turbopack` remain available outside OneDrive).
> - To prevent OneDrive sync conflicts on embedded PostgreSQL files, set `SURE_SAVINGS_PG_DIR` to a local non-OneDrive path (e.g., `C:\Users\<you>\.suresavings-pg`).
> - When running `npm run start` (`NODE_ENV=production`), auth cookies set `Secure=true`: use **`http://localhost:3000`** (or set `COOKIE_SECURE=false` for local HTTP testing on `127.0.0.1` / LAN IP).

---

## Environment Variables

Copy [`.env.example`](.env.example) to `.env.local` and configure only what you need:

| Variable | Required | Description |
| :--- | :---: | :--- |
| `DATABASE_URL` | Prod | Managed PostgreSQL connection string (`pg.Pool`). Omit locally to use embedded PGlite. |
| `SURE_SAVINGS_PG_DIR` | Optional | Custom local directory for embedded PGlite data (defaults to `.data/suresavings-pg`). |
| `SURE_SAVINGS_ENV` | Optional | `DEVELOPMENT`, `STAGING` (default), or `PRODUCTION` (forces `TrackingOnlyProvider`, disables demo seed & fails closed on missing OTP secret). |
| `DISABLE_DEMO_SEED` | Optional | Set `true` to prevent staging demo fixtures from seeding. |
| `SESSION_SECRET` / `OTP_HMAC_SECRET` | Prod | Min 16-char secret for HMAC-SHA256 OTP proof envelopes (required in `PRODUCTION`). |
| `COOKIE_SECURE` | Optional | Override cookie `Secure` flag (`false` for local plain-HTTP non-`localhost` testing). |
| `GEMINI_API_KEY` | Optional | Backend-only Google Gemini API key (falls back to `DETERMINISTIC_FALLBACK` when absent). |
| `GEMINI_MODEL` / `GEMINI_FALLBACK_MODELS` | Optional | Primary and fallback Gemini model names. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Optional | Nodemailer SMTP settings for live 6-digit Email OTP delivery. |
| `EMAIL_OTP_TTL_SECONDS` / `EMAIL_OTP_MAX_ATTEMPTS` / `EMAIL_OTP_RESEND_COOLDOWN_SECONDS` | Optional | OTP expiry (`300`), max wrong attempts (`5`), and resend cooldown (`60`). |

---

## Staging Demo Credentials (Non-Production Only)

Seeded automatically only when `SURE_SAVINGS_ENV !== "PRODUCTION"` and `DISABLE_DEMO_SEED !== "true"` (see [`docs/DEPLOYMENT_GUIDE.md`](docs/DEPLOYMENT_GUIDE.md)):

- **Customer Demo Accounts** *(Password: `SureSave@2026`)*
  - `rohan.delivery@demo.suresavings.in` (`SS-0000000001` — Delivery Partner, ₹12,000/mo, ₹900 goal)
  - `ananya.gig@demo.suresavings.in` (`SS-0000000002` — Part-Time Gig Worker, ₹14,200/mo, ₹1,200 goal)
  - `arjun.family@demo.suresavings.in` (`SS-0000000003` — Family Planner, ₹25,000 goal & tuition receivables)
- **Admin Governance Accounts** *(Password: `AdminVault@2026`, staging MFA: `246810`)*
  - `superadmin@suresavings.in` (`ADM-001` — `SUPER_ADMIN`)
  - `approver1@suresavings.in` (`ADM-002` — `FINANCIAL_APPROVER`, `OPERATIONS_REVIEWER`)
  - `approver2@suresavings.in` (`ADM-003` — `FINANCIAL_APPROVER`)
  - `kyc.ops@suresavings.in` (`ADM-004` — `KYC_REVIEWER`, `SUPPORT_AGENT`, `OPERATIONS_REVIEWER`)

---

## PWA & Offline Behavior

- **Installable Standalone App**: Configured via [`src/app/manifest.ts`](src/app/manifest.ts) (`display: "standalone"`, `start_url: "/"`, `theme_color: "#292f21"`, `180×180`, `192×192`, `512×512` icons).
- **Partial Offline Caching**: [`public/sw.js`](public/sw.js) caches immutable `/_next/static/` bundles and icons cache-first, uses Network-First for screen navigations, and **bypasses `/api/`** completely so ledger and financial data are never served stale offline.

---

## Testing & Verification

```bash
npm run typecheck       # Strict TypeScript check (tsc --noEmit)
npm test                # Vitest unit, property-based (fast-check) & PostgreSQL integration suites
npm run test:e2e        # Playwright end-to-end tests (uses port 3100)
```

| Test Suite | Coverage |
| :--- | :--- |
| `tests/unit/domain.test.ts` | Banker's rounding, remainder sums, cycle guard, affordability, priority fill, commitments & receivables (`13` tests) |
| `tests/unit/improvements.test.ts` | Period normalization, $I_{\text{safe}}$, dynamic rate, portfolio allocator, catch-up cap, sinking fund, streaks, `assertSixBalanceSeparation`, Verhoeff + `+91`, `upi://pay`, IST holidays, RFC 6238 TOTP, SHA-256 v2 audit verification (`12` tests) |
| `tests/unit/otp-verification.test.ts` | Indian phone normalization, email validation & OTP verification (`4` tests) |
| `tests/unit/chatbot.test.ts` | Route-aware KB, confidentiality/injection guards, output sanitizer, `en`/`bn`/`hi` detection & fallback (`8` tests; live Gemini test requires outbound internet) |
| `tests/property/invariants.test.ts` | `14,000` randomized `fast-check` runs across remainder sums, receivables, targets, ceilings, priority fill & ledger balance (`6` properties) |
| `tests/integration/postgres-invariants.test.ts` | 7-seat advisory lock, cycle trigger, ledger balance/immutability, `FORCE RLS`, append-only audit, webhook dedup, idempotency & dual-approval constraint (`8` tests) |
| `tests/integration/user-driven-flows.test.ts` | Provenance separation, posted immutability & UIDAI raw-Aadhaar block (`7` tests) |
| `tests/integration/firebase-email-otp.test.ts` | Email OTP lifecycle, locking, cooldown, expiry, replay & exclusive registration (`2` tests) |
| `tests/integration/admin-registration-and-deletion.test.ts` | Admin registration, email immutability, 7-seat cap & permanent account deletion (`1` test) |

**Live Sanity Checks**:
- `GET http://localhost:3000/api/v1/health` confirms DB readiness, custody mode, seat count, and `auditChain.valid: true`.
- `GET http://localhost:3000/api/v1/openapi` returns the OpenAPI `3.1.0` contract.

---

## Documentation Index

| Document | Topic |
| :--- | :--- |
| [`docs/ARCHITECTURE_DECISIONS.md`](docs/ARCHITECTURE_DECISIONS.md) | Core architecture decision records (ADRs) |
| [`docs/DATABASE_IMPLEMENTATION.md`](docs/DATABASE_IMPLEMENTATION.md) | Schema, triggers, ledger books & `FORCE RLS` |
| [`docs/API_IMPLEMENTATION.md`](docs/API_IMPLEMENTATION.md) | REST API design & contract summary |
| [`docs/SECURITY_REVIEW.md`](docs/SECURITY_REVIEW.md) | Threat model, controls & security posture |
| [`docs/DEPLOYMENT_GUIDE.md`](docs/DEPLOYMENT_GUIDE.md) | Staging credentials, DB modes & production gates |
| [`docs/DESIGN_SYSTEM.md`](docs/DESIGN_SYSTEM.md) | Botanical tokens, typography & layout rules |
| [`docs/QA_TEST_REPORT.md`](docs/QA_TEST_REPORT.md) | QA verification matrix & invariants |
| [`docs/chatbot/CHATBOT_IMPLEMENTATION_REPORT.md`](docs/chatbot/CHATBOT_IMPLEMENTATION_REPORT.md) | Multilingual Gemini assistant & safety guards |

---

## Roadmap

Strictly unbuilt future enhancements:
- [ ] **Native Mobile Store Packaging**: Capacitor / TWA wrappers for signed Android (`.apk`/`.aab`) and iOS (`.ipa`) builds with Keychain/Keystore storage, biometrics, and FCM/APNs push notifications.
- [ ] **Model B Regulated Custody**: RBI-regulated partner onboarding behind `IFinancialCustodyProvider`, live UPI autopay mandates, and production bill-release execution.
- [ ] **Production External Gateways**: Live Setu AA FIU credentials and DigiLocker / e-KYC callbacks.
- [ ] **Admin TOTP Enrollment UI & WebAuthn**: Persistent encrypted secret storage, QR setup UI, and FIDO2 passkeys (building on `src/infrastructure/security/totp.ts`).
- [ ] **Offline-First Sync Queue**: Encrypted `IndexedDB` mutation queue with idempotent conflict-resolving sync.
- [ ] **Regional Holidays & Full Localization**: State-wise RBI bank holiday calendars, one-click extension buttons in the Portfolio Allocator, full `bn`/`hi` inner-form translations on `/app/settings`, and physical-handset field studies.

---

## Security & Contributing

- **Do not** commit `.env.local`, real API keys, SMTP credentials, or `.data/` database snapshots.
- **Do not** open pull requests that disable `FORCE ROW LEVEL SECURITY`, weaken `BigInt` paise arithmetic, bypass raw-Aadhaar blocks, or remove audit-chain triggers.
- Before submitting changes, run `npm run typecheck`, `npm test`, and `npm run build`.
