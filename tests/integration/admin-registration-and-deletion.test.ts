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

const TINY_PNG_DATA_URL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

describe("Admin Self-Registration (6-Digit Email OTP, KYC, Seat Limit) & Permanent Account Deletion", () => {
  let tempPgDir = "";
  const capturedEmails: Array<{ to: string; subject: string; text: string; html: string }> = [];

  beforeAll(async () => {
    tempPgDir = fs.mkdtempSync(path.join(os.tmpdir(), "ss-admin-reg-test-"));
    process.env.SURE_SAVINGS_PG_DIR = tempPgDir;
    process.env.DISABLE_DEMO_SEED = "true";
    process.env.EMAIL_OTP_RESEND_COOLDOWN_SECONDS = "60";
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

  function makeJsonRequest(url: string, body: unknown, method = "POST", ip = "203.0.115.10") {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      "x-forwarded-for": ip,
      "user-agent": "Vitest-Admin-Reg/1.0",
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

  function extractOtpFromCapturedEmail(): string {
    const msg = capturedEmails[capturedEmails.length - 1];
    expect(msg).toBeDefined();
    const match = msg.text.match(/\b(\d{6})\b/);
    expect(match?.[1]).toMatch(/^\d{6}$/);
    return match![1];
  }

  async function registerAdminHelper(idx: number, overrides?: Partial<{
    email: string;
    phone: string;
    govIdType: "PAN" | "AADHAAR" | "VOTER_ID" | "PASSPORT" | "DRIVING_LICENCE" | "OTHER";
    govIdNumber: string;
    portalLoginId: string;
  }>) {
    const { POST: sendEmailOtp } = await import("../../src/app/api/v1/auth/email-otp/send/route");
    const { POST: verifyEmailOtp } = await import("../../src/app/api/v1/auth/email-otp/verify/route");
    const { POST: registerAdmin } = await import("../../src/app/api/v1/admin/register/route");

    const email = overrides?.email ?? `admin${idx}@suresavings-prod.in`;
    const phone = overrides?.phone ?? `+91983110000${idx}`;
    const ip = `203.0.115.${10 + idx}`;

    const sendRes = await sendEmailOtp(
      makeJsonRequest(
        "http://localhost:3000/api/v1/auth/email-otp/send",
        { email, purpose: "REGISTER_ADMIN_EMAIL" },
        "POST",
        ip,
      ),
    );
    expect(sendRes.status).toBe(200);
    const sendJson = await sendRes.json();
    const otp = extractOtpFromCapturedEmail();

    const verRes = await verifyEmailOtp(
      makeJsonRequest(
        "http://localhost:3000/api/v1/auth/email-otp/verify",
        { email, otpCode: otp, purpose: "REGISTER_ADMIN_EMAIL", challengeId: sendJson.data.challengeId },
        "POST",
        ip,
      ),
    );
    expect(verRes.status).toBe(200);
    const verJson = await verRes.json();

    const regRes = await registerAdmin(
      makeJsonRequest(
        "http://localhost:3000/api/v1/admin/register",
        {
          displayName: `Production Admin ${idx}`,
          email,
          phone,
          password: `VaultAdmin@${idx}2026`,
          verifiedEmailProof: verJson.data.verifiedEmailProof,
          profilePhotoDataUrl: TINY_PNG_DATA_URL,
          govIdType: overrides?.govIdType ?? "PAN",
          govIdNumber: overrides?.govIdNumber ?? `ABCDE123${idx}F`,
          govIdPhotoDataUrl: TINY_PNG_DATA_URL,
          portalLoginId: overrides?.portalLoginId ?? `ADM-${String(idx).padStart(3, "0")}`,
          supportingDocPhotoDataUrl: TINY_PNG_DATA_URL,
        },
        "POST",
        ip,
      ),
    );
    return regRes;
  }

  it("supports zero-seed production Admin Registration, email immutability, 7-seat limit, permanent deletion & re-onboarding", async () => {
    const { GET: getSeats } = await import("../../src/app/api/v1/admin/register/route");
    const { GET: getAdminOverview } = await import("../../src/app/api/v1/admin/overview/route");
    const { GET: getAdminAccount, PATCH: patchAdminAccount, DELETE: deleteAdminAccount } = await import(
      "../../src/app/api/v1/admin/account/route"
    );
    const { POST: adminLogin } = await import("../../src/app/api/v1/admin/auth/route");
    const { POST: sendEmailOtp } = await import("../../src/app/api/v1/auth/email-otp/send/route");

    // 1. Fresh production DB has 0 admins & 7 open seats, even with DISABLE_DEMO_SEED=true
    const initialSeatRes = await getSeats();
    expect(initialSeatRes.status).toBe(200);
    const initialSeatJson = await initialSeatRes.json();
    expect(initialSeatJson.data.activeSeats).toBe(0);
    expect(initialSeatJson.data.availableSeats).toBe(7);
    expect(initialSeatJson.data.canRegister).toBe(true);

    // 2. Register Admin #1 with Aadhaar (verify stored masked) & full operational roles
    const reg1 = await registerAdminHelper(1, {
      email: "founder.admin@suresavings.in",
      phone: "+919831100001",
      govIdType: "AADHAAR",
      govIdNumber: "551234569012",
      portalLoginId: "ADM-FOUNDER",
    });
    expect(reg1.status).toBe(201);
    const reg1Json = await reg1.json();
    expect(reg1Json.data.adminCode).toBe("ADM-FOUNDER");
    expect(reg1Json.data.seatNumber).toBe(1);
    expect(reg1Json.data.roles).toContain("SUPER_ADMIN");

    // Authenticated Admin #1 can immediately inspect /admin/overview and /admin/account
    const ovRes = await getAdminOverview(makeJsonRequest("http://localhost:3000/api/v1/admin/overview", null, "GET"));
    expect(ovRes.status).toBe(200);
    const accRes = await getAdminAccount();
    expect(accRes.status).toBe(200);
    const accJson = await accRes.json();
    expect(accJson.data.govIdType).toBe("AADHAAR");
    expect(accJson.data.govIdNumberMasked).toBe("XXXX-XXXX-9012");
    expect(accJson.data.emailImmutable).toBe(true);

    // 3. Registered Admin email cannot be modified via PATCH or raw SQL trigger
    const emailEditRes = await patchAdminAccount(
      makeJsonRequest(
        "http://localhost:3000/api/v1/admin/account",
        { email: "hijack.admin@suresavings.in" },
        "PATCH",
      ),
    );
    expect(emailEditRes.status).toBe(403);

    const { withSystemContext } = await import("../../src/infrastructure/db/client");
    await expect(
      withSystemContext((tx) =>
        tx.query(`UPDATE admin_accounts SET email = 'sqlhijack@suresavings.in' WHERE admin_code = 'ADM-FOUNDER'`),
      ),
    ).rejects.toThrow(/ADMIN_EMAIL_IMMUTABLE/);

    // Duplicate email rejected for another registration attempt
    const dupOtpRes = await sendEmailOtp(
      makeJsonRequest(
        "http://localhost:3000/api/v1/auth/email-otp/send",
        { email: "founder.admin@suresavings.in", purpose: "REGISTER_ADMIN_EMAIL" },
        "POST",
        "203.0.115.99",
      ),
    );
    expect(dupOtpRes.status).toBe(409);

    // 4. Fill remaining 6 admin seats (Admins #2..#7)
    for (let idx = 2; idx <= 7; idx++) {
      mockCookieJar.clear();
      const res = await registerAdminHelper(idx);
      expect(res.status).toBe(201);
      const j = await res.json();
      expect(j.data.seatNumber).toBe(idx);
    }

    const fullSeatJson = await (await getSeats()).json();
    expect(fullSeatJson.data.activeSeats).toBe(7);
    expect(fullSeatJson.data.availableSeats).toBe(0);
    expect(fullSeatJson.data.canRegister).toBe(false);

    // 5. Attempting an 8th admin OTP/registration is strictly blocked until an admin deletes their account
    const eighthOtpRes = await sendEmailOtp(
      makeJsonRequest(
        "http://localhost:3000/api/v1/auth/email-otp/send",
        { email: "eighth.admin@suresavings.in", purpose: "REGISTER_ADMIN_EMAIL" },
        "POST",
        "203.0.115.88",
      ),
    );
    expect(eighthOtpRes.status).toBe(409);
    const eighthJson = await eighthOtpRes.json();
    expect(eighthJson.error.code).toBe("SEVEN_SEATS_FULL");

    // 6. Sign in as Admin #7 and permanently delete their account -> frees Seat #7
    mockCookieJar.clear();
    const login7 = await adminLogin(
      makeJsonRequest(
        "http://localhost:3000/api/v1/admin/auth",
        { email: "admin7@suresavings-prod.in", password: "VaultAdmin@72026", mfaCode: "246810" },
        "POST",
        "203.0.115.7",
      ),
    );
    expect(login7.status).toBe(200);

    // Wrong password cannot delete account
    const badDel = await deleteAdminAccount(
      makeJsonRequest(
        "http://localhost:3000/api/v1/admin/account",
        { confirmPhrase: "DELETE", password: "WrongPassword!" },
        "DELETE",
      ),
    );
    expect(badDel.status).toBe(401);

    // Correct password & confirmation permanently deletes Admin #7
    const goodDel = await deleteAdminAccount(
      makeJsonRequest(
        "http://localhost:3000/api/v1/admin/account",
        { confirmPhrase: "DELETE", password: "VaultAdmin@72026" },
        "DELETE",
      ),
    );
    expect(goodDel.status).toBe(200);
    const delJson = await goodDel.json();
    expect(delJson.data.deleted).toBe(true);
    expect(delJson.data.freedSeatNumber).toBe(7);

    // Deleted admin can no longer log in
    const retryDeletedLogin = await adminLogin(
      makeJsonRequest(
        "http://localhost:3000/api/v1/admin/auth",
        { email: "admin7@suresavings-prod.in", password: "VaultAdmin@72026", mfaCode: "246810" },
        "POST",
      ),
    );
    expect(retryDeletedLogin.status).toBe(401);

    // Seat count is now 6 / 7 -> new Admin #8 CAN register cleanly and sign in via Email Login MFA!
    mockCookieJar.clear();
    const reg8 = await registerAdminHelper(8, {
      email: "admin8@suresavings-prod.in",
      phone: "+919831100008",
      govIdType: "VOTER_ID",
      govIdNumber: "WB091234567",
      portalLoginId: "ADM-008",
    });
    expect(reg8.status).toBe(201);
    const reg8Json = await reg8.json();
    expect(reg8Json.data.seatNumber).toBe(7);

    // Sign in Admin #8 with real 6-digit ADMIN_LOGIN_MFA Email OTP
    mockCookieJar.clear();
    const mfaSendRes = await sendEmailOtp(
      makeJsonRequest(
        "http://localhost:3000/api/v1/auth/email-otp/send",
        { email: "admin8@suresavings-prod.in", purpose: "ADMIN_LOGIN_MFA" },
        "POST",
        "203.0.115.108",
      ),
    );
    expect(mfaSendRes.status).toBe(200);
    const mfaOtp = extractOtpFromCapturedEmail();

    const login8WithEmailMfa = await adminLogin(
      makeJsonRequest(
        "http://localhost:3000/api/v1/admin/auth",
        { email: "ADM-008", password: "VaultAdmin@82026", mfaCode: mfaOtp },
        "POST",
        "203.0.115.108",
      ),
    );
    expect(login8WithEmailMfa.status).toBe(200);
    const l8Json = await login8WithEmailMfa.json();
    expect(l8Json.data.adminCode).toBe("ADM-008");
  });
});
