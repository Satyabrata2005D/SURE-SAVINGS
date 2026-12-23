import crypto from "node:crypto";
import { hash as argon2Hash, verify as argon2Verify } from "@node-rs/argon2";

const ARGON2_OPTS = {
  algorithm: 2 as const, // Argon2id
  memoryCost: 65536, // 64 MiB per Section 9.2
  timeCost: 3,
  parallelism: 1,
};

export async function hashPassword(plain: string): Promise<string> {
  return argon2Hash(plain, ARGON2_OPTS);
}

export async function verifyPassword(hash: string, plain: string): Promise<boolean> {
  try {
    return await argon2Verify(hash, plain);
  } catch {
    return false;
  }
}

export function sha256Hex(value: string): string {
  return crypto.createHash("sha256").update(value, "utf8").digest("hex");
}

export function sha256Buffer(value: string): Buffer {
  return crypto.createHash("sha256").update(value, "utf8").digest();
}

export function generateOpaqueToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString("base64url");
}

export function maskPhone(phone: string | null | undefined): string {
  if (!phone) return "Not provided";
  if (phone.length < 6) return "••••";
  return `${phone.slice(0, 3)}••••••${phone.slice(-4)}`;
}

export function maskEmail(email: string | null | undefined): string {
  if (!email) return "Not provided";
  const [local, domain] = email.split("@");
  if (!domain) return "••••";
  return `${local.slice(0, 1)}•••@${domain}`;
}

// UIDAI Verhoeff checksum tables for exact 12-digit Aadhaar validation
const VERHOEFF_D = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 2, 3, 4, 0, 6, 7, 8, 9, 5],
  [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
  [3, 4, 0, 1, 2, 8, 9, 5, 6, 7],
  [4, 0, 1, 2, 3, 9, 5, 6, 7, 8],
  [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
  [6, 5, 9, 8, 7, 1, 0, 4, 3, 2],
  [7, 6, 5, 9, 8, 2, 1, 0, 4, 3],
  [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
  [9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
];
const VERHOEFF_P = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 5, 7, 6, 2, 8, 3, 0, 9, 4],
  [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
  [8, 9, 1, 6, 0, 4, 3, 5, 2, 7],
  [9, 4, 5, 3, 1, 2, 6, 8, 7, 0],
  [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
  [2, 7, 9, 3, 8, 0, 6, 4, 1, 5],
  [7, 0, 4, 6, 9, 1, 3, 2, 5, 8],
];

export function isValidVerhoeffAadhaar(digits: string): boolean {
  if (!/^[2-9]\d{11}$/.test(digits)) return false;
  let checksum = 0;
  for (let i = 0; i < digits.length; i++) {
    const d = digits.charCodeAt(digits.length - 1 - i) - 48;
    checksum = VERHOEFF_D[checksum][VERHOEFF_P[i % 8][d]];
  }
  return checksum === 0;
}

export function containsRawAadhaarNumber(text: string): boolean {
  // Exclude valid Indian E.164 mobile numbers (+91 followed by 10 digits starting with 6-9)
  // so legitimate phone numbers never trigger false positives.
  const withoutIndianPhones = text.replace(/\+91[\s-]?[6-9]\d{4}[\s-]?\d{5}\b/g, " ");
  const digitsOnly = withoutIndianPhones.replace(/[\s-]/g, "");
  return /(?:^|\D)\d{12}(?:\D|$)/.test(digitsOnly);
}

export function maskAadhaarOrId(rawId: string): string {
  const cleaned = rawId.replace(/\s+/g, "");
  if (cleaned.length <= 4) return "XXXX";
  return `XXXX-XXXX-${cleaned.slice(-4)}`;
}
