import { NextRequest } from "next/server";
import { z } from "zod";
import crypto from "node:crypto";
import { apiError, apiSuccess } from "@/contracts/api";
import { withUserContext } from "@/infrastructure/db/client";
import { handleRouteError, requireCustomer } from "@/infrastructure/http/routeHelpers";
import { appendAuditLog } from "@/infrastructure/security/audit";

const ExtrasActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("MARK_NOTIFICATION_READ"), notificationId: z.string().uuid() }),
  z.object({
    action: z.literal("CREATE_TICKET"),
    categoryLabel: z.string().min(2).max(100),
    description: z.string().min(10).max(800),
    priority: z.enum(["LOW", "NORMAL", "HIGH", "URGENT"]).default("NORMAL"),
  }),
  z.object({
    action: z.literal("TOGGLE_CONSENT"),
    consentPurpose: z.string().min(2).max(80),
    grant: z.boolean(),
  }),
  z.object({
    action: z.literal("CREATE_RIGHTS_REQUEST"),
    requestType: z.enum(["ACCESS", "CORRECTION", "ERASURE", "GRIEVANCE", "NOMINATION"]),
    details: z.string().min(5).max(500),
  }),
]);

export async function GET() {
  const auth = await requireCustomer();
  if (!auth.ok) return auth.response;

  const data = await withUserContext(auth.customer.userId, async (tx) => {
    const notifications = await tx.query<Record<string, unknown>>(
      `SELECT id, notification_type, title, message, language_code, channel, delivery_status,
              read_at::TEXT, created_at::TEXT
       FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 30`,
      [auth.customer.userId],
    );
    const tickets = await tx.query<Record<string, unknown>>(
      `SELECT id, ticket_reference, category_label, description, status, priority, resolution_summary,
              created_at::TEXT, resolved_at::TEXT
       FROM support_tickets WHERE user_id = $1 AND archived_at IS NULL ORDER BY created_at DESC`,
      [auth.customer.userId],
    );
    const consents = await tx.query<Record<string, unknown>>(
      `SELECT id, consent_purpose, notice_version, purpose_description, status::TEXT,
              granted_at::TEXT, revoked_at::TEXT
       FROM consent_records WHERE user_id = $1 ORDER BY created_at DESC`,
      [auth.customer.userId],
    );
    const rightsRequests = await tx.query<Record<string, unknown>>(
      `SELECT id, request_type, details, status, resolution_notes, created_at::TEXT
       FROM privacy_rights_requests WHERE user_id = $1 ORDER BY created_at DESC`,
      [auth.customer.userId],
    );

    return {
      notifications: notifications.rows,
      tickets: tickets.rows,
      consents: consents.rows,
      rightsRequests: rightsRequests.rows,
    };
  });

  return apiSuccess(data);
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireCustomer();
    if (!auth.ok) return auth.response;
    const input = ExtrasActionSchema.parse(await req.json());

    if (input.action === "MARK_NOTIFICATION_READ") {
      await withUserContext(auth.customer.userId, (tx) =>
        tx.query(`UPDATE notifications SET read_at = now(), delivery_status = 'READ' WHERE id = $1 AND user_id = $2`, [
          input.notificationId,
          auth.customer.userId,
        ]),
      );
      return apiSuccess({ read: input.notificationId });
    }

    if (input.action === "CREATE_TICKET") {
      const ticket = await withUserContext(auth.customer.userId, async (tx) => {
        const ref = `TKT-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
        const res = await tx.query<Record<string, unknown>>(
          `INSERT INTO support_tickets (ticket_reference, user_id, category_label, description, status, priority)
           VALUES ($1,$2,$3,$4,'OPEN',$5)
           RETURNING id, ticket_reference, category_label, status, priority, created_at::TEXT`,
          [ref, auth.customer.userId, input.categoryLabel.trim(), input.description.trim(), input.priority],
        );
        return res.rows[0];
      });
      return apiSuccess(ticket, 201);
    }

    if (input.action === "TOGGLE_CONSENT") {
      const updated = await withUserContext(auth.customer.userId, async (tx) => {
        if (input.grant) {
          const ins = await tx.query<Record<string, unknown>>(
            `INSERT INTO consent_records (user_id, consent_purpose, notice_version, purpose_description, status, granted_at, capture_method)
             VALUES ($1,$2,'DPDP-v1.0',$3,'GRANTED',now(),'PRIVACY_CENTER')
             RETURNING id, consent_purpose, status::TEXT, granted_at::TEXT`,
            [auth.customer.userId, input.consentPurpose, `Customer granted consent for ${input.consentPurpose}`],
          );
          return ins.rows[0];
        }
        await tx.query(
          `UPDATE consent_records SET status = 'REVOKED', revoked_at = now()
           WHERE user_id = $1 AND consent_purpose = $2 AND status = 'GRANTED'`,
          [auth.customer.userId, input.consentPurpose],
        );
        return { consentPurpose: input.consentPurpose, status: "REVOKED" };
      });
      return apiSuccess(updated);
    }

    if (input.action === "CREATE_RIGHTS_REQUEST") {
      const row = await withUserContext(auth.customer.userId, async (tx) => {
        const res = await tx.query<Record<string, unknown>>(
          `INSERT INTO privacy_rights_requests (user_id, request_type, details, status)
           VALUES ($1,$2,$3,'SUBMITTED')
           RETURNING id, request_type, status, created_at::TEXT`,
          [auth.customer.userId, input.requestType, input.details.trim()],
        );
        await appendAuditLog(tx, {
          actorType: "CUSTOMER",
          actorId: auth.customer.userId,
          action: `DPDP_RIGHTS_${input.requestType}_SUBMITTED`,
          resourceType: "PRIVACY_RIGHTS_REQUEST",
          resourceId: String(res.rows[0].id),
          customerId: auth.customer.userId,
          newState: { requestType: input.requestType },
        });
        return res.rows[0];
      });
      return apiSuccess(row, 201);
    }

    return apiError("INVALID_REQUEST", "Unsupported action.");
  } catch (err) {
    return handleRouteError(err);
  }
}
