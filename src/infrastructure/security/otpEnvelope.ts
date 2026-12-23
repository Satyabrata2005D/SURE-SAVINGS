import crypto from "node:crypto";

const DEV_FALLBACK_OTP_KEY = "sure-savings-local-otp-hmac-key-2026";

function getOtpHmacSecret(): string {
  const configured = process.env.OTP_HMAC_SECRET || process.env.SESSION_SECRET;
  if (configured && configured.length >= 16) return configured;
  if (process.env.SURE_SAVINGS_ENV?.toUpperCase() === "PRODUCTION") {
    throw new Error(
      "SECURITY_CONFIG_ERROR: OTP_HMAC_SECRET or SESSION_SECRET (min 16 chars) must be configured in PRODUCTION.",
    );
  }
  return DEV_FALLBACK_OTP_KEY;
}

export function normalizePhoneE164(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  return raw.startsWith("+") ? `+${digits}` : `+91${digits.slice(-10)}`;
}

export function signOtpEnvelope(payload: Record<string, string>): string {
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto.createHmac("sha256", getOtpHmacSecret()).update(encoded).digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifyOtpEnvelope(
  token: string,
  expectedPurpose: string,
): { ok: true; payload: Record<string, string> } | { ok: false } {
  const [encoded, sig] = token.split(".");
  if (!encoded || !sig) return { ok: false };
  const expectedSig = crypto
    .createHmac("sha256", getOtpHmacSecret())
    .update(encoded)
    .digest("base64url");
  const sigBuf = Buffer.from(sig, "utf8");
  const expBuf = Buffer.from(expectedSig, "utf8");
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return { ok: false };
  }
  try {
    const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as Record<string, string>;
    if (payload.purpose !== expectedPurpose) return { ok: false };
    if (Number(payload.exp || "0") < Date.now()) return { ok: false };
    return { ok: true, payload };
  } catch {
    return { ok: false };
  }
}
