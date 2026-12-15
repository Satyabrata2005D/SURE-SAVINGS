import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mockCookieJar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => {
      const value = mockCookieJar.get(name);
      return value !== undefined ? { name, value } : undefined;
    },
    set: (name: string, value: string) => {
      mockCookieJar.set(name, value);
    },
    delete: (name: string) => {
      mockCookieJar.delete(name);
    },
  }),
}));

describe("Email-Only 6-Digit OTP Verification & Exclusive Email Registration", () => {
  let tempPgDir = "";
  const capturedEmails: Array<{ to: string; subject: string; text: string; html: string }> = [];

  beforeAll(async () => {
    tempPgDir = fs.mkdtempSync(path.join(os.tmpdir(), "ss-otp-test-"));
    process.env.SURE_SAVINGS_PG_DIR = tempPgDir;
    process.env.DISABLE_DEMO_SEED = "true";
    process.env.EMAIL_OTP_RESEND_COOLDOWN_SECONDS = "60";
    // Keep integration suite isolated from live .env.local Gmail SMTP credentials
    delete process.env.SMTP_HOST;
    delete process.env.SMTP_USER;
    delete process.env.SMTP_PASS;
    delete process.env.SMTP_FROM;

    const { ensureDbReady } = await import("../../src/infrastructure/db/client");
    await ensureDbReady();

    const { setTestEmailCapture } = await import("../../src/infrastructure/notifications/emailAdapter");
    setTestEmailCapture((payload) => {
      capturedEmails.push(payload);
    });
  });

  beforeEach(() => {
    mockCookieJar.clear();
    capturedEmails.length = 0;
  });

  afterAll(async () => {
    const { setTestEmailCapture } = await import("../../src/infrastructure/notifications/emailAdapter");
    setTestEmailCapture(null);
    fs.rmSync(tempPgDir, { recursive: true, force: true });
  });

  function makeJsonRequest(url: string, body: unknown, method = "POST") {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      "x-forwarded-for": "203.0.113.55",
      "user-agent": "Vitest-Integration/1.0",
    };
    const cookieHeader = Array.from(mockCookieJar.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join("; ");
    if (cookieHeader) headers.cookie = cookieHeader;

    return new NextRequest(url, {
      method,
      headers,
      body: method === "GET" ? undefined : JSON.stringify(body),
    });
  }

  function extractOtpFromCapturedEmail(index = capturedEmails.length - 1): string {
    const msg = capturedEmails[index];
    expect(msg).toBeDefined();
    const match = msg.text.match(/\b(\d{6})\b/);
    expect(match?.[1]).toMatch(/^\d{6}$/);
    return match![1];
  }

  it("Email OTP security lifecycle: generation, no raw OTP leak, wrong attempts lock, cooldown, expiry, replay", async () => {
    const { POST: sendEmailOtp } = await import("../../src/app/api/v1/auth/email-otp/send/route");
    const { POST: verifyEmailOtp } = await import("../../src/app/api/v1/auth/email-otp/verify/route");
    const { withSystemContext } = await import("../../src/infrastructure/db/client");

    const email = "otp.tester@example.com";

    const sendRes = await sendEmailOtp(
      makeJsonRequest("http://localhost:3000/api/v1/auth/email-otp/send", { email }),
    );
    const sendJson = await sendRes.json();
    expect(sendRes.status).toBe(200);
    expect(sendJson.success).toBe(true);

    const code1 = extractOtpFromCapturedEmail(0);
    expect(JSON.stringify(sendJson)).not.toContain(code1);

    const dbRow = await withSystemContext((tx) =>
      tx.query<{ otp_hmac_digest: string }>(
        `SELECT otp_hmac_digest FROM email_otp_challenges WHERE id = $1`,
        [sendJson.data.challengeId],
      ),
    );
    expect(dbRow.rows[0].otp_hmac_digest).not.toContain(code1);

    const rapidResend = await sendEmailOtp(
      makeJsonRequest("http://localhost:3000/api/v1/auth/email-otp/send", { email }),
    );
    expect(rapidResend.status).toBe(429);

    const wrongCode = code1 === "000000" ? "999999" : "000000";
    for (let attempt = 1; attempt <= 5; attempt++) {
      const badRes = await verifyEmailOtp(
        makeJsonRequest("http://localhost:3000/api/v1/auth/email-otp/verify", {
          email,
          otpCode: wrongCode,
          challengeId: sendJson.data.challengeId,
        }),
      );
      expect(badRes.status).toBe(attempt < 5 ? 400 : 429);
    }

    const lockedRes = await verifyEmailOtp(
      makeJsonRequest("http://localhost:3000/api/v1/auth/email-otp/verify", {
        email,
        otpCode: code1,
        challengeId: sendJson.data.challengeId,
      }),
    );
    expect(lockedRes.status).toBe(429);

    await withSystemContext((tx) =>
      tx.query(`UPDATE email_otp_challenges SET created_at = now() - interval '90 seconds' WHERE id = $1`, [
        sendJson.data.challengeId,
      ]),
    );
    const r2 = await (
      await sendEmailOtp(makeJsonRequest("http://localhost:3000/api/v1/auth/email-otp/send", { email }))
    ).json();
    const code2 = extractOtpFromCapturedEmail(1);

    await withSystemContext((tx) =>
      tx.query(`UPDATE email_otp_challenges SET created_at = now() - interval '90 seconds' WHERE id = $1`, [
        r2.data.challengeId,
      ]),
    );
    const r3 = await (
      await sendEmailOtp(makeJsonRequest("http://localhost:3000/api/v1/auth/email-otp/send", { email }))
    ).json();
    const code3 = extractOtpFromCapturedEmail(2);

    const oldVerify = await verifyEmailOtp(
      makeJsonRequest("http://localhost:3000/api/v1/auth/email-otp/verify", {
        email,
        otpCode: code2,
        challengeId: r2.data.challengeId,
      }),
    );
    expect(oldVerify.status).toBe(400);

    const okVerify = await verifyEmailOtp(
      makeJsonRequest("http://localhost:3000/api/v1/auth/email-otp/verify", {
        email,
        otpCode: code3,
        challengeId: r3.data.challengeId,
      }),
    );
    expect(okVerify.status).toBe(200);

    const replayRes = await verifyEmailOtp(
      makeJsonRequest("http://localhost:3000/api/v1/auth/email-otp/verify", {
        email,
        otpCode: code3,
        challengeId: r3.data.challengeId,
      }),
    );
    expect(replayRes.status).toBe(409);

    const expEmail = "expired.otp@example.com";
    const expSendJson = await (
      await sendEmailOtp(makeJsonRequest("http://localhost:3000/api/v1/auth/email-otp/send", { email: expEmail }))
    ).json();
    const expCode = extractOtpFromCapturedEmail();
    await withSystemContext((tx) =>
      tx.query(
        `UPDATE email_otp_challenges SET created_at = now() - interval '10 minutes', expires_at = now() - interval '5 minutes' WHERE id = $1`,
        [expSendJson.data.challengeId],
      ),
    );
    const expVerify = await verifyEmailOtp(
      makeJsonRequest("http://localhost:3000/api/v1/auth/email-otp/verify", {
        email: expEmail,
        otpCode: expCode,
        challengeId: expSendJson.data.challengeId,
      }),
    );
    expect(expVerify.status).toBe(400);
  });

  it("Email-only registration succeeds, enforces unique exclusive email ID ownership, optional unique phone, and verified login", async () => {
    const { POST: sendEmailOtp } = await import("../../src/app/api/v1/auth/email-otp/send/route");
    const { POST: verifyEmailOtp } = await import("../../src/app/api/v1/auth/email-otp/verify/route");
    const { GET: getVerStatus } = await import("../../src/app/api/v1/auth/verification-status/route");
    const { POST: registerRoute } = await import("../../src/app/api/v1/auth/register/route");
    const { POST: loginRoute } = await import("../../src/app/api/v1/auth/login/route");

    // 1. Unverified email registration blocked
    const unverifiedReg = await registerRoute(
      makeJsonRequest("http://localhost:3000/api/v1/auth/register", {
        fullLegalName: "No Email Proof User",
        email: "noproof@example.com",
        password: "StrongPassword#2026",
        consents: { accountProcessing: true, notifications: true },
      }),
    );
    expect(unverifiedReg.status).toBe(422);

    // 2. Register Customer 1 with verified Email OTP + NO phone number
    const email1 = "exclusive.owner@example.com";
    const s1 = await (
      await sendEmailOtp(makeJsonRequest("http://localhost:3000/api/v1/auth/email-otp/send", { email: email1 }))
    ).json();
    const v1 = await (
      await verifyEmailOtp(
        makeJsonRequest("http://localhost:3000/api/v1/auth/email-otp/verify", {
          email: email1,
          otpCode: extractOtpFromCapturedEmail(),
          challengeId: s1.data.challengeId,
        }),
      )
    ).json();

    const preStatus = await (
      await getVerStatus(makeJsonRequest("http://localhost:3000/api/v1/auth/verification-status", {}, "GET"))
    ).json();
    expect(preStatus.data.emailVerified).toBe(true);
    expect(preStatus.data.registrationReady).toBe(true);

    const reg1 = await registerRoute(
      makeJsonRequest("http://localhost:3000/api/v1/auth/register", {
        fullLegalName: "Email Only Customer",
        email: email1,
        password: "StrongPassword#2026",
        verifiedEmailProof: v1.data.verifiedEmailProof,
        consents: { accountProcessing: true, notifications: true },
      }),
    );
    expect(reg1.status).toBe(201);
    const reg1Json = await reg1.json();
    expect(reg1Json.data.emailVerified).toBe(true);

    // 3. Exclusive email enforcement: no one else can send OTP or reuse this verified email ID!
    mockCookieJar.clear();
    const reuseSend = await sendEmailOtp(
      makeJsonRequest("http://localhost:3000/api/v1/auth/email-otp/send", { email: email1 }),
    );
    const reuseJson = await reuseSend.json();
    expect(reuseSend.status).toBe(409);
    expect(reuseJson.error.code).toBe("EMAIL_EXISTS");

    // 4. Register Customer 2 with verified Email OTP + optional +91 phone, enforce duplicate phone check
    const email2 = "with.phone@example.com";
    const sharedPhone = "+919830066554";
    const s2 = await (
      await sendEmailOtp(makeJsonRequest("http://localhost:3000/api/v1/auth/email-otp/send", { email: email2 }))
    ).json();
    const v2 = await (
      await verifyEmailOtp(
        makeJsonRequest("http://localhost:3000/api/v1/auth/email-otp/verify", {
          email: email2,
          otpCode: extractOtpFromCapturedEmail(),
          challengeId: s2.data.challengeId,
        }),
      )
    ).json();

    const reg2 = await registerRoute(
      makeJsonRequest("http://localhost:3000/api/v1/auth/register", {
        fullLegalName: "Optional Phone Customer",
        phone: sharedPhone,
        email: email2,
        password: "StrongPassword#2026",
        verifiedEmailProof: v2.data.verifiedEmailProof,
        consents: { accountProcessing: true, notifications: true },
      }),
    );
    expect(reg2.status).toBe(201);

    mockCookieJar.clear();
    const email3 = "dup.phone@example.com";
    const s3 = await (
      await sendEmailOtp(makeJsonRequest("http://localhost:3000/api/v1/auth/email-otp/send", { email: email3 }))
    ).json();
    const v3 = await (
      await verifyEmailOtp(
        makeJsonRequest("http://localhost:3000/api/v1/auth/email-otp/verify", {
          email: email3,
          otpCode: extractOtpFromCapturedEmail(),
          challengeId: s3.data.challengeId,
        }),
      )
    ).json();

    const dupPhoneReg = await registerRoute(
      makeJsonRequest("http://localhost:3000/api/v1/auth/register", {
        fullLegalName: "Dup Phone User",
        phone: sharedPhone,
        email: email3,
        password: "StrongPassword#2026",
        verifiedEmailProof: v3.data.verifiedEmailProof,
        consents: { accountProcessing: true, notifications: true },
      }),
    );
    expect(dupPhoneReg.status).toBe(409);

    // 5. Login works immediately with verified email
    const loginRes = await loginRoute(
      makeJsonRequest("http://localhost:3000/api/v1/auth/login", {
        identifier: email1,
        password: "StrongPassword#2026",
      }),
    );
    expect(loginRes.status).toBe(200);

    // 6. Permanent Email Immutability & Exclusive Editable Phone Number (DB trigger + Profile API)
    const { PATCH: patchProfile } = await import("../../src/app/api/v1/profile/me/route");
    const { withSystemContext } = await import("../../src/infrastructure/db/client");

    // DB trigger prevents direct SQL update of registered email
    await expect(
      withSystemContext((tx) =>
        tx.query(`UPDATE users SET email = 'tampered@example.com' WHERE id = $1`, [reg1Json.data.userId]),
      ),
    ).rejects.toThrow(/EMAIL_IMMUTABLE/);

    // Authenticated PATCH /api/v1/profile/me blocks email change cleanly
    const patchEmailAttempt = await patchProfile(
      makeJsonRequest("http://localhost:3000/api/v1/profile/me", { email: "other@example.com" }, "PATCH"),
    );
    expect(patchEmailAttempt.status).toBe(403);

    // Trying to claim Customer 2's already-used phone number fails with 409 PHONE_EXISTS
    const patchDupPhone = await patchProfile(
      makeJsonRequest("http://localhost:3000/api/v1/profile/me", { phone: sharedPhone }, "PATCH"),
    );
    expect(patchDupPhone.status).toBe(409);

    // Updating to a brand-new unique phone number succeeds (200)
    const patchUniquePhone = await patchProfile(
      makeJsonRequest("http://localhost:3000/api/v1/profile/me", { phone: "+919830066999" }, "PATCH"),
    );
    expect(patchUniquePhone.status).toBe(200);
    const updatedUser1 = await withSystemContext((tx) =>
      tx.query<{ phone_e164: string; email: string }>(`SELECT phone_e164, email::TEXT FROM users WHERE id = $1`, [
        reg1Json.data.userId,
      ]),
    );
    expect(updatedUser1.rows[0].phone_e164).toBe("+919830066999");
    expect(updatedUser1.rows[0].email).toBe(email1);
  });
});
