import { NextRequest, NextResponse } from "next/server";
import { apiError } from "@/contracts/api";
import { withSystemContext } from "@/infrastructure/db/client";
import { requireAdmin } from "@/infrastructure/http/routeHelpers";
import { appendAuditLog } from "@/infrastructure/security/audit";
import { decryptKycDocument } from "@/infrastructure/security/kycVault";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ caseId: string }> },
) {
  const auth = await requireAdmin(["SUPER_ADMIN", "KYC_REVIEWER"]);
  if (!auth.ok) return auth.response;

  const { caseId } = await context.params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(caseId)) {
    return apiError("INVALID_REQUEST", "Invalid KYC case identifier.");
  }

  const slotParam = req.nextUrl.searchParams.get("slot")?.trim().toUpperCase() ?? "";
  const requestedSlot =
    slotParam === "PAN_CARD" || slotParam === "IDENTITY_CARD" ? slotParam : null;

  const record = await withSystemContext(async (tx) => {
    const res = requestedSlot
      ? await tx.query<{
          id: string;
          user_id: string;
          customer_code: string;
          doc_slot: string;
          document_type: string;
          document_number_masked: string;
          mime_type: string;
          byte_size: number;
          sha256_checksum: string;
          encrypted_payload_b64: string;
          encryption_iv_b64: string;
          encryption_auth_tag_b64: string;
        }>(
          `SELECT kd.id, kd.user_id, u.customer_code, kd.doc_slot, kd.document_type, kd.document_number_masked,
                  kd.mime_type, kd.byte_size, kd.sha256_checksum,
                  kd.encrypted_payload_b64, kd.encryption_iv_b64, kd.encryption_auth_tag_b64
           FROM kyc_documents kd
           JOIN users u ON u.id = kd.user_id
           WHERE kd.identity_verification_id = $1 AND kd.doc_slot = $2
           LIMIT 1`,
          [caseId, requestedSlot],
        )
      : await tx.query<{
          id: string;
          user_id: string;
          customer_code: string;
          doc_slot: string;
          document_type: string;
          document_number_masked: string;
          mime_type: string;
          byte_size: number;
          sha256_checksum: string;
          encrypted_payload_b64: string;
          encryption_iv_b64: string;
          encryption_auth_tag_b64: string;
        }>(
          `SELECT kd.id, kd.user_id, u.customer_code, kd.doc_slot, kd.document_type, kd.document_number_masked,
                  kd.mime_type, kd.byte_size, kd.sha256_checksum,
                  kd.encrypted_payload_b64, kd.encryption_iv_b64, kd.encryption_auth_tag_b64
           FROM kyc_documents kd
           JOIN users u ON u.id = kd.user_id
           WHERE kd.identity_verification_id = $1
           ORDER BY CASE WHEN kd.doc_slot = 'PAN_CARD' THEN 0 ELSE 1 END ASC
           LIMIT 1`,
          [caseId],
        );

    const row = res.rows[0];
    if (!row) return null;

    await appendAuditLog(tx, {
      actorType: "ADMIN",
      actorId: auth.admin.adminId,
      action: "KYC_DOCUMENT_VIEWED",
      resourceType: "KYC_DOCUMENT",
      resourceId: row.id,
      customerId: row.user_id,
      newState: {
        caseId,
        customerCode: row.customer_code,
        docSlot: row.doc_slot,
        documentType: row.document_type,
        documentNumberMasked: row.document_number_masked,
        adminCode: auth.admin.adminCode,
      },
      reason: `Admin inspected encrypted ${row.doc_slot} (${row.document_type}) in KYC Verification Queue`,
    });

    return row;
  });

  if (!record) {
    return apiError(
      "RESOURCE_NOT_FOUND",
      requestedSlot
        ? `No uploaded ${requestedSlot === "PAN_CARD" ? "PAN Card" : "Identity Card"} found for this KYC case.`
        : "No uploaded government document found for this KYC case.",
    );
  }

  let decryptedBytes: Buffer;
  try {
    decryptedBytes = decryptKycDocument({
      encryptedPayloadB64: record.encrypted_payload_b64,
      ivB64: record.encryption_iv_b64,
      authTagB64: record.encryption_auth_tag_b64,
    });
  } catch {
    return apiError("INTERNAL_ERROR", "Unable to decrypt KYC document payload.");
  }

  const viewedAtIst = new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" });
  const watermarkLabel = `${auth.admin.adminCode} (${auth.admin.email}) | ${record.customer_code} | ${record.doc_slot} | ${viewedAtIst} IST`;

  return new NextResponse(new Uint8Array(decryptedBytes), {
    status: 200,
    headers: {
      "Content-Type": record.mime_type,
      "Content-Disposition": 'inline; filename="restricted-kyc-view"',
      "Cache-Control": "no-store, no-cache, must-revalidate, private, max-age=0",
      Pragma: "no-cache",
      Expires: "0",
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "SAMEORIGIN",
      "Referrer-Policy": "no-referrer",
      "X-KYC-Doc-Slot": record.doc_slot,
      "X-KYC-Doc-Type": record.document_type,
      "X-KYC-Doc-Masked": record.document_number_masked,
      "X-KYC-Customer-Code": record.customer_code,
      "X-KYC-Watermark": watermarkLabel,
      "X-Robots-Tag": "noindex, nofollow, noarchive",
    },
  });
}
