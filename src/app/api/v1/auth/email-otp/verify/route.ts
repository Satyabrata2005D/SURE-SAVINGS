import { NextRequest } from "next/server";
import { z } from "zod";
import { apiError, apiSuccess } from "@/contracts/api";
import { ensureDemoSeeded } from "@/infrastructure/db/seed";
import { handleRouteError, requireCustomer } from "@/infrastructure/http/routeHelpers";
import { verifyEmailOtpChallenge } from "@/infrastructure/auth/emailOtpService";
import {
  ADMIN_REG_EMAIL_PROOF_COOKIE,
  getRequestContextHints,
  REG_EMAIL_PROOF_COOKIE,
  setVerificationProofCookie,
} from "@/infrastructure/auth/verificationProofs";

const VerifyEmailOtpSchema = z.object({
  email: z.string().email("Enter a valid email address."),
  otpCode: z.string().regex(/^\d{6}$/, "Enter the 6-digit numeric OTP code sent to your email."),
  purpose: z
    .enum(["REGISTER_EMAIL", "EMAIL_VERIFY", "REGISTER_ADMIN_EMAIL", "ADMIN_LOGIN_MFA"])
    .default("REGISTER_EMAIL"),
  challengeId: z.string().uuid().optional(),
});

export async function POST(req: NextRequest) {
  try {
    await ensureDemoSeeded();
    const input = VerifyEmailOtpSchema.parse(await req.json());

    let userId: string | undefined;
    if (input.purpose === "EMAIL_VERIFY") {
      const auth = await requireCustomer();
      if (!auth.ok) return auth.response;
      userId = auth.customer.userId;
    }

    const { ipAddress, sessionHint } = getRequestContextHints(req);
    const result = await verifyEmailOtpChallenge({
      email: input.email,
      otpCode: input.otpCode,
      purpose: input.purpose,
      challengeId: input.challengeId,
      userId,
      ipAddress,
      sessionHint,
    });

    if (!result.ok) {
      return apiError(
        result.code,
        result.message,
        result.remainingAttempts !== undefined ? { remainingAttempts: result.remainingAttempts } : undefined,
      );
    }

    if (input.purpose === "REGISTER_EMAIL") {
      await setVerificationProofCookie(REG_EMAIL_PROOF_COOKIE, result.verifiedEmailProof);
    } else if (input.purpose === "REGISTER_ADMIN_EMAIL") {
      await setVerificationProofCookie(ADMIN_REG_EMAIL_PROOF_COOKIE, result.verifiedEmailProof);
    }

    return apiSuccess({
      verified: true,
      challengeId: result.challengeId,
      email: result.email,
      emailMasked: result.emailMasked,
      verifiedAt: result.verifiedAt,
      verifiedEmailProof: result.verifiedEmailProof,
    });
  } catch (err) {
    return handleRouteError(err);
  }
}
