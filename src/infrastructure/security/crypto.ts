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

export function containsRawAadhaarNumber(text: string): boolean {
  const digitsOnly = text.replace(/[\s-]/g, "");
  return /(?:^|\D)\d{12}(?:\D|$)/.test(digitsOnly);
}

export function maskAadhaarOrId(rawId: string): string {
  const cleaned = rawId.replace(/\s+/g, "");
  if (cleaned.length <= 4) return "XXXX";
  return `XXXX-XXXX-${cleaned.slice(-4)}`;
}
