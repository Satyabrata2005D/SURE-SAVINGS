import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { apiError, apiSuccess } from "@/contracts/api";
import { withUserContext } from "@/infrastructure/db/client";
import { handleRouteError, requireCustomer } from "@/infrastructure/http/routeHelpers";
import { appendAuditLog } from "@/infrastructure/security/audit";
import {
  ALLOWED_IDENTITY_CARD_TYPES,
  detectKycMimeType,
  encryptKycDocument,
  isValidPanNumber,
  maskGovDocumentNumber,
  MAX_KYC_FILE_BYTES,
  sanitizeUploadFilename,
  type KycIdentityCardType,
} from "@/infrastructure/security/kycVault";

/**
 * Customer callers can NEVER download or view stored PAN or Identity Card documents.
 * Viewing is strictly restricted to the Admin KYC Verification Queue.
 */
export async function GET() {
  return apiError(
    "FORBIDDEN",
    "Uploaded PAN Card and Identity Card documents are restricted exclusively to the Admin KYC Verification Queue.",
  );
}

/**
 * POST /api/v1/kyc/document
 * Accepts multipart/form-data with BOTH required documents:
 *  - panNumber: 10-character Indian PAN (e.g. ABCDE1234F, masked immediately)
 *  - panFile: PAN card image (JPEG/PNG/WebP) or PDF (max 5 MB, magic-byte checked)
 *  - identityDocType: AADHAAR | VOTER_ID | DRIVING_LICENCE | PASSPORT | OTHER_GOV_ID
 *  - identityDocNumber: Identity card number (4 to 32 chars, masked immediately)
 *  - identityFile: Identity card image (JPEG/PNG/WebP) or PDF (max 5 MB, magic-byte checked)
 *  - consentAccepted: "true"
 */
export async function POST(req: NextRequest) {
  try {
    const auth = await requireCustomer();
    if (!auth.ok) return auth.response;

    const formData = await req.formData();
    const panNumberRaw = String(formData.get("panNumber") ?? "").trim().toUpperCase().replace(/\s+/g, "");
    const panFile = formData.get("panFile");

    const identityDocTypeRaw = String(formData.get("identityDocType") ?? "").trim().toUpperCase();
    const identityDocNumberRaw = String(formData.get("identityDocNumber") ?? "").trim();
    const identityFile = formData.get("identityFile");

    const consentAccepted = String(formData.get("consentAccepted") ?? "").trim().toLowerCase() === "true";

    if (!isValidPanNumber(panNumberRaw)) {
      return apiError(
        "INVALID_REQUEST",
        "Enter a valid 10-character PAN number (format: ABCDE1234F — 5 letters, 4 digits, 1 letter).",
      );
    }

    if (!(panFile instanceof File) || panFile.size === 0) {
      return apiError("INVALID_REQUEST", "Upload your PAN Card image (JPG/PNG/WebP) or PDF file.");
    }
    if (panFile.size > MAX_KYC_FILE_BYTES) {
      return apiError("INVALID_REQUEST", "PAN Card file must be 5 MB or smaller.");
    }

    if (!ALLOWED_IDENTITY_CARD_TYPES.includes(identityDocTypeRaw as KycIdentityCardType)) {
      return apiError(
        "INVALID_REQUEST",
        "Select a valid Identity Card type (Aadhaar, Voter ID, Driving Licence, Passport, or Other Gov ID).",
      );
    }
    const identityDocType = identityDocTypeRaw as KycIdentityCardType;

    if (identityDocNumberRaw.length < 4 || identityDocNumberRaw.length > 32) {
      return apiError(
        "INVALID_REQUEST",
        "Enter a valid Identity Card number (4 to 32 characters).",
      );
    }

    if (!(identityFile instanceof File) || identityFile.size === 0) {
      return apiError("INVALID_REQUEST", "Upload your supporting Identity Card image (JPG/PNG/WebP) or PDF file.");
    }
    if (identityFile.size > MAX_KYC_FILE_BYTES) {
      return apiError("INVALID_REQUEST", "Identity Card file must be 5 MB or smaller.");
    }

    if (!consentAccepted) {
      return apiError(
        "INVALID_REQUEST",
        "Confirm consent to share your encrypted PAN Card and Identity Card exclusively with the Admin KYC Verification Queue.",
      );
    }

    const panBytes = Buffer.from(await panFile.arrayBuffer());
    const panMime = detectKycMimeType(panBytes);
    if (!panMime) {
      return apiError(
        "INVALID_REQUEST",
        "Unsupported PAN Card file format. Upload a real JPEG, PNG, WebP image, or PDF document.",
      );
    }

    const idBytes = Buffer.from(await identityFile.arrayBuffer());
    const idMime = detectKycMimeType(idBytes);
    if (!idMime) {
      return apiError(
        "INVALID_REQUEST",
        "Unsupported Identity Card file format. Upload a real JPEG, PNG, WebP image, or PDF document.",
      );
    }

    const panMasked = maskGovDocumentNumber("PAN", panNumberRaw);
    const idMasked = maskGovDocumentNumber(identityDocType, identityDocNumberRaw);
    const combinedMasked = `PAN ${panMasked} · ${identityDocType} ${idMasked}`;

    const panFilename = sanitizeUploadFilename(panFile.name || "pan-card");
    const idFilename = sanitizeUploadFilename(identityFile.name || "identity-card");

    const panEncrypted = encryptKycDocument(panBytes);
    const idEncrypted = encryptKycDocument(idBytes);

    const caseRef = `KYC-DOC-${crypto.randomUUID().slice(0, 10).toUpperCase()}`;
    const tokenRef = `ENC-${crypto.randomBytes(6).toString("hex").toUpperCase()}`;

    const result = await withUserContext(auth.customer.userId, async (tx) => {
      const existingVerified = await tx.query<{ status: string }>(
        `SELECT status::TEXT FROM identity_verifications WHERE user_id = $1 AND status = 'VERIFIED' LIMIT 1`,
        [auth.customer.userId],
      );
      if (existingVerified.rows.length > 0) {
        return { alreadyVerified: true as const };
      }

      const ins = await tx.query<{
        id: string;
        provider_case_reference: string;
        document_type: string;
        status: string;
        masked_identifier: string;
        verification_method: string;
        has_pan_document: boolean;
        pan_number_masked: string;
        has_identity_document: boolean;
        identity_doc_type: string;
        submitted_at: string;
      }>(
        `INSERT INTO identity_verifications (
           user_id, provider_name, provider_case_reference, document_type, status,
           provider_token_reference, masked_identifier, verification_method,
           has_uploaded_document, uploaded_doc_mime, uploaded_doc_name, uploaded_doc_size,
           document_number_masked,
           has_pan_document, pan_number_masked, pan_doc_mime, pan_doc_name, pan_doc_size,
           has_identity_document, identity_doc_type, identity_doc_mime, identity_doc_name, identity_doc_size,
           submitted_at
         ) VALUES (
           $1, 'internal-kyc-vault', $2, 'PAN_AND_ID', 'UNDER_REVIEW',
           $3, $4, 'GOV_DOC_UPLOAD',
           TRUE, $5, $6, $7,
           $4,
           TRUE, $8, $5, $6, $7,
           TRUE, $9, $10, $11, $12,
           now()
         )
         RETURNING id, provider_case_reference, document_type, status::TEXT,
                   masked_identifier, verification_method,
                   has_pan_document, pan_number_masked,
                   has_identity_document, identity_doc_type, submitted_at::TEXT`,
        [
          auth.customer.userId,
          caseRef,
          tokenRef,
          combinedMasked,
          panMime,
          panFilename,
          panBytes.length,
          panMasked,
          identityDocType,
          idMime,
          idFilename,
          idBytes.length,
        ],
      );
      const caseRow = ins.rows[0];

      // Insert BOTH encrypted documents (no RETURNING — app_user has INSERT-only privilege on kyc_documents).
      await tx.query(
        `INSERT INTO kyc_documents (
           identity_verification_id, user_id, doc_slot, document_type, document_number_masked,
           original_filename, mime_type, byte_size, sha256_checksum,
           encrypted_payload_b64, encryption_iv_b64, encryption_auth_tag_b64, encryption_alg
         ) VALUES ($1,$2,'PAN_CARD','PAN',$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [
          caseRow.id,
          auth.customer.userId,
          panMasked,
          panFilename,
          panMime,
          panBytes.length,
          panEncrypted.sha256Checksum,
          panEncrypted.encryptedPayloadB64,
          panEncrypted.ivB64,
          panEncrypted.authTagB64,
          panEncrypted.alg,
        ],
      );

      await tx.query(
        `INSERT INTO kyc_documents (
           identity_verification_id, user_id, doc_slot, document_type, document_number_masked,
           original_filename, mime_type, byte_size, sha256_checksum,
           encrypted_payload_b64, encryption_iv_b64, encryption_auth_tag_b64, encryption_alg
         ) VALUES ($1,$2,'IDENTITY_CARD',$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
        [
          caseRow.id,
          auth.customer.userId,
          identityDocType,
          idMasked,
          idFilename,
          idMime,
          idBytes.length,
          idEncrypted.sha256Checksum,
          idEncrypted.encryptedPayloadB64,
          idEncrypted.ivB64,
          idEncrypted.authTagB64,
          idEncrypted.alg,
        ],
      );

      await appendAuditLog(tx, {
        actorType: "CUSTOMER",
        actorId: auth.customer.userId,
        action: "KYC_DOCUMENT_UPLOADED",
        resourceType: "IDENTITY_VERIFICATION",
        resourceId: caseRow.id,
        customerId: auth.customer.userId,
        newState: {
          caseReference: caseRef,
          panMasked,
          panMime,
          panBytes: panBytes.length,
          panShaPrefix: panEncrypted.sha256Checksum.slice(0, 12),
          identityDocType,
          identityMasked: idMasked,
          identityMime: idMime,
          identityBytes: idBytes.length,
          identityShaPrefix: idEncrypted.sha256Checksum.slice(0, 12),
          encryptionAlg: "AES-256-GCM",
        },
      });

      return { alreadyVerified: false as const, caseRow };
    });

    if (result.alreadyVerified) {
      return apiError(
        "INVALID_STATE_TRANSITION",
        "Your account is already KYC verified with an approved verification tick mark.",
      );
    }

    return apiSuccess(result.caseRow, 201);
  } catch (err) {
    return handleRouteError(err);
  }
}
