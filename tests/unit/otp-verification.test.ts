import { afterEach, describe, expect, it } from "vitest";
import {
  isValidIndianPhone,
  normalizeEmailAddress,
  normalizeIndianPhoneE164,
} from "../../src/infrastructure/auth/phone";
import { computeEmailOtpDigest } from "../../src/infrastructure/auth/emailOtpService";
import {
  buildEmailOtpTemplate,
  dispatchTransactionalEmail,
  setTestSmtpTransporterFactory,
  SmtpDeliveryError,
  validateSmtpEnvironment,
  verifySmtpConnection,
} from "../../src/infrastructure/notifications/emailAdapter";

const ORIGINAL_ENV = { ...process.env };

function restoreEnv() {
  for (const key of Object.keys(process.env)) {
    if (!(key in ORIGINAL_ENV)) {
      delete process.env[key];
    }
  }
  for (const [k, v] of Object.entries(ORIGINAL_ENV)) {
    process.env[k] = v;
  }
}

describe("Email OTP Cryptography, Gmail SMTP Diagnostics & Optional Indian Phone Normalization", () => {
  afterEach(() => {
    setTestSmtpTransporterFactory(null);
    restoreEnv();
  });

  it("Normalizes optional Indian +91 mobile numbers and rejects invalid formats", () => {
    expect(normalizeIndianPhoneE164("9830012345")).toBe("+919830012345");
    expect(normalizeIndianPhoneE164("09830012345")).toBe("+919830012345");
    expect(normalizeIndianPhoneE164("+91 98300-12345")).toBe("+919830012345");
    expect(isValidIndianPhone("7001234567")).toBe(true);

    expect(() => normalizeIndianPhoneE164("")).toThrow(/PHONE_INVALID/);
    expect(() => normalizeIndianPhoneE164("12345")).toThrow(/PHONE_INVALID/);
    expect(() => normalizeIndianPhoneE164("+12025550123")).toThrow(/India/i);
    expect(isValidIndianPhone("+447911123456")).toBe(false);
  });

  it("Email Cryptographic Binding & Branded OTP Template", () => {
    expect(normalizeEmailAddress("  Priya.Sharma+Tag@Example.COM  ")).toBe("priya.sharma+tag@example.com");
    expect(() => normalizeEmailAddress("not-an-email")).toThrow(/EMAIL_INVALID/);

    const code = "482910";
    const d1 = computeEmailOtpDigest({ normalizedEmail: "user@example.com", purpose: "REGISTER_EMAIL", otpCode: code });
    const d2 = computeEmailOtpDigest({ normalizedEmail: "user@example.com", purpose: "EMAIL_VERIFY", otpCode: code });
    const d3 = computeEmailOtpDigest({ normalizedEmail: "other@example.com", purpose: "REGISTER_EMAIL", otpCode: code });
    expect(d1).toMatch(/^[0-9a-f]{64}$/);
    expect(d1).not.toContain(code);
    expect(d1).not.toBe(d2);
    expect(d1).not.toBe(d3);

    const tpl = buildEmailOtpTemplate({ otpCode: code, ttlMinutes: 5, purposeLabel: "Email Registration" });
    expect(tpl.text).toContain("SURE SAVINGS");
    expect(tpl.text).toContain("Smart Income Buffer");
    expect(tpl.text).toContain("Your SURE SAVINGS verification code is:");
    expect(tpl.text).toContain(code);
    expect(tpl.text).toContain("This code expires in five minutes.");
    expect(tpl.text).toContain("Never share this code with anyone.");
  });

  it("SMTP Missing Config & Placeholder Detection: Reports exact missing variable names cleanly", async () => {
    process.env.SMTP_HOST = "smtp.gmail.com";
    process.env.SMTP_PORT = "587";
    process.env.SMTP_USER = "suresavings2005@gmail.com";
    process.env.SMTP_PASS = "YOUR_16_CHARACTER_APP_PASSWORD";
    process.env.SMTP_FROM = "SURE SAVINGS <suresavings2005@gmail.com>";

    const val = validateSmtpEnvironment();
    expect(val.ok).toBe(false);
    expect(val.missingEnvVars).toContain("SMTP_PASS");

    const report = await verifySmtpConnection();
    expect(report.configured).toBe(false);
    expect(report.errorCategory).toBe("CONFIG_MISSING");
    expect(report.missingEnvVars).toContain("SMTP_PASS");
  });

  it("SMTP Sender Validation, STARTTLS verify(), App Password Whitespace Handling, Auth Error & Delivery Acceptance", async () => {
    process.env.SMTP_HOST = "smtp.gmail.com";
    process.env.SMTP_PORT = "587";
    process.env.SMTP_SECURE = "false";
    process.env.SMTP_USER = "suresavings2005@gmail.com";
    process.env.SMTP_PASS = "abcd efgh ijkl mnop";
    process.env.SMTP_FROM = "Wrong Sender <other@gmail.com>";

    const invalidSenderReport = await verifySmtpConnection();
    expect(invalidSenderReport.configured).toBe(false);
    expect(invalidSenderReport.errorCategory).toBe("INVALID_SENDER");

    process.env.SMTP_FROM = 'SURE SAVINGS <suresavings2005@gmail.com>';
    const normalizedCfg = validateSmtpEnvironment();
    expect(normalizedCfg.ok).toBe(true);
    expect(normalizedCfg.config?.pass).toBe("abcdefghijklmnop");

    setTestSmtpTransporterFactory(() => ({
      verify: async () => true as const,
      sendMail: async () => ({
        messageId: "<msg-123@smtp.gmail.com>",
        accepted: ["customer@example.com"],
        rejected: [],
      }),
    }));
    const okVerify = await verifySmtpConnection();
    expect(okVerify.configured).toBe(true);
    expect(okVerify.reachable).toBe(true);
    expect(okVerify.authenticated).toBe(true);
    expect(okVerify.tlsMode).toBe("STARTTLS");

    const sent = await dispatchTransactionalEmail({
      to: "customer@example.com",
      subject: "Test OTP",
      text: "123456",
      html: "<p>123456</p>",
    });
    expect(sent.provider).toBe("nodemailer-smtp");
    expect(sent.accepted).toContain("customer@example.com");

    setTestSmtpTransporterFactory(() => ({
      verify: async () => {
        const err = new Error("Username and Password not accepted") as Error & { code: string; responseCode: number };
        err.code = "EAUTH";
        err.responseCode = 535;
        throw err;
      },
      sendMail: async () => {
        throw new Error("Should not send");
      },
    }));
    const authFail = await verifySmtpConnection();
    expect(authFail.errorCategory).toBe("AUTH_FAILED");
    expect(authFail.authenticated).toBe(false);

    setTestSmtpTransporterFactory(() => ({
      verify: async () => true as const,
      sendMail: async () => ({
        messageId: "<msg-rej@smtp.gmail.com>",
        accepted: [],
        rejected: ["bounced@example.com"],
      }),
    }));
    await expect(
      dispatchTransactionalEmail({
        to: "bounced@example.com",
        subject: "Test",
        text: "123456",
        html: "<p>123456</p>",
      }),
    ).rejects.toBeInstanceOf(SmtpDeliveryError);
  });
});
