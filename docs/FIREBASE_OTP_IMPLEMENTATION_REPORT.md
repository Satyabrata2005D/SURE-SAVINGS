# SURE SAVINGS — Firebase Phone OTP + Backend 6-Digit Email OTP Implementation Report

**Project:** SURE SAVINGS (Smart Income Buffer)  
**Firebase Project:** `sure-savings-2005` (`sure-savings-2005.firebaseapp.com`)  
**Scope:** End-to-end production-oriented Indian (`+91`) Firebase Phone Authentication + Backend-Generated 6-Digit Email OTP integrated into Customer Registration (`POST /api/v1/auth/register`), PostgreSQL Schema, Auth APIs, and Verification UI.

---

## 1. Dependencies Installed

Installed via `npm install`:
- `firebase` (`12.x`) — Official modular client SDK (`firebase/app`, `firebase/auth`, `firebase/analytics`)
- `firebase-admin` — Backend Firebase ID token signature/claim verifier (`firebase-admin/app`, `firebase-admin/auth`)
- `nodemailer` — Configurable server-side SMTP transactional delivery adapter
- `@types/nodemailer` (devDependency) — TypeScript typings

Updated `next.config.ts` `serverExternalPackages` with `"firebase-admin"` and `"nodemailer"`.

---

## 2. Files Created & Modified

### New Files
- `src/lib/firebase/firebase-client.ts` — Validates `NEXT_PUBLIC_FIREBASE_*` at runtime, initializes singleton Firebase App & Auth client, initializes optional browser analytics safely.
- `src/infrastructure/auth/phone.ts` — Shared pure Indian (`+91`) mobile E.164 normalization (`normalizeIndianPhoneE164`) and email normalization (`normalizeEmailAddress`).
- `src/infrastructure/auth/firebaseAdmin.ts` — Singleton Firebase Admin SDK initializer supporting `FIREBASE_SERVICE_ACCOUNT_JSON` or `FIREBASE_PROJECT_ID` + `FIREBASE_CLIENT_EMAIL` + `FIREBASE_PRIVATE_KEY` (with project-only fallback verification and `checkRevoked` when service account cert is provided); enforces `sign_in_provider === "phone"`, `aud`/`iss`, and Indian `+91` phone claims.
- `src/infrastructure/auth/emailOtpService.ts` — Cryptographically random 6-digit OTP generator, keyed HMAC-SHA256 digest storage (`OTP_HMAC_SECRET`), 5-minute TTL (`EMAIL_OTP_TTL_SECONDS=300`), max 5 verification attempts (`EMAIL_OTP_MAX_ATTEMPTS=5`), 60-second resend cooldown (`EMAIL_OTP_RESEND_COOLDOWN_SECONDS=60`), automatic revocation of prior unconsumed OTPs on resend, persistent PostgreSQL rate limiting by normalized target, IP hash, and session hint, and single-use proof issuance.
- `src/infrastructure/auth/verificationProofs.ts` — Shared helper managing single-use `verification_proofs` tokens & HttpOnly cookies (`ss_reg_email_proof`, `ss_reg_phone_proof`), Firebase Phone linking for authenticated accounts, and atomic dual-proof consumption during registration.
- `src/infrastructure/notifications/emailAdapter.ts` — Configurable Nodemailer SMTP email delivery adapter (`SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`) plus isolated `NODE_ENV=test` JSON transport capture hook.
- `src/components/auth/SixDigitOtpInput.tsx` — Accessible 6-box numeric OTP input component supporting auto-focus advance, Backspace, ArrowLeft/ArrowRight navigation, and 6-digit clipboard paste in official SURE SAVINGS design tokens.
- `src/app/api/v1/auth/email-otp/send/route.ts` — `POST /api/v1/auth/email-otp/send`
- `src/app/api/v1/auth/email-otp/verify/route.ts` — `POST /api/v1/auth/email-otp/verify`
- `src/app/api/v1/auth/phone-otp/verify/route.ts` — `POST /api/v1/auth/phone-otp/verify`
- `src/app/api/v1/auth/verification-status/route.ts` — `GET /api/v1/auth/verification-status`
- `db/migrations/004_firebase_phone_and_email_otp.sql` — PostgreSQL schema migration
- `tests/unit/otp-verification.test.ts` — Unit tests for Indian phone normalization, email validation, HMAC binding, and malformed Firebase token rejection.
- `tests/integration/firebase-email-otp.test.ts` — Full PostgreSQL + Route Handler integration test suite covering Cases 4–18.

### Modified Files
- `src/app/api/v1/auth/register/route.ts` — Strictly enforces verified Indian (`+91`) phone + verified email + server-side dual single-use proofs (`VERIFICATION_INCOMPLETE` HTTP `422` when missing); persists `firebase_uid`, `phone_verified_at`, `email_verified_at`, `phone_verification_provider`, and `email_verification_provider`.
- `src/app/api/v1/auth/otp/route.ts` — Disabled legacy `SEND_REGISTER_OTP` / `VERIFY_REGISTER_OTP` demo shortcuts so registration cannot bypass Firebase + Email OTP verification.
- `src/app/auth/register/page.tsx` — Integrated official India (`🇮🇳 +91`) Firebase `RecaptchaVerifier` (invisible with visible fallback) + `signInWithPhoneNumber` + `SixDigitOtpInput` + Backend 6-digit Email OTP UI + countdown timers + Dual Verification Gate before account creation.
- `src/contracts/api.ts` — Added `OTP_ATTEMPTS_EXCEEDED`, `VERIFICATION_INCOMPLETE`, and `FIREBASE_UID_CONFLICT` API error codes.
- `src/infrastructure/db/client.ts` — Registered `004_firebase_phone_and_email_otp.sql` in `applyMigrations`.
- `src/chatbot/knowledge/index.ts` — Updated customer-facing registration guide to reflect dual Email OTP and Indian (`+91`) SMS OTP verification.
- `tests/e2e/user-driven.spec.ts` — Updated Playwright E2E checks for the Dual Verification Gate UI, API enforcement, and authenticated onboarding workspace.
- `next.config.ts`, `.env.example`, `.env.local` (gitignored).

---

## 3. Database Migration Details (`db/migrations/004_firebase_phone_and_email_otp.sql`)

- Extended `users` with `firebase_uid TEXT` (enforced unique via partial index `uq_users_firebase_uid`), `phone_verification_provider TEXT`, and `email_verification_provider TEXT`.
- Added `email_otp_challenges`: stores keyed HMAC-SHA256 digests (`otp_hmac_digest`), attempt counts (`attempts_count`, `max_attempts = 5`), `consumed_at`, `revoked_at`, `expires_at`, and delivery metadata without storing raw OTPs.
- Added `verification_proofs`: stores single-use hashed verification tokens (`proof_token_hash`) emitted on email OTP confirmation or Firebase ID token verification and atomically consumed inside registration.
- Added `otp_rate_events`: persistent rate-limiting windows across `EMAIL_SEND`, `EMAIL_VERIFY`, and `PHONE_VERIFY` by normalized target hash, IP hash, and session hint hash.

---

## 4. Environment Configuration & Firebase Console Checklist

Public Firebase Web configuration (`NEXT_PUBLIC_FIREBASE_*`) has been written to `.env.local` and documented in `.env.example`.

### Manual External Steps Required Before Production SMS/Email Traffic
1. **Firebase Admin Service-Account Credentials (Backend-Only Secret):**
   - Generate a service account private key JSON in Firebase Console (`Project Settings → Service accounts → Generate new private key`).
   - Set either `FIREBASE_SERVICE_ACCOUNT_JSON` or (`FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`) in `.env.local` / Railway backend secrets. Enabling this turns on Firebase Admin revocation checking (`verifyIdToken(token, true)`).
2. **Firebase Console Authorized Domains:**
   - Under `Authentication → Settings → Authorized domains`, verify both local hosts (`localhost`, `127.0.0.1`) and your deployed HTTPS domain (`sure-savings-web-production.up.railway.app`) are listed without protocol or port numbers.
3. **Firebase Fictional Test Phone Numbers (Local/Staging Dev Only):**
   - Under `Authentication → Sign-in method → Phone → Phone numbers for testing`, add fictional `+91` test numbers (e.g., `+919876543210` with code `123456`) for browser SMS testing without spending SMS quota. Never deploy auto-verified test bypasses to production code.
4. **Transactional SMTP Credentials (Backend-Only Secret):**
   - Configure `SMTP_HOST`, `SMTP_PORT` (`587`), `SMTP_SECURE` (`false`), `SMTP_USER`, `SMTP_PASS`, and `SMTP_FROM` in `.env.local` / production secrets so Nodemailer dispatches real 6-digit email OTPs without hardcoding credentials or relying on the support mailbox directly.
5. **Production Security Secrets:**
   - Set strong random values for `SESSION_SECRET` and `OTP_HMAC_SECRET` in Railway/Secret Manager before switching `SURE_SAVINGS_ENV=PRODUCTION`.

---

## 5. Verification Summary

- `npm run typecheck` (`tsc --noEmit`): **Passed (0 errors)**
- `rm -rf .next && npm run build`: **Passed (Next.js 16.5.1 Turbopack build succeeded, 52/52 static pages + API routes compiled)**
- `npm test` (`vitest run`): **Passed — 7/7 test files, 50/50 tests** (including `tests/unit/otp-verification.test.ts` and `tests/integration/firebase-email-otp.test.ts` covering Cases 1–18 with PGlite, Nodemailer JSON test transport, and `NODE_ENV=test` Firebase token verifier injection)
- `NO_PROXY=127.0.0.1,localhost npm run test:e2e`: **Passed — 6/6 Playwright Chromium E2E tests**
- **Deployment Boundary Respected:** Production Railway deployment was NOT triggered without explicit user confirmation.
