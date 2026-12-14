import { NextRequest } from "next/server";
import { z } from "zod";
import { apiError, apiSuccess } from "@/contracts/api";
import { withUserContext } from "@/infrastructure/db/client";
import { handleRouteError, requireCustomer } from "@/infrastructure/http/routeHelpers";
import { getSetuAAProvider } from "@/integrations/setu-aa";
import { getCurrentEnvironmentMode } from "@/integrations/financial-provider";

const AAActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("INITIATE_CONSENT"),
    purpose: z.string().min(4).max(160),
  }),
  z.object({
    action: z.literal("FETCH_OBSERVATIONS"),
    consentId: z.string().uuid(),
  }),
  z.object({
    action: z.literal("REVOKE_CONSENT"),
    consentId: z.string().uuid(),
  }),
]);

export async function GET() {
  const auth = await requireCustomer();
  if (!auth.ok) return auth.response;

  const data = await withUserContext(auth.customer.userId, async (tx) => {
    const consents = await tx.query<Record<string, unknown>>(
      `SELECT id, provider_name, provider_consent_reference, purpose_description,
              status::TEXT, granted_at::TEXT, revoked_at::TEXT, expires_at::TEXT
       FROM consent_records
       WHERE user_id = $1 AND consent_purpose = 'SETU_AA_SANDBOX'
       ORDER BY created_at DESC LIMIT 10`,
      [auth.customer.userId],
    );
    const sessions = await tx.query<Record<string, unknown>>(
      `SELECT id, consent_id, provider_session_reference, environment::TEXT, status, observed_data, fetched_at::TEXT
       FROM aa_data_sessions
       WHERE user_id = $1
       ORDER BY created_at DESC LIMIT 10`,
      [auth.customer.userId],
    );
    return {
      adapterMode: getSetuAAProvider().mode,
      boundaryNote: "Setu Account Aggregator provides consented read-only observations only. It is never custody or payment authority.",
      consents: consents.rows,
      sessions: sessions.rows,
    };
  });

  return apiSuccess(data);
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireCustomer();
    if (!auth.ok) return auth.response;
    const input = AAActionSchema.parse(await req.json());
    const adapter = getSetuAAProvider();

    if (input.action === "INITIATE_CONSENT") {
      const session = await adapter.initiateConsent({
        customerReference: auth.customer.customerCode,
        purpose: input.purpose,
        dateFrom: "2026-01-01",
        dateTo: "2026-12-31",
      });
      const rec = await withUserContext(auth.customer.userId, async (tx) => {
        const res = await tx.query<Record<string, unknown>>(
          `INSERT INTO consent_records (
             user_id, consent_purpose, provider_name, provider_consent_reference,
             notice_version, purpose_description, status, granted_at, expires_at, capture_method
           ) VALUES ($1,'SETU_AA_SANDBOX','setu-aa-sandbox',$2,'DPDP-v1.0',$3,'GRANTED',now(), now() + interval '90 days','AA_CONSENT_ARTEFACT')
           RETURNING id, provider_consent_reference, status::TEXT, granted_at::TEXT`,
          [auth.customer.userId, session.consentReference, input.purpose],
        );
        return res.rows[0];
      });
      return apiSuccess({ ...rec, isSandbox: true }, 201);
    }

    if (input.action === "FETCH_OBSERVATIONS") {
      const outcome = await withUserContext(auth.customer.userId, async (tx) => {
        const c = await tx.query<{ id: string; provider_consent_reference: string; status: string }>(
          `SELECT id, provider_consent_reference, status::TEXT FROM consent_records WHERE id = $1 AND user_id = $2`,
          [input.consentId, auth.customer.userId],
        );
        if (c.rows.length === 0) return { notFound: true as const };
        if (c.rows[0].status !== "GRANTED") return { revoked: true as const };

        const dataSess = await adapter.createDataSession(c.rows[0].provider_consent_reference);
        const obs = await adapter.fetchFinancialInformation(dataSess.dataSessionId);

        const ins = await tx.query<Record<string, unknown>>(
          `INSERT INTO aa_data_sessions (
             user_id, consent_id, provider_session_reference, environment, status, observed_data, fetched_at
           ) VALUES ($1,$2,$3,$4,'COMPLETED',$5::jsonb,now())
           RETURNING id, provider_session_reference, status, observed_data, fetched_at::TEXT`,
          [auth.customer.userId, input.consentId, dataSess.dataSessionId, getCurrentEnvironmentMode(), JSON.stringify(obs)],
        );
        return { data: ins.rows[0] };
      });
      if ("notFound" in outcome) return apiError("RESOURCE_NOT_FOUND", "AA consent record not found.");
      if ("revoked" in outcome) return apiError("CONSENT_REQUIRED", "AA consent has been revoked or expired.");
      return apiSuccess(outcome.data, 201);
    }

    if (input.action === "REVOKE_CONSENT") {
      await withUserContext(auth.customer.userId, (tx) =>
        tx.query(
          `UPDATE consent_records SET status = 'REVOKED', revoked_at = now() WHERE id = $1 AND user_id = $2`,
          [input.consentId, auth.customer.userId],
        ),
      );
      return apiSuccess({ revoked: input.consentId });
    }

    return apiError("INVALID_REQUEST", "Unsupported AA action.");
  } catch (err) {
    return handleRouteError(err);
  }
}
