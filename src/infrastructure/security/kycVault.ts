import crypto from "node:crypto";

export const ALLOWED_KYC_DOC_TYPES = [
  "AADHAAR",
  "PAN",
  "VOTER_ID",
  "DRIVING_LICENCE",
  "PASSPORT",
  "OTHER_GOV_ID",
] as const;

export const ALLOWED_IDENTITY_CARD_TYPES = [
  "AADHAAR",
  "VOTER_ID",
  "DRIVING_LICENCE",
  "PASSPORT",
  "OTHER_GOV_ID",
] as const;

export type KycUploadDocType = (typeof ALLOWED_KYC_DOC_TYPES)[number];
export type KycIdentityCardType = (typeof ALLOWED_IDENTITY_CARD_TYPES)[number];
export type KycDocSlot = "PAN_CARD" | "IDENTITY_CARD";

export function isValidPanNumber(raw: string): boolean {
  const normalized = raw.toUpperCase().replace(/\s+/g, "");
  return /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(normalized);
}

export const ALLOWED_KYC_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
] as const;

export type KycDocMimeType = (typeof ALLOWED_KYC_MIME_TYPES)[number];

export const MAX_KYC_FILE_BYTES = 5 * 1024 * 1024; // 5 MB

function deriveVaultKey(): Buffer {
  const rawSecret =
    process.env.KYC_VAULT_ENCRYPTION_KEY ||
    process.env.SESSION_SECRET ||
    "sure-savings-local-kyc-vault-key-2026";
  return crypto.createHash("sha256").update(`ss-kyc-vault-v1:${rawSecret}`, "utf8").digest();
}

export function encryptKycDocument(plainBytes: Buffer): {
  encryptedPayloadB64: string;
  ivB64: string;
  authTagB64: string;
  sha256Checksum: string;
  alg: "AES-256-GCM";
} {
  const key = deriveVaultKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plainBytes), cipher.final()]);
  const authTag = cipher.getAuthTag();
  const sha256Checksum = crypto.createHash("sha256").update(plainBytes).digest("hex");

  return {
    encryptedPayloadB64: encrypted.toString("base64"),
    ivB64: iv.toString("base64"),
    authTagB64: authTag.toString("base64"),
    sha256Checksum,
    alg: "AES-256-GCM",
  };
}

export function decryptKycDocument(params: {
  encryptedPayloadB64: string;
  ivB64: string;
  authTagB64: string;
}): Buffer {
  const key = deriveVaultKey();
  const iv = Buffer.from(params.ivB64, "base64");
  const authTag = Buffer.from(params.authTagB64, "base64");
  const encrypted = Buffer.from(params.encryptedPayloadB64, "base64");

  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]);
}

export function detectKycMimeType(bytes: Buffer): KycDocMimeType | null {
  if (bytes.length < 12) return null;

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }
  // WEBP: RIFF....WEBP
  if (
    bytes.subarray(0, 4).toString("ascii") === "RIFF" &&
    bytes.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }
  // PDF: %PDF-
  if (bytes.subarray(0, 5).toString("ascii") === "%PDF-") {
    return "application/pdf";
  }

  return null;
}

export function maskGovDocumentNumber(docType: KycUploadDocType, rawNumber: string): string {
  const cleaned = rawNumber.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (cleaned.length <= 4) return "XXXX";
  const tail = cleaned.slice(-4);
  if (docType === "AADHAAR") {
    return `XXXX-XXXX-${tail}`;
  }
  if (docType === "PAN") {
    return `XXXXXX${tail}`;
  }
  return `XXXX-${tail}`;
}

export function sanitizeUploadFilename(rawName: string): string {
  const base = rawName.split(/[/\\]/).pop() || "government-id";
  const clean = base.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120);
  return clean || "government-id";
}
