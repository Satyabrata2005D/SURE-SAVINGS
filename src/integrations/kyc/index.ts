import crypto from "node:crypto";
import { containsRawAadhaarNumber, maskAadhaarOrId } from "../../infrastructure/security/crypto";

export type SupportedDocumentType = "DIGILOCKER_TOKEN" | "PAN" | "VOTER_ID" | "DRIVING_LICENCE" | "PASSPORT" | "AADHAAR_OFFLINE_TOKEN";

export interface VerificationSession {
  providerName: string;
  providerCaseReference: string;
  providerTokenReference: string;
  maskedIdentifier: string;
  status: "SUBMITTED" | "UNDER_REVIEW";
  redirectUrl: string;
}

/**
 * Section 9.6: UIDAI-Compliant Identity Provider Abstraction.
 * Enforces ZERO raw Aadhaar image or unmasked 12-digit Aadhaar storage.
 */
export function initiateTokenizedKycSession(params: {
  documentType: SupportedDocumentType;
  verificationMethod: "DIGILOCKER" | "OFFLINE_XML_TOKEN" | "DOCUMENT_TOKEN";
  referenceHint: string;
}): VerificationSession {
  if (containsRawAadhaarNumber(params.referenceHint)) {
    throw new Error(
      "UIDAI_POLICY_BLOCK: SURE SAVINGS never accepts or stores raw 12-digit Aadhaar numbers or document images. Use masked reference or provider token.",
    );
  }
  const caseRef = `KYC-${crypto.randomUUID().slice(0, 10).toUpperCase()}`;
  const tokenRef = `TOK-${crypto.randomBytes(6).toString("hex").toUpperCase()}`;

  return {
    providerName: params.verificationMethod === "DIGILOCKER" ? "digilocker-sandbox" : "authorized-kyc-gateway",
    providerCaseReference: caseRef,
    providerTokenReference: tokenRef,
    maskedIdentifier: maskAadhaarOrId(params.referenceHint),
    status: "UNDER_REVIEW",
    redirectUrl: `/app/profile/identity?case=${encodeURIComponent(caseRef)}`,
  };
}
