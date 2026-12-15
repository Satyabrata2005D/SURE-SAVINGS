import { NextRequest } from "next/server";
import { z } from "zod";
import { apiError, apiSuccess } from "@/contracts/api";
import { ensureDemoSeeded } from "@/infrastructure/db/seed";
import { handleRouteError, requireCustomer } from "@/infrastructure/http/routeHelpers";
import { sendEmailOtpChallenge } from "@/infrastructure/auth/emailOtpService";
import { getRequestContextHints } from "@/infrastructure/auth/verificationProofs";

const SendEmailOtpSchema = z.object({
  email: z.string().email("Enter a valid email address."),
  purpose: z
    .enum(["REGISTER_EMAIL", "EMAIL_VERIFY", "REGISTER_ADMIN_EMAIL", "ADMIN_LOGIN_MFA"])
    .default("REGISTER_EMAIL"),
});

export async function POST(req: NextRequest) {
  try {
    await ensureDemoSeeded();
    const input = SendEmailOtpSchema.parse(await req.json());

    let userId: string | undefined;
    if (input.purpose === "EMAIL_VERIFY") {
      const auth = await requireCustomer();
      if (!auth.ok) return auth.response;
      userId = auth.customer.userId;
    }

    const { ipAddress, sessionHint } = getRequestContextHints(req);
    const result = await sendEmailOtpChallenge({
      email: input.email,
      purpose: input.purpose,
      userId,
      ipAddress,
      sessionHint,
    });

    if (!result.ok) {
      const details: Record<string, unknown> = {};
      if (result.retryAfterSeconds) details.retryAfterSeconds = result.retryAfterSeconds;
      if (result.missingEnvVars?.length) details.missingEnvVars = result.missingEnvVars;
      if (result.smtpCategory) details.smtpCategory = result.smtpCategory;
      return apiError(
        result.code,
        result.message,
        Object.keys(details).length > 0 ? details : undefined,
      );
    }

    return apiSuccess({
      challengeId: result.challengeId,
      emailMasked: result.emailMasked,
      expiresAt: result.expiresAt,
      resendAvailableAt: result.resendAvailableAt,
      cooldownSeconds: result.cooldownSeconds,
    });
  } catch (err) {
    return handleRouteError(err);
  }
}
