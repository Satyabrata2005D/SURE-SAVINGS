import { NextRequest } from "next/server";
import { apiSuccess } from "@/contracts/api";
import { handleRouteError } from "@/infrastructure/http/routeHelpers";
import { getEmailOtpPolicy } from "@/infrastructure/auth/emailOtpService";
import { validateSmtpEnvironment, verifySmtpConnection } from "@/infrastructure/notifications/emailAdapter";

export async function GET(req: NextRequest) {
  try {
    const emailOtpPolicy = getEmailOtpPolicy();
    const smtpValidation = validateSmtpEnvironment();
    const runSmtpProbe = req.nextUrl.searchParams.get("verifySmtp") === "1";

    const smtpReport = runSmtpProbe
      ? await verifySmtpConnection()
      : {
          configured: smtpValidation.ok,
          missingEnvVars: smtpValidation.missingEnvVars,
          host: process.env.SMTP_HOST?.trim() || null,
          port: Number(process.env.SMTP_PORT || 587) || null,
          tlsMode: smtpValidation.ok
            ? smtpValidation.config?.secure
              ? ("TLS" as const)
              : ("STARTTLS" as const)
            : ("UNCONFIGURED" as const),
          diagnosticMessage: smtpValidation.invalidSenderIssue
            ? smtpValidation.invalidSenderIssue
            : smtpValidation.ok
              ? "SMTP environment variables configured. Pass ?verifySmtp=1 to test live STARTTLS authentication."
              : `Missing or placeholder SMTP environment variable(s): ${smtpValidation.missingEnvVars.join(", ")}.`,
        };

    return apiSuccess({
      emailOtpPolicy: {
        ...emailOtpPolicy,
        hmacSecretConfigured: Boolean(
          process.env.OTP_HMAC_SECRET?.trim() || process.env.SESSION_SECRET?.trim(),
        ),
      },
      smtp: smtpReport,
    });
  } catch (err) {
    return handleRouteError(err);
  }
}
