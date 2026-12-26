import { NextResponse } from "next/server";

/**
 * Section 6.1: OpenAPI 3.1 Contract Document for SURE SAVINGS REST API (/api/v1/*)
 */
export async function GET() {
  const spec = {
    openapi: "3.1.0",
    info: {
      title: "SURE SAVINGS — Smart Income Buffer REST API",
      version: "1.0.0",
      description:
        "Model A Tracking + Setu AA Sandbox + Simulated Custody API contract with integer-paise string serialization, isolated Customer/Admin cookie audiences, idempotency keys, and PostgreSQL double-entry ledger invariants.",
    },
    servers: [{ url: "/api/v1", description: "Versioned API v1 Root" }],
    components: {
      securitySchemes: {
        customerCookieAuth: {
          type: "apiKey",
          in: "cookie",
          name: "ss_customer_session",
          description: "Isolated customer HTTP-only session cookie",
        },
        adminCookieAuth: {
          type: "apiKey",
          in: "cookie",
          name: "ss_admin_session",
          description: "Isolated administrative HTTP-only session cookie with MFA assertion",
        },
      },
      schemas: {
        PaiseString: {
          type: "string",
          pattern: "^[0-9]+$",
          description: "Non-negative integer paise serialized as decimal string (ADR-05)",
        },
      },
    },
    paths: {
      "/health": { get: { summary: "Service, PostgreSQL, and audit-chain health readiness" } },
      "/demo/public-preview": {
        get: { summary: "Explicitly labeled STAGING demonstration balances & featured goal preview" },
      },
      "/auth/register": { post: { summary: "M-01 Customer registration & SS-* code issuance" } },
      "/auth/login": {
        post: { summary: "M-02 Customer Argon2id password login (sets ss_customer_session)" },
        delete: { summary: "Revoke current customer session" },
      },
      "/auth/otp": {
        get: { summary: "List active customer sessions (M-02)" },
        post: { summary: "Issue or verify purpose-bound single-use OTP challenge" },
        delete: { summary: "Revoke a specific customer session by sessionId" },
      },
      "/profile/me": {
        get: { summary: "M-03 Customer profile, masked contacts, and KYC history" },
        patch: { summary: "Update customer profile or EN/BN/HI language preference" },
        post: { summary: "M-04 Initiate tokenized KYC session (zero raw Aadhaar) or legal name request" },
      },
      "/kyc/document": {
        get: { summary: "Always returns 403 — PAN Card & Identity Card proofs are restricted exclusively to the Admin KYC Verification Queue" },
        post: { summary: "Upload BOTH required PAN Card + Identity Card (JPEG/PNG/WebP/PDF, max 5 MB each), encrypted AES-256-GCM at rest" },
      },
      "/goals": {
        get: { summary: "M-06 List customer goals with dynamic target & 70% surplus metrics" },
        post: { summary: "Create customer-defined goal & optional initial recursive categories" },
      },
      "/goals/{id}": {
        get: { summary: "Inspect goal details, balance provenance, and state" },
        patch: { summary: "Activate, pause, resume, extend, archive, or adjust target" },
      },
      "/goals/{id}/categories": {
        get: { summary: "M-07 Fetch recursive category tree" },
        post: { summary: "Add, rename, reorder, or archive dynamic customer categories (cycle-checked)" },
      },
      "/goals/{id}/allocations": {
        get: { summary: "Validate leaf-only allocations against goal target" },
        post: { summary: "M-08 Save versioned category allocations" },
      },
      "/goals/{id}/calendar": {
        get: { summary: "M-10 Fetch daily calendar entries for goal" },
        post: { summary: "Record SELF_REPORTED daily entry and recalculate dynamic target" },
      },
      "/goals/{id}/what-if": {
        post: { summary: "ADV-03/04 Non-mutating affordability, 70% ceiling & reality-check simulation" },
      },
      "/deposits": {
        post: { summary: "M-13 Create tracked/simulated deposit intent (Model A guarded)" },
      },
      "/webhooks/financial/{provider}": {
        post: { summary: "Idempotent signed/sandbox webhook processor writing balanced ledger journals" },
      },
      "/ledger": {
        get: { summary: "M-17 Six separate balance categories & immutable double-entry journals" },
      },
      "/emergency": {
        get: { summary: "M-11 Time-locked emergency deposits, maturity status & withdrawal requests" },
        post: { summary: "Create locked deposit, withdraw after maturity, or request Admin early approval" },
      },
      "/emergency/receipt-pdf": {
        get: { summary: "Download Emergency Fund deposit/withdrawal PDF payslip with Admin decision" },
      },
      "/receivables": {
        get: { summary: "M-15/16 Money to Collect continuous recurring ledger, previous/upcoming cycles & reminders" },
        post: { summary: "Create REC-* payer/schedule, YES (spawns next cycle), NO (carries overdue forward), one-time completion" },
      },
      "/receivables/report-pdf": {
        post: { summary: "Export selected student/payer IDs statement as paginated PDF" },
      },
      "/reports/exports": {
        get: { summary: "M-24 List generated CSV/XLSX/PDF export jobs" },
        post: { summary: "Generate formula-neutral CSV, XLSX, or PDF report from PostgreSQL records" },
      },
      "/reports/exports/{id}/download": {
        get: { summary: "Owner-bound artifact download" },
      },
      "/ai/explanations": {
        get: { summary: "M-23 Audit list of prior AI explanations" },
        post: { summary: "Read-only Gemini explanation gateway with prompt-injection & numeric verification" },
      },
      "/integrations/aa": {
        get: { summary: "Setu Account Aggregator sandbox consents & observational snapshots" },
        post: { summary: "Initiate consent, fetch FIP sandbox observation, or revoke AA consent" },
      },
      "/portal-extras": {
        get: { summary: "M-21/25/27 Notifications, support tickets, DPDP consents & rights requests" },
        post: { summary: "Mark notification read, open support ticket, toggle consent, or log DPDP request" },
      },
      "/admin/auth": {
        get: { summary: "M-19 Current isolated admin session & RBAC roles" },
        post: { summary: "Admin Argon2id + MFA sign-in (sets isolated ss_admin_session cookie)" },
        delete: { summary: "Revoke admin session" },
      },
      "/admin/overview": {
        get: { summary: "Admin KPIs, masked customer search, KYC cases, reconciliation, tickets & SHA-256 audit chain" },
        post: { summary: "KYC decision (grants/revokes ✓ Verified badge + in-app notification), reconciliation resolve, support resolve, or worker run" },
      },
      "/admin/kyc/document/{caseId}": {
        get: { summary: "Admin-only (SUPER_ADMIN/KYC_REVIEWER) decrypted inline stream (?slot=PAN_CARD|IDENTITY_CARD) with no-store headers & SHA-256 view audit" },
      },
      "/admin/withdrawals": {
        get: { summary: "Protected commitment withdrawal queue" },
        post: { summary: "M-20 Dual-person FIRST_APPROVAL / SECOND_APPROVAL / REJECT (distinct active approver enforced)" },
      },
      "/admin/governance": {
        get: { summary: "M-19 Super Admin 7-seat capacity & role assignments" },
        post: { summary: "Provision/activate/suspend admin seat (enforces PostgreSQL 7-active-seat trigger)" },
      },
    },
  };

  return NextResponse.json(spec);
}
