import { NextRequest } from "next/server";
import { z } from "zod";
import { apiError, apiSuccess } from "@/contracts/api";
import { withSystemContext, withUserContext } from "@/infrastructure/db/client";
import { handleRouteError, requireCustomer } from "@/infrastructure/http/routeHelpers";
import { appendAuditLog } from "@/infrastructure/security/audit";
import { initiateTokenizedKycSession, type SupportedDocumentType } from "@/integrations/kyc";
import { maskEmail, maskPhone } from "@/infrastructure/security/crypto";
import { normalizeIndianPhoneE164 } from "@/infrastructure/auth/phone";

const PatchProfileSchema = z.object({
  phone: z.string().max(18).optional(),
  occupationLabel: z.string().max(100).optional(),
  professionGroupLabel: z.string().max(100).optional(),
  incomeRangeLabel: z.string().max(100).optional(),
  addressLine1: z.string().max(160).optional(),
  city: z.string().max(80).optional(),
  district: z.string().max(80).optional(),
  state: z.string().max(80).optional(),
  pinCode: z.string().regex(/^[0-9]{6}$/).optional(),
  preferredLanguage: z.enum(["en", "bn", "hi"]).optional(),
  profilePhotoObjectKey: z
    .string()
    .max(450000)
    .refine(
      (v) => v === "" || v.startsWith("data:image/png;base64,") || v.startsWith("data:image/jpeg;base64,") || v.startsWith("data:image/webp;base64,") || v.startsWith("/"),
      "Profile photo must be a safe image format (PNG/JPEG/WEBP) under 320 KB.",
    )
    .optional(),
});

const KycInitiateSchema = z.object({
  documentType: z.enum([
    "DIGILOCKER_TOKEN",
    "PAN",
    "VOTER_ID",
    "DRIVING_LICENCE",
    "PASSPORT",
    "AADHAAR_OFFLINE_TOKEN",
  ]),
  verificationMethod: z.enum(["DIGILOCKER", "OFFLINE_XML_TOKEN", "DOCUMENT_TOKEN"]),
  referenceHint: z.string().min(4).max(60),
});

export async function GET() {
  const auth = await requireCustomer();
  if (!auth.ok) return auth.response;

  const profile = await withUserContext(auth.customer.userId, async (tx) => {
    const pRes = await tx.query<Record<string, unknown>>(
      `SELECT u.customer_code, u.phone_e164, u.email::TEXT, u.status::TEXT, u.legal_name_verified,
              u.phone_verified_at::TEXT, u.phone_verification_status, u.email_verified_at::TEXT,
              p.full_legal_name, p.profile_photo_object_key, p.address_line_1, p.city, p.district,
              p.state, p.pin_code, p.profession_group_label, p.occupation_label, p.income_range_label,
              p.preferred_language, p.timezone_name, p.version,
              p.has_current_income, p.onboarding_step, p.onboarding_completed_at::TEXT, p.onboarding_draft
       FROM users u
       JOIN user_profiles p ON p.user_id = u.id
       WHERE u.id = $1`,
      [auth.customer.userId],
    );
    const kycRes = await tx.query<Record<string, unknown>>(
      `SELECT id, provider_name, provider_case_reference, document_type, status::TEXT,
              masked_identifier, verified_legal_name, verification_method, submitted_at::TEXT,
              verified_at::TEXT, rejection_reason, correction_instructions,
              has_uploaded_document, uploaded_doc_mime, uploaded_doc_name,
              uploaded_doc_size, document_number_masked,
              has_pan_document, pan_number_masked, pan_doc_size,
              has_identity_document, identity_doc_type, identity_doc_size
       FROM identity_verifications
       WHERE user_id = $1
       ORDER BY created_at DESC LIMIT 5`,
      [auth.customer.userId],
    );
    const auditRes = await tx.query<Record<string, unknown>>(
      `SELECT id, action, resource_type, reason, occurred_at::TEXT
       FROM audit_logs
       WHERE customer_id = $1
       ORDER BY occurred_at DESC
       LIMIT 10`,
      [auth.customer.userId],
    );
    const row = pRes.rows[0];
    const latestKyc = (kycRes.rows[0] ?? { status: "NOT_SUBMITTED" }) as Record<string, unknown>;
    const kycVerified =
      Boolean(row?.legal_name_verified) || latestKyc.status === "VERIFIED";
    return {
      ...row,
      phoneMasked: maskPhone(row?.phone_e164 as string | null),
      emailMasked: maskEmail(row?.email as string | null),
      emailLocked: Boolean(row?.email),
      phoneEditable: true,
      kycVerified,
      kycHistory: kycRes.rows,
      latestKyc,
      securityActivity: auditRes.rows,
    };
  });

  return apiSuccess(profile);
}

export async function PATCH(req: NextRequest) {
  try {
    const auth = await requireCustomer();
    if (!auth.ok) return auth.response;
    const rawBody = (await req.json()) as Record<string, unknown>;

    if ("email" in rawBody || "newEmail" in rawBody) {
      await withSystemContext(async (tx) => {
        await appendAuditLog(tx, {
          actorType: "CUSTOMER",
          actorId: auth.customer.userId,
          action: "EMAIL_MODIFICATION_BLOCKED",
          resourceType: "USER",
          resourceId: auth.customer.userId,
          customerId: auth.customer.userId,
          newState: { policy: "PERMANENT_IMMUTABLE_EMAIL" },
        });
      });
      return apiError(
        "FORBIDDEN",
        "Registered email ID is permanent and cannot be modified. You can only edit your mobile number and profile details.",
      );
    }

    const input = PatchProfileSchema.parse(rawBody);

    let normalizedPhone: string | undefined;
    if (input.phone !== undefined && input.phone.trim() !== "") {
      try {
        normalizedPhone = normalizeIndianPhoneE164(input.phone);
      } catch (err) {
        return apiError(
          "INVALID_REQUEST",
          err instanceof Error ? err.message : "Enter a valid 10-digit Indian (+91) mobile number.",
        );
      }
    }

    if (normalizedPhone !== undefined) {
      const phoneOutcome = await withSystemContext(async (tx) => {
        const current = await tx.query<{ phone_e164: string | null }>(
          `SELECT phone_e164 FROM users WHERE id = $1`,
          [auth.customer.userId],
        );
        const currentPhone = current.rows[0]?.phone_e164 ?? null;
        if (currentPhone === normalizedPhone) {
          return { unchanged: true as const };
        }
        const dup = await tx.query<{ id: string }>(
          `SELECT id FROM users WHERE phone_e164 = $1 AND archived_at IS NULL`,
          [normalizedPhone],
        );
        if (dup.rows.some((r) => r.id !== auth.customer.userId)) {
          return { conflict: true as const };
        }
        await tx.query(`UPDATE users SET phone_e164 = $1, updated_at = now() WHERE id = $2`, [
          normalizedPhone,
          auth.customer.userId,
        ]);
        await appendAuditLog(tx, {
          actorType: "CUSTOMER",
          actorId: auth.customer.userId,
          action: "PHONE_NUMBER_UPDATED",
          resourceType: "USER",
          resourceId: auth.customer.userId,
          customerId: auth.customer.userId,
          previousState: { phoneMasked: maskPhone(currentPhone) },
          newState: { phoneMasked: maskPhone(normalizedPhone) },
        });
        return { updated: true as const };
      });

      if ("conflict" in phoneOutcome) {
        return apiError(
          "PHONE_EXISTS",
          "This mobile number is already linked to another SURE SAVINGS account. Only one account can use this phone number.",
        );
      }
    }

    const updated = await withUserContext(auth.customer.userId, async (tx) => {
      await tx.query(
        `UPDATE user_profiles
         SET occupation_label = COALESCE($2, occupation_label),
             profession_group_label = COALESCE($3, profession_group_label),
             income_range_label = COALESCE($4, income_range_label),
             address_line_1 = COALESCE($5, address_line_1),
             city = COALESCE($6, city),
             district = COALESCE($7, district),
             state = COALESCE($8, state),
             pin_code = COALESCE($9, pin_code),
             preferred_language = COALESCE($10, preferred_language),
             profile_photo_object_key = COALESCE($11, profile_photo_object_key),
             version = version + 1,
             updated_at = now()
         WHERE user_id = $1`,
        [
          auth.customer.userId,
          input.occupationLabel ?? null,
          input.professionGroupLabel ?? null,
          input.incomeRangeLabel ?? null,
          input.addressLine1 ?? null,
          input.city ?? null,
          input.district ?? null,
          input.state ?? null,
          input.pinCode ?? null,
          input.preferredLanguage ?? null,
          input.profilePhotoObjectKey ?? null,
        ],
      );
      const res = await tx.query(`SELECT * FROM user_profiles WHERE user_id = $1`, [auth.customer.userId]);
      return res.rows[0];
    });

    return apiSuccess(updated);
  } catch (err) {
    return handleRouteError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireCustomer();
    if (!auth.ok) return auth.response;
    const body = await req.json();

    // REG-12: Registered legal name cannot be changed once registered.
    if (body.action === "LEGAL_NAME_CORRECTION") {
      const schema = z.object({
        proposedLegalName: z.string().min(2).max(120),
        reason: z.string().min(5).max(300),
      });
      const parsed = schema.parse(body);
      await withSystemContext(async (tx) => {
        await appendAuditLog(tx, {
          actorType: "CUSTOMER",
          actorId: auth.customer.userId,
          action: "LEGAL_NAME_MODIFICATION_BLOCKED",
          resourceType: "USER_PROFILE",
          resourceId: auth.customer.userId,
          customerId: auth.customer.userId,
          reason: parsed.reason,
          newState: { proposedLegalName: parsed.proposedLegalName, policy: "REG-12_IMMUTABLE" },
        });
      });
      return apiError(
        "FORBIDDEN",
        "Legal name is permanently locked after registration (REG-12). Profile photo, profession category, and income range remain editable.",
      );
    }

    // Tokenized KYC session initiation (Zero raw Aadhaar storage!)
    const kycInput = KycInitiateSchema.parse(body);
    const session = initiateTokenizedKycSession({
      documentType: kycInput.documentType as SupportedDocumentType,
      verificationMethod: kycInput.verificationMethod,
      referenceHint: kycInput.referenceHint,
    });

    const record = await withUserContext(auth.customer.userId, async (tx) => {
      const ins = await tx.query<Record<string, unknown>>(
        `INSERT INTO identity_verifications (
           user_id, provider_name, provider_case_reference, document_type, status,
           provider_token_reference, masked_identifier, verification_method, submitted_at
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,now())
         RETURNING id, provider_case_reference, document_type, status::TEXT, masked_identifier, verification_method`,
        [
          auth.customer.userId,
          session.providerName,
          session.providerCaseReference,
          kycInput.documentType,
          session.status,
          session.providerTokenReference,
          session.maskedIdentifier,
          kycInput.verificationMethod,
        ],
      );
      await appendAuditLog(tx, {
        actorType: "CUSTOMER",
        actorId: auth.customer.userId,
        action: "KYC_SESSION_SUBMITTED",
        resourceType: "IDENTITY_VERIFICATION",
        resourceId: ins.rows[0].id as string,
        customerId: auth.customer.userId,
        newState: {
          caseReference: session.providerCaseReference,
          maskedIdentifier: session.maskedIdentifier,
          documentType: kycInput.documentType,
        },
      });
      return ins.rows[0];
    });

    return apiSuccess({ ...record, redirectUrl: session.redirectUrl }, 201);
  } catch (err) {
    return handleRouteError(err);
  }
}
