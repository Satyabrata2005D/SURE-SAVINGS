import { NextRequest } from "next/server";
import { ZodError } from "zod";
import { apiError } from "../../contracts/api";
import { ensureDemoSeeded } from "../db/seed";
import {
  getAuthenticatedAdmin,
  getAuthenticatedCustomer,
  type AuthenticatedAdmin,
  type AuthenticatedCustomer,
} from "../security/session";

export async function requireCustomer(): Promise<
  { ok: true; customer: AuthenticatedCustomer } | { ok: false; response: ReturnType<typeof apiError> }
> {
  await ensureDemoSeeded();
  const customer = await getAuthenticatedCustomer();
  if (!customer) {
    return {
      ok: false,
      response: apiError("UNAUTHENTICATED", "Customer authentication required."),
    };
  }
  return { ok: true, customer };
}

export async function requireAdmin(allowedRoles?: string[]): Promise<
  { ok: true; admin: AuthenticatedAdmin } | { ok: false; response: ReturnType<typeof apiError> }
> {
  await ensureDemoSeeded();
  const admin = await getAuthenticatedAdmin();
  if (!admin) {
    return {
      ok: false,
      response: apiError("UNAUTHENTICATED", "Isolated administrative authentication required."),
    };
  }
  if (
    allowedRoles &&
    allowedRoles.length > 0 &&
    !admin.roles.includes("SUPER_ADMIN") &&
    !admin.roles.some((r) => allowedRoles.includes(r))
  ) {
    return {
      ok: false,
      response: apiError("FORBIDDEN", "Insufficient administrative role permission."),
    };
  }
  return { ok: true, admin };
}

export function getIdempotencyKey(req: NextRequest): string | null {
  return req.headers.get("idempotency-key") ?? req.headers.get("Idempotency-Key");
}

export function handleRouteError(err: unknown) {
  if (err instanceof ZodError) {
    return apiError("INVALID_REQUEST", err.issues[0]?.message ?? "Invalid request payload", {
      issues: err.issues,
    });
  }
  const msg = err instanceof Error ? err.message : "Unexpected error";
  if (msg.includes("CYCLE_ERROR")) return apiError("HIERARCHY_CYCLE", msg);
  if (msg.includes("OWNERSHIP_ERROR") || msg.includes("NOT_OWNER")) return apiError("NOT_OWNER", msg);
  if (msg.includes("LEDGER_IMBALANCE")) return apiError("LEDGER_IMBALANCE", msg);
  if (msg.includes("Maximum of seven active admin seats reached")) {
    return apiError("SEVEN_SEATS_FULL", msg);
  }
  if (msg.includes("SAME_APPROVER")) return apiError("SAME_APPROVER", msg);
  if (msg.includes("INVALID_STATE_TRANSITION")) return apiError("INVALID_STATE_TRANSITION", msg);
  if (msg.includes("OVERPAYMENT")) return apiError("OVERPAYMENT", msg);
  if (msg.includes("CHILD_PROTECTION_VIOLATION")) return apiError("CHILD_PROTECTION_VIOLATION", msg);
  if (msg.includes("NO_CONSENT")) return apiError("NO_CONSENT", msg);
  if (msg.includes("PREVIEW_NOT_APPROVED")) return apiError("PREVIEW_NOT_APPROVED", msg);
  if (msg.includes("UIDAI_POLICY_BLOCK")) return apiError("INVALID_REQUEST", msg);
  if (msg.includes("EMAIL_IMMUTABLE")) return apiError("FORBIDDEN", msg);
  if (msg.includes("tracking mode cannot")) return apiError("PROVIDER_UNAVAILABLE", msg);
  console.error("[API ERROR]", err);
  return apiError("INTERNAL_ERROR", msg);
}
