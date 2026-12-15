import { NextRequest } from "next/server";
import { z } from "zod";
import { apiError, apiSuccess } from "@/contracts/api";
import { ensureDbReady, withSystemContext } from "@/infrastructure/db/client";
import { ensureDemoSeeded } from "@/infrastructure/db/seed";
import { handleRouteError } from "@/infrastructure/http/routeHelpers";
import { hashPassword, sha256Hex } from "@/infrastructure/security/crypto";
import { createAdminSession } from "@/infrastructure/security/session";
import { appendAuditLog } from "@/infrastructure/security/audit";
import { normalizeEmailAddress, normalizeIndianPhoneE164 } from "@/infrastructure/auth/phone";
import {
  ADMIN_REG_EMAIL_PROOF_COOKIE,
  clearRegistrationProofCookies,
  consumeEmailRegistrationProofInTx,
} from "@/infrastructure/auth/verificationProofs";

const MAX_ACTIVE_ADMIN_SEATS = 7;

const ImageDataUrlSchema = z
  .string()
  .max(700_000, "Uploaded image must be under 500 KB (PNG, JPEG, or WEBP).")
  .refine(
    (v) =>
      v.startsWith("data:image/png;base64,") ||
      v.startsWith("data:image/jpeg;base64,") ||
      v.startsWith("data:image/webp;base64,"),
    "Image upload must be a PNG, JPEG, or WEBP file.",
  );

const SupportingDocDataUrlSchema = z
  .string()
  .max(750_000, "Supporting document must be under 550 KB (PNG, JPEG, WEBP, or PDF).")
  .refine(
    (v) =>
      v.startsWith("data:image/png;base64,") ||
      v.startsWith("data:image/jpeg;base64,") ||
      v.startsWith("data:image/webp;base64,") ||
      v.startsWith("data:application/pdf;base64,"),
    "Supporting identification document must be a PNG, JPEG, WEBP image or PDF file.",
  );

const AdminRegisterSchema = z.object({
  displayName: z.string().trim().min(2, "Full name is required.").max(120),
  email: z.string().email("Valid email address is required."),
  phone: z.string().trim().min(10, "Valid +91 mobile number is required.").max(18),
  password: z.string().min(8, "Password must be at least 8 characters.").max(128),
  verifiedEmailProof: z.string().optional(),
  profilePhotoDataUrl: ImageDataUrlSchema,
  govIdType: z.enum(["PAN", "AADHAAR", "VOTER_ID", "PASSPORT", "DRIVING_LICENCE", "OTHER"]),
  govIdNumber: z.string().trim().min(4, "Government ID number is required.").max(40),
  govIdPhotoDataUrl: ImageDataUrlSchema,
  portalLoginId: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9_-]{3,24}$/, "Admin Portal Login ID must be 3–24 letters, digits, hyphens, or underscores."),
  supportingDocPhotoDataUrl: SupportingDocDataUrlSchema,
});

function validateAndMaskGovId(
  type: z.infer<typeof AdminRegisterSchema>["govIdType"],
  rawNumber: string,
): { ok: true; masked: string; hash: string } | { ok: false; message: string } {
  const compact = rawNumber.trim().toUpperCase().replace(/\s+/g, "");
  if (type === "PAN") {
    if (!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(compact)) {
      return { ok: false, message: "Enter a valid 10-character PAN number (e.g. ABCDE1234F)." };
    }
    return {
      ok: true,
      masked: `${compact.slice(0, 3)}****${compact.slice(-2)}`,
      hash: sha256Hex(`GOV:PAN:${compact}`),
    };
  }
  if (type === "AADHAAR") {
    const digits = compact.replace(/[-]/g, "");
    if (!/^\d{12}$/.test(digits) && !/^\d{16}$/.test(digits)) {
      return {
        ok: false,
        message: "Enter a valid 12-digit Aadhaar number or 16-digit VID (stored masked & hashed).",
      };
    }
    return {
      ok: true,
      masked: `XXXX-XXXX-${digits.slice(-4)}`,
      hash: sha256Hex(`GOV:AADHAAR:${digits}`),
    };
  }
  if (type === "VOTER_ID" && compact.length < 6) {
    return { ok: false, message: "Enter a valid Voter ID (EPIC) number of at least 6 characters." };
  }
  if (type === "PASSPORT" && compact.length < 6) {
    return { ok: false, message: "Enter a valid Passport number of at least 6 characters." };
  }
  if (type === "DRIVING_LICENCE" && compact.length < 6) {
    return { ok: false, message: "Enter a valid Driving Licence number of at least 6 characters." };
  }
  if (compact.length < 4) {
    return { ok: false, message: "Document number must be at least 4 characters." };
  }
  const masked =
    compact.length <= 6
      ? `${compact.slice(0, 2)}***${compact.slice(-1)}`
      : `${compact.slice(0, 3)}****${compact.slice(-3)}`;
  return {
    ok: true,
    masked,
    hash: sha256Hex(`GOV:${type}:${compact}`),
  };
}

function maskGenericDocNumber(raw: string): string {
  const clean = raw.trim().toUpperCase();
  if (clean.length <= 4) return "****";
  return `${clean.slice(0, 2)}***${clean.slice(-3)}`;
}

const FULL_ADMIN_ROLES = [
  "SUPER_ADMIN",
  "FINANCIAL_APPROVER",
  "KYC_REVIEWER",
  "OPERATIONS_REVIEWER",
  "SUPPORT_AGENT",
];

export async function GET() {
  try {
    await ensureDbReady();
    await ensureDemoSeeded();

    const data = await withSystemContext(async (tx) => {
      const rows = await tx.query<{
        seat_number: number | null;
        admin_code: string;
        status: string;
      }>(
        `SELECT seat_number, admin_code, status::TEXT
         FROM admin_accounts
         WHERE status = 'ACTIVE'
         ORDER BY seat_number ASC`,
      );

      const occupiedBySeat = new Map<number, string>();
      for (const r of rows.rows) {
        if (r.seat_number) {
          occupiedBySeat.set(r.seat_number, r.admin_code);
        }
      }

      const seats = Array.from({ length: MAX_ACTIVE_ADMIN_SEATS }, (_, i) => {
        const seatNumber = i + 1;
        const code = occupiedBySeat.get(seatNumber) ?? null;
        return {
          seatNumber,
          occupied: code !== null,
          adminCode: code,
        };
      });

      const activeSeats = rows.rows.length;
      const availableSeats = Math.max(0, MAX_ACTIVE_ADMIN_SEATS - activeSeats);

      return {
        maxSeats: MAX_ACTIVE_ADMIN_SEATS,
        activeSeats,
        availableSeats,
        canRegister: availableSeats > 0,
        seats,
      };
    });

    return apiSuccess(data);
  } catch (err) {
    return handleRouteError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    await ensureDbReady();
    await ensureDemoSeeded();

    const input = AdminRegisterSchema.parse(await req.json());

    let normalizedEmail: string;
    let normalizedPhone: string;
    try {
      normalizedEmail = normalizeEmailAddress(input.email);
      normalizedPhone = normalizeIndianPhoneE164(input.phone);
    } catch (err) {
      return apiError(
        "INVALID_REQUEST",
        err instanceof Error ? err.message : "Enter a valid email address and Indian (+91) phone number.",
      );
    }

    const govIdCheck = validateAndMaskGovId(input.govIdType, input.govIdNumber);
    if (!govIdCheck.ok) {
      return apiError("INVALID_REQUEST", govIdCheck.message);
    }

    const proofToken =
      input.verifiedEmailProof?.trim() || req.cookies.get(ADMIN_REG_EMAIL_PROOF_COOKIE)?.value || "";
    if (!proofToken) {
      return apiError(
        "VERIFICATION_INCOMPLETE",
        "Verify your admin email address with the 6-digit Email OTP before completing registration.",
      );
    }

    const passwordHash = await hashPassword(input.password);
    const requestedLoginId = input.portalLoginId.trim().toUpperCase();
    const roleCodes = FULL_ADMIN_ROLES;
    const supportingMasked = maskGenericDocNumber(requestedLoginId);

    const created = await withSystemContext(async (tx) => {
      // Lock admin registration seat pool atomically inside transaction
      await tx.query(`SELECT pg_advisory_xact_lock(740027)`);

      const seatRes = await tx.query<{ cnt: string }>(
        `SELECT COUNT(*)::TEXT AS cnt FROM admin_accounts WHERE status = 'ACTIVE'`,
      );
      if (Number(seatRes.rows[0]?.cnt ?? "0") >= MAX_ACTIVE_ADMIN_SEATS) {
        return {
          ok: false as const,
          code: "SEVEN_SEATS_FULL" as const,
          message:
            "All 7 admin seats are filled. Nobody else can register until an existing admin permanently deletes their account.",
        };
      }

      const dupEmail = await tx.query<{ id: string }>(
        `SELECT id FROM admin_accounts WHERE email = $1`,
        [normalizedEmail],
      );
      if (dupEmail.rows.length > 0) {
        return {
          ok: false as const,
          code: "EMAIL_EXISTS" as const,
          message: "This admin email ID is already registered. Please sign in instead.",
        };
      }

      const dupPhone = await tx.query<{ id: string }>(
        `SELECT id FROM admin_accounts WHERE phone_e164 = $1`,
        [normalizedPhone],
      );
      if (dupPhone.rows.length > 0) {
        return {
          ok: false as const,
          code: "PHONE_EXISTS" as const,
          message: "This mobile number is already registered with another admin account.",
        };
      }

      const dupGovId = await tx.query<{ id: string }>(
        `SELECT id FROM admin_accounts WHERE gov_id_number_hash = $1`,
        [govIdCheck.hash],
      );
      if (dupGovId.rows.length > 0) {
        return {
          ok: false as const,
          code: "INVALID_STATE_TRANSITION" as const,
          message: "This Government ID number is already registered with an admin account.",
        };
      }

      if (requestedLoginId) {
        const dupCode = await tx.query<{ id: string }>(
          `SELECT id FROM admin_accounts WHERE UPPER(admin_code) = $1`,
          [requestedLoginId],
        );
        if (dupCode.rows.length > 0) {
          return {
            ok: false as const,
            code: "INVALID_STATE_TRANSITION" as const,
            message: `Admin Portal Login ID "${requestedLoginId}" is already in use. Choose another or leave auto-assign.`,
          };
        }
      }

      const proofOutcome = await consumeEmailRegistrationProofInTx(tx, {
        normalizedEmail,
        emailProofToken: proofToken,
      });
      if (!proofOutcome.ok) {
        return {
          ok: false as const,
          code: proofOutcome.code,
          message: proofOutcome.message,
        };
      }

      // Pick unique admin_code (requested or next sequential ADM-00X)
      let adminCode = requestedLoginId;
      if (!adminCode) {
        const existingCodes = await tx.query<{ admin_code: string }>(
          `SELECT admin_code FROM admin_accounts`,
        );
        const taken = new Set(existingCodes.rows.map((r) => r.admin_code.toUpperCase()));
        for (let idx = 1; idx <= 999; idx++) {
          const candidate = `ADM-${String(idx).padStart(3, "0")}`;
          if (!taken.has(candidate)) {
            adminCode = candidate;
            break;
          }
        }
        adminCode = adminCode || `ADM-${Date.now().toString().slice(-4)}`;
      }

      const ins = await tx.query<{
        id: string;
        admin_code: string;
        display_name: string;
        email: string;
        seat_number: number;
      }>(
        `INSERT INTO admin_accounts (
           admin_code, display_name, email, password_hash, status, mfa_enabled, activated_at,
           phone_e164, email_verified_at, email_verification_provider,
           profile_photo_data_url, gov_id_type, gov_id_number_masked, gov_id_number_hash,
           gov_id_photo_data_url, portal_login_id_label,
           supporting_doc_type, supporting_doc_number_masked, supporting_doc_photo_data_url
         ) VALUES (
           $1, $2, $3, $4, 'ACTIVE', TRUE, $5,
           $6, $5, 'BACKEND_EMAIL_OTP',
           $7, $8, $9, $10,
           $11, $12,
           $13, $14, $15
         )
         RETURNING id, admin_code, display_name, email::TEXT, seat_number`,
        [
          adminCode,
          input.displayName.trim(),
          normalizedEmail,
          passwordHash,
          proofOutcome.emailVerifiedAt,
          normalizedPhone,
          input.profilePhotoDataUrl,
          input.govIdType,
          govIdCheck.masked,
          govIdCheck.hash,
          input.govIdPhotoDataUrl,
          requestedLoginId,
          "SUPPORTING_IDENTIFICATION_DOC",
          supportingMasked,
          input.supportingDocPhotoDataUrl,
        ],
      );
      const adminRow = ins.rows[0];

      // Assign roles (roles are guaranteed seeded by migration 007)
      const rolesRes = await tx.query<{ id: string; role_code: string }>(
        `SELECT id, role_code FROM admin_roles WHERE role_code = ANY($1::text[])`,
        [roleCodes],
      );
      for (const roleRow of rolesRes.rows) {
        await tx.query(
          `INSERT INTO admin_role_assignments (admin_account_id, admin_role_id, assigned_by)
           VALUES ($1, $2, $3)
           ON CONFLICT (admin_account_id, admin_role_id) DO NOTHING`,
          [adminRow.id, roleRow.id, adminRow.id],
        );
      }

      await appendAuditLog(tx, {
        actorType: "ADMIN",
        actorId: adminRow.id,
        action: "ADMIN_SELF_REGISTERED",
        resourceType: "ADMIN_ACCOUNT",
        resourceId: adminRow.id,
        newState: {
          adminCode: adminRow.admin_code,
          seatNumber: adminRow.seat_number,
          govIdType: input.govIdType,
          govIdMasked: govIdCheck.masked,
          supportingDocType: "SUPPORTING_IDENTIFICATION_DOC",
          roles: rolesRes.rows.map((r) => r.role_code),
        },
      });

      return {
        ok: true as const,
        adminId: adminRow.id,
        adminCode: adminRow.admin_code,
        displayName: adminRow.display_name,
        email: adminRow.email,
        seatNumber: adminRow.seat_number,
        roles: rolesRes.rows.map((r) => r.role_code),
      };
    });

    if (!created.ok) {
      return apiError(created.code, created.message);
    }

    await createAdminSession({
      adminAccountId: created.adminId,
      mfaVerified: true,
      userAgent: req.headers.get("user-agent") ?? undefined,
    });
    await clearRegistrationProofCookies();

    return apiSuccess(
      {
        adminId: created.adminId,
        adminCode: created.adminCode,
        displayName: created.displayName,
        email: created.email,
        seatNumber: created.seatNumber,
        roles: created.roles,
      },
      201,
    );
  } catch (err) {
    return handleRouteError(err);
  }
}
