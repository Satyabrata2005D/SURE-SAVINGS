# SURE SAVINGS — Zero-Cost Authentication Mode & Live Gmail SMTP Report

**Project:** SURE SAVINGS (Smart Income Buffer)  
**Billing Policy:** Zero-Cost (Firebase remains on Free **Spark** Plan — zero Cloud Billing, zero credit card, zero paid SMS gateway)  
**Primary Customer Verification:** Backend 6-Digit Email OTP via Gmail SMTP (`smtp.gmail.com:587` STARTTLS)  
**Phone Verification Policy:** `PHONE_OTP_MODE=disabled` (mobile numbers preserved cleanly as `UNVERIFIED` with uniqueness enforced)

---

## 1. Product Policy & Architecture Summary

1. **Primary Verification — 6-Digit Email OTP:**
   - Every new registration requires a valid single-use Email OTP verification proof (`VERIFICATION_INCOMPLETE` HTTP `422` if omitted/invalid).
   - Preserves cryptographically random 6-digit codes (`crypto.randomInt`), keyed HMAC-SHA256 digest persistence (`email_otp_challenges`), 5-minute TTL, max 5 verification attempts, 60-second resend cooldown, automatic revocation of superseded challenges, single-use proofs, target/IP/session rate limiting, and zero plaintext OTP logging or API exposure.
   - Configured in gitignored `.env.local` with `smtp.gmail.com`, port `587`, `SMTP_SECURE=false` (`STARTTLS`, `TLSv1.2`), `SMTP_USER=suresavings2005@gmail.com`, and `SMTP_FROM="SURE SAVINGS <suresavings2005@gmail.com>"`. Added Gmail App Password whitespace normalization in `src/infrastructure/notifications/emailAdapter.ts`.
2. **Phone Number — Zero-Cost `UNVERIFIED` Mode:**
   - `PHONE_OTP_MODE=disabled` and `NEXT_PUBLIC_PHONE_OTP_MODE=disabled`.
   - PostgreSQL migration `db/migrations/005_zero_cost_phone_verification_status.sql` tracks `users.phone_verification_status` (`UNVERIFIED`, `TEST_VERIFIED`, `VERIFIED`).
   - Optional `+91` Indian mobile numbers entered during registration are normalized, uniqueness-checked (`PHONE_EXISTS` HTTP `409`), and saved with `phone_verification_status = 'UNVERIFIED'`, `phone_verified_at = NULL`, and `firebase_uid = NULL`.
   - `POST /api/v1/auth/phone-otp/verify` returns HTTP `403 FORBIDDEN` in `disabled` mode, and `SURE_SAVINGS_ENV=PRODUCTION` automatically blocks `PHONE_OTP_MODE=test`.
3. **Registration UI (`/auth/register`):**
   - Retains the optional Indian (`+91`) mobile field marked `UNVERIFIED`, hides `Send SMS OTP` in zero-cost mode, displays *"Phone verification is currently unavailable in free mode. Your mobile number will remain unverified."*, and completes registration after Email 6-Digit OTP verification.

---

## 2. Live Gmail SMTP & Email OTP Verification Results

- **Git Exclusion Check:** `git check-ignore -v .env.local` confirmed `.env.local` is ignored by `.gitignore` line 5 and untracked by Git.
- **Live `transporter.verify()` via `GET /api/v1/auth/delivery-health?verifySmtp=1`:**
  - HTTP `200`, `smtp.configured: true`, `smtp.missingEnvVars: []`, `smtp.host: "smtp.gmail.com"`, `smtp.port: 587`, `smtp.tlsMode: "STARTTLS"`, `smtp.reachable: true`, `smtp.authenticated: true`, `smtp.senderValid: true`
  - Message: `"SMTP connection verified via STARTTLS on smtp.gmail.com:587."`
- **Live Email OTP Delivery (`POST /api/v1/auth/email-otp/send` to `suresavings2005@gmail.com`):**
  - HTTP `200`, `emailMasked: "s•••@gmail.com"`, `challengeId: "2d53bd48-08fe-4fe0-80f1-311f35a2d92a"`, 5-minute TTL, `cooldownSeconds: 60`, zero raw OTP returned or logged.
- **Live Resend Cooldown Verification:**
  - Immediate follow-up `POST /api/v1/auth/email-otp/send` returned HTTP `429 RATE_LIMITED` (`retryAfterSeconds: 57`).

---

## 3. Automated Test & Build Results

- `rm -rf .next && npm run typecheck`: **Passed (0 errors)**
- `npm run build`: **Passed** (Next.js `16.5.1` Turbopack production build, 53/53 static pages + dynamic API routes)
- `npm test` (`vitest run`): **Passed — 7/7 test files, 52/52 tests** (Email OTP generation, HMAC digest binding, wrong-attempt lockout, 5-min expiry, replay prevention, 60s cooldown, prior challenge revocation, SMTP error diagnostics, registration gate, optional unverified phone uniqueness, `PHONE_OTP_MODE` enforcement; isolated from live SMTP so no test mail is sent to `@example.com`)
- `NO_PROXY=127.0.0.1,localhost npm run test:e2e`: **Passed — 6/6 Playwright Chromium E2E tests**

---

## 4. Security Recommendation (App Password Rotation)

The Gmail App Password used for local verification was shared inside the conversation/screenshot during setup. When you are ready for production use, revoke that App Password in **Google Account → Security → App passwords**, generate a fresh replacement, and update `SMTP_PASS` directly inside `.env.local` and your production hosting environment (such as Railway).
