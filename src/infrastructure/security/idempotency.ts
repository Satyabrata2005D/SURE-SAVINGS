import type { DbExecutor } from "../db/client";
import { sha256Hex } from "./crypto";

export interface IdempotencyCheckResult {
  hit: boolean;
  conflict: boolean;
  responseStatus?: number;
  responseBody?: unknown;
}

export async function beginIdempotentOperation(
  tx: DbExecutor,
  params: {
    actorReference: string;
    operationName: string;
    idempotencyKey: string | null;
    requestBody: unknown;
  },
): Promise<IdempotencyCheckResult> {
  if (!params.idempotencyKey) {
    return { hit: false, conflict: false };
  }
  const requestHash = sha256Hex(JSON.stringify(params.requestBody ?? {}));
  const existing = await tx.query<{
    request_hash: string;
    response_status: number | null;
    response_body: unknown;
    processing_state: string;
  }>(
    `SELECT request_hash, response_status, response_body, processing_state
     FROM idempotency_keys
     WHERE actor_reference = $1 AND operation_name = $2 AND idempotency_key = $3
     FOR UPDATE`,
    [params.actorReference, params.operationName, params.idempotencyKey],
  );

  if (existing.rows.length > 0) {
    const row = existing.rows[0];
    if (row.request_hash !== requestHash) {
      return { hit: false, conflict: true };
    }
    if (row.processing_state === "COMPLETED" && row.response_status) {
      return {
        hit: true,
        conflict: false,
        responseStatus: row.response_status,
        responseBody: row.response_body,
      };
    }
  } else {
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    await tx.query(
      `INSERT INTO idempotency_keys (actor_reference, operation_name, idempotency_key, request_hash, processing_state, expires_at)
       VALUES ($1, $2, $3, $4, 'PROCESSING', $5)`,
      [params.actorReference, params.operationName, params.idempotencyKey, requestHash, expiresAt],
    );
  }

  return { hit: false, conflict: false };
}

export async function completeIdempotentOperation(
  tx: DbExecutor,
  params: {
    actorReference: string;
    operationName: string;
    idempotencyKey: string | null;
    responseStatus: number;
    responseBody: unknown;
  },
): Promise<void> {
  if (!params.idempotencyKey) return;
  await tx.query(
    `UPDATE idempotency_keys
     SET processing_state = 'COMPLETED', response_status = $4, response_body = $5::jsonb, completed_at = now()
     WHERE actor_reference = $1 AND operation_name = $2 AND idempotency_key = $3`,
    [
      params.actorReference,
      params.operationName,
      params.idempotencyKey,
      params.responseStatus,
      JSON.stringify(params.responseBody),
    ],
  );
}
