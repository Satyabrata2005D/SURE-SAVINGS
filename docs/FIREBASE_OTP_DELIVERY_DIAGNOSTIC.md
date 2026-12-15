# SURE SAVINGS — Firebase Phone OTP & Email OTP Delivery Diagnostic Report

**Project:** SURE SAVINGS (Smart Income Buffer)  
**Firebase Project:** `sure-savings-2005` (`sure-savings-2005.firebaseapp.com`, App ID `1:371369160238:web:962a99d0491b43739eb9bf`)  
**Development URL:** `http://localhost:3000/auth/register`

---

## 1. Root Cause Diagnosis

### A. Firebase Phone OTP (`+91` India)
1. **Billing Plan / Quota Restriction:** Project `sure-savings-2005` was previously observed on the Firebase **Spark** plan with an SMS daily-quota warning. Firebase Phone Auth real SMS dispatch (especially India `+91`) triggers `auth/quota-exceeded` or `auth/billing-not-enabled` unless the project is linked to an active **Blaze** Cloud Billing account with SMS permissions. (No billing change was performed automatically.)
2. **Localhost Restriction vs. Authorized HTTPS Domain:** Non-HTTPS `http://localhost:3000` is strictly a local development origin and should only use Firebase Console **Phone numbers for testing** rather than claiming real carrier SMS dispatch. Added `getPhoneAuthEnvironment()` to distinguish `LOCAL_FICTIONAL_TEST` from `HTTPS_LIVE_SMS` cleanly in UI messaging.
3. **reCAPTCHA Lifecycle & Error Diagnostics:** Hardened `register/page.tsx` with `recaptchaInFlightRef` duplicate-creation protection, fresh child DOM slot mounting (`replaceChildren`), `try/catch` verifier teardown, `'expired-callback'` / `'error-callback'` handlers, explicit `ConfirmationResult` verification before advancing UI state or starting the 60s resend countdown, and complete `FirebaseAuthError` mapping via `mapFirebasePhoneAuthError()` (covering `auth/quota-exceeded`, `auth/billing-not-enabled`, `auth/too-many-requests`, `auth/captcha-check-failed`, `auth/invalid-phone-number`, `auth/missing-phone-number`, `auth/operation-not-allowed`, `auth/app-not-authorized`, `auth/unauthorized-domain`, `auth/network-request-failed`, `auth/invalid-verification-code`, `auth/code-expired`, and `auth/invalid-app-credential`).
4. **Firebase Public Config Consistency:** Verified `.env.local` values match project `sure-savings-2005`, `sure-savings-2005.firebaseapp.com`, sender `371369160238`, and App ID `1:371369160238:web:962a99d0491b43739eb9bf`.

### B. Email Six-Digit OTP (`Nodemailer` SMTP)
1. **Missing SMTP Credentials:** `.env.local` previously contained zero `SMTP_*` entries, which triggered `"Email OTP delivery service is not configured."`.
2. **Live TCP/STARTTLS Probe:** Direct Node probe confirmed `smtp.gmail.com:587` is reachable over `STARTTLS` from this host (`verify()` returned `true` on initial unauthenticated STARTTLS negotiation).
3. **Configured Non-Secret Gmail Settings:** Added `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=587`, `SMTP_SECURE=false`, `SMTP_USER=suresavings2005@gmail.com`, and `SMTP_FROM="SURE SAVINGS <suresavings2005@gmail.com>"` to `.env.local` (and documented them in `.env.example`). `SMTP_PASS=` was left blank intentionally so no secret or placeholder app password is stored in code or accepted as valid.
4. **Diagnostics & Strict Provider Acceptance:** Upgraded `emailAdapter.ts` with `validateSmtpEnvironment()`, `verifySmtpConnection()` (`transporter.verify()`), `classifySmtpError()` (`CONFIG_MISSING`, `AUTH_FAILED`, `TLS_FAILURE`, `NETWORK_TIMEOUT`, `INVALID_SENDER`, `PROVIDER_REJECTED`), Gmail sender matching checks, `info.accepted`/`info.rejected` validation, and branded email template wording (`SURE SAVINGS` / `Smart Income Buffer` / `Your SURE SAVINGS verification code is:` / `[CODE]` / `This code expires in five minutes.` / `Never share this code with anyone.`).
5. **Safe Health Endpoint:** Added `GET /api/v1/auth/delivery-health` reporting Firebase config alignment and exact missing SMTP env var names without exposing any secret values (`?verifySmtp=1` triggers live `transporter.verify()`).

---

## 2. Files Created & Modified

- Created `src/lib/firebase/phone-auth.ts`
- Created `src/app/api/v1/auth/delivery-health/route.ts`
- Updated `src/infrastructure/notifications/emailAdapter.ts`
- Updated `src/infrastructure/auth/emailOtpService.ts`
- Updated `src/app/api/v1/auth/email-otp/send/route.ts`
- Updated `src/app/auth/register/page.tsx`
- Updated `tests/unit/otp-verification.test.ts`
- Updated `tests/e2e/user-driven.spec.ts`
- Updated `.env.example` and `.env.local` (gitignored, no secret passwords hardcoded)

---

## 3. Verification Results

- `npm run typecheck` (`tsc --noEmit`): **Passed (0 errors)**
- `npm test` (`vitest run`): **Passed — 7/7 test files, 52/52 tests** (including all email SMTP error/verify/send/OTP lifecycle tests and Firebase Phone error/environment/ID-token tests; external SMTP and Firebase ID token signing used `NODE_ENV=test` test hooks where real carrier SMS / user Gmail App Password credentials are not present).
- `npm run build` (`next build`): **Passed (53/53 static pages + dynamic API routes)**
- `NO_PROXY=127.0.0.1,localhost npm run test:e2e`: **Passed — 6/6 Playwright Chromium E2E tests**
- **Live Gmail Inbox Delivery:** Not executed yet because your real 16-character Gmail App Password (`SMTP_PASS`) has not been supplied in `.env.local`.

---

## 4. Remaining External Setup Required (User Action)

1. **Set Gmail 16-Character App Password (`SMTP_PASS`) for Real Email OTPs:**
   - Enable 2-Step Verification on `suresavings2005@gmail.com` → Google Account → Security → App passwords → create a 16-character Mail App Password.
   - Paste it into `.env.local` on line `SMTP_PASS=<16-char-app-password>` (and set the same in Railway backend env variables).
   - Restart the app and call `GET http://localhost:3000/api/v1/auth/delivery-health?verifySmtp=1` — confirm `authenticated: true` and `reachable: true`, then trigger **Send Email OTP** on `/auth/register`.
2. **Firebase Fictional Test Numbers for Local Dev (`http://localhost:3000`):**
   - Firebase Console → **Authentication → Sign-in method → Phone → Phone numbers for testing** → add e.g. `+919876543210` with code `123456`.
3. **Firebase Billing & Authorized HTTPS Domains for Real `+91` SMS:**
   - Firebase Console → **Usage and billing** → verify project `sure-savings-2005` is on the **Blaze** plan if sending real SMS outside test numbers.
   - Firebase Console → **Authentication → Settings → Authorized domains** → verify `localhost`, `127.0.0.1`, and your production HTTPS hostname (e.g. `sure-savings-web-production.up.railway.app`).
   - Add `FIREBASE_SERVICE_ACCOUNT_JSON` (or `FIREBASE_CLIENT_EMAIL` + `FIREBASE_PRIVATE_KEY`) in backend env secrets so `firebase-admin` checks token revocation (`verifyIdToken(idToken, true)`).
