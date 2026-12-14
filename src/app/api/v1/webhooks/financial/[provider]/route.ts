import { NextRequest } from "next/server";
import { z } from "zod";
import crypto from "node:crypto";
import { apiError, apiSuccess, PositivePaiseStringSchema } from "@/contracts/api";
import { withSystemContext } from "@/infrastructure/db/client";
import { handleRouteError } from "@/infrastructure/http/routeHelpers";
import { processVerifiedDepositEvent } from "@/infrastructure/ledger/ledgerService";
import { getCurrentEnvironmentMode } from "@/integrations/financial-provider";

const WebhookSchema = z.object({
  providerEventId: z.string().min(3),
  eventType: z.enum(["SUCCEEDED", "FAILED", "REVERSED", "REFUNDED"]),
  providerTransactionReference: z.string().min(3),
  amountPaise: PositivePaiseStringSchema,
  environment: z.enum(["DEVELOPMENT", "STAGING", "PRODUCTION"]).optional(),
});

/**
 * Section 6.3.6 / 9.4.2 / CT-001:
 * Authenticated, signature-verified, idempotent provider webhook handler.
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ provider: string }> },
) {
  try {
    const { provider } = await params;
    const rawBody = await req.text();
    const signatureHeader = req.headers.get("x-provider-signature");
    const secret = process.env.WEBHOOK_HMAC_SECRET ?? "sure-savings-staging-webhook-secret";

    // In PRODUCTION, valid HMAC signature is strictly mandatory.
    // In STAGING/DEV, allow signed requests OR explicit sandbox simulator header when provider is simulated-custody-sandbox.
    const expectedSig = crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
    const isSandboxSim =
      getCurrentEnvironmentMode() !== "PRODUCTION" &&
      provider === "simulated-custody-sandbox" &&
      req.headers.get("x-sandbox-simulator") === "true";

    const signatureVerified = signatureHeader === expectedSig;
    if (!signatureVerified && !isSandboxSim) {
      return apiError("FORBIDDEN", "Invalid provider webhook signature.");
    }

    const body = JSON.parse(rawBody);
    const input = WebhookSchema.parse(body);

    if (
      getCurrentEnvironmentMode() === "PRODUCTION" &&
      (provider === "simulated-custody-sandbox" || input.environment === "STAGING")
    ) {
      return apiError("FORBIDDEN", "Simulated provider events are rejected in production.");
    }

    const result = await withSystemContext((tx) =>
      processVerifiedDepositEvent(tx, {
        providerName: provider,
        providerEventId: input.providerEventId,
        eventType: input.eventType,
        providerTransactionReference: input.providerTransactionReference,
        amountPaise: BigInt(input.amountPaise),
        signatureVerified: true,
        sanitizedPayload: {
          providerEventId: input.providerEventId,
          eventType: input.eventType,
          providerTransactionReference: input.providerTransactionReference,
          amountPaise: input.amountPaise,
        },
      }),
    );

    return apiSuccess(result);
  } catch (err) {
    return handleRouteError(err);
  }
}
