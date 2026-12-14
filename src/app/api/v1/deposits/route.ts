import { NextRequest } from "next/server";
import { z } from "zod";
import crypto from "node:crypto";
import { apiError, apiSuccess, PositivePaiseStringSchema } from "@/contracts/api";
import { withUserContext } from "@/infrastructure/db/client";
import { getIdempotencyKey, handleRouteError, requireCustomer } from "@/infrastructure/http/routeHelpers";
import { getCurrentEnvironmentMode, getFinancialProvider } from "@/integrations/financial-provider";
import { computeAndSnapshotSixBalances } from "@/infrastructure/ledger/ledgerService";
import { beginIdempotentOperation, completeIdempotentOperation } from "@/infrastructure/security/idempotency";

const CreateDepositSchema = z.object({
  destinationType: z.enum(["GOAL", "EMERGENCY_POCKET", "PROTECTED_COMMITMENT"]),
  destinationId: z.string().uuid(),
  amountPaise: PositivePaiseStringSchema,
  providerMode: z.enum(["TRACKING_ONLY", "SIMULATED"]).default("SIMULATED"),
});

export async function GET() {
  const auth = await requireCustomer();
  if (!auth.ok) return auth.response;

  const intents = await withUserContext(auth.customer.userId, async (tx) => {
    const res = await tx.query<Record<string, unknown>>(
      `SELECT id, goal_id, emergency_pocket_id, protected_commitment_id, amount_paise::TEXT,
              provider_name, provider_intent_reference, environment::TEXT, status::TEXT,
              initiated_at::TEXT, confirmed_at::TEXT, failed_at::TEXT
       FROM deposit_intents
       WHERE user_id = $1
       ORDER BY initiated_at DESC LIMIT 50`,
      [auth.customer.userId],
    );
    return res.rows;
  });

  return apiSuccess({
    environment: getCurrentEnvironmentMode(),
    intents,
  });
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireCustomer();
    if (!auth.ok) return auth.response;
    const body = await req.json();
    const input = CreateDepositSchema.parse(body);
    const idempotencyKey = getIdempotencyKey(req) ?? `DEP-${crypto.randomUUID()}`;

    const provider = getFinancialProvider(input.providerMode);
    if (!provider.capabilities.canInitiateDeposit) {
      return apiError(
        "PROVIDER_UNAVAILABLE",
        "Customer funds remain in their own bank; Model A tracking mode cannot initiate deposits.",
      );
    }

    const instructionId = crypto.randomUUID();
    const providerTx = await provider.createDepositIntent({
      instructionId,
      customerReference: auth.customer.customerCode,
      amountPaise: BigInt(input.amountPaise),
      currency: "INR",
      purpose:
        input.destinationType === "EMERGENCY_POCKET"
          ? "EMERGENCY_DEPOSIT"
          : input.destinationType === "PROTECTED_COMMITMENT"
          ? "COMMITMENT_DEPOSIT"
          : "GOAL_DEPOSIT",
      idempotencyKey,
    });

    const res = await withUserContext(auth.customer.userId, async (tx) => {
      const idem = await beginIdempotentOperation(tx, {
        actorReference: auth.customer.userId,
        operationName: "DEPOSIT_INTENT",
        idempotencyKey,
        requestBody: body,
      });
      if (idem.conflict) return { conflict: true as const };
      if (idem.hit) return { cached: idem.responseBody };

      const goalId = input.destinationType === "GOAL" ? input.destinationId : null;
      const pocketId = input.destinationType === "EMERGENCY_POCKET" ? input.destinationId : null;
      const commitId = input.destinationType === "PROTECTED_COMMITMENT" ? input.destinationId : null;

      const ins = await tx.query<Record<string, unknown>>(
        `INSERT INTO deposit_intents (
           id, user_id, goal_id, emergency_pocket_id, protected_commitment_id,
           amount_paise, provider_name, provider_intent_reference, environment, status, idempotency_key
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'PENDING',$10)
         RETURNING id, amount_paise::TEXT, provider_name, provider_intent_reference, environment::TEXT, status::TEXT`,
        [
          instructionId,
          auth.customer.userId,
          goalId,
          pocketId,
          commitId,
          input.amountPaise,
          provider.providerId,
          providerTx.providerReference,
          providerTx.environment,
          idempotencyKey,
        ],
      );

      await computeAndSnapshotSixBalances(tx, auth.customer.userId, true);
      const payload = {
        ...ins.rows[0],
        isSimulated: providerTx.isSimulated,
        disclosure:
          "SIMULATED sandbox deposit intent awaiting simulated provider webhook confirmation. Not a real bank transfer.",
      };
      await completeIdempotentOperation(tx, {
        actorReference: auth.customer.userId,
        operationName: "DEPOSIT_INTENT",
        idempotencyKey,
        responseStatus: 201,
        responseBody: payload,
      });

      return { payload };
    });

    if ("conflict" in res) return apiError("IDEMPOTENCY_CONFLICT", "Idempotency key reused.");
    if ("cached" in res) return apiSuccess(res.cached, 200);
    return apiSuccess(res.payload, 201);
  } catch (err) {
    return handleRouteError(err);
  }
}
