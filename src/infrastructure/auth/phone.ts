export const INDIA_COUNTRY_CODE = "+91";

/**
 * Normalizes and strictly validates Indian mobile numbers into E.164 format (+91XXXXXXXXXX).
 * Rejects invalid formats, wrong digit counts, leading digits outside 6-9, and non-India country codes
 * to align with the Firebase Phone Auth India (IN) SMS region policy.
 */
export function normalizeIndianPhoneE164(raw: string): string {
  const cleaned = raw.trim().replace(/[\s()-]/g, "");
  if (!cleaned) {
    throw new Error("PHONE_INVALID: Mobile number is required.");
  }

  if (cleaned.startsWith("+") && !cleaned.startsWith("+91")) {
    throw new Error("PHONE_INVALID: Only Indian (+91) mobile numbers are supported.");
  }

  let national = cleaned;
  if (national.startsWith("+91")) {
    national = national.slice(3);
  } else if (national.startsWith("91") && national.length === 12) {
    national = national.slice(2);
  } else if (national.startsWith("0") && national.length === 11) {
    national = national.slice(1);
  }

  if (!/^[6-9]\d{9}$/.test(national)) {
    throw new Error("PHONE_INVALID: Enter a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9.");
  }

  return `${INDIA_COUNTRY_CODE}${national}`;
}

export function isValidIndianPhone(raw: string): boolean {
  try {
    normalizeIndianPhoneE164(raw);
    return true;
  } catch {
    return false;
  }
}

export function normalizeEmailAddress(raw: string): string {
  const email = raw.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 254) {
    throw new Error("EMAIL_INVALID: Enter a valid email address.");
  }
  return email;
}
