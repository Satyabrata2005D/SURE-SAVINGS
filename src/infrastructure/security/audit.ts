import crypto from "node:crypto";
import type { DbExecutor } from "../db/client";

export interface AuditAppendInput {
  chainId?: string;
  actorType: "CUSTOMER" | "ADMIN" | "SYSTEM" | "PROVIDER";
  actorId?: string | null;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  customerId?: string | null;
  previousState?: Record<string, unknown> | null;
  newState?: Record<string, unknown> | null;
  reason?: string | null;
  metadata?: Record<string, unknown> | null;
}

function canonicalizeJson(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalizeJson);
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(record).sort()) {
      sorted[key] = canonicalizeJson(record[key]);
    }
    return sorted;
  }
  return value;
}

function buildCanonicalAuditPayload(params: {
  chainId: string;
  sequenceNumber: number;
  prevHashHex: string;
  actorType: string;
  actorId: string | null;
  action: string;
  resourceType: string;
  resourceId: string | null;
  customerId: string | null;
  previousState: unknown;
  newState: unknown;
  reason: string | null;
  occurredAtIso: string;
}): string {
  return JSON.stringify({
    chainId: params.chainId,
    sequenceNumber: params.sequenceNumber,
    prevHashHex: params.prevHashHex,
    actorType: params.actorType,
    actorId: params.actorId,
    action: params.action,
    resourceType: params.resourceType,
    resourceId: params.resourceId,
    customerId: params.customerId,
    previousState: canonicalizeJson(params.previousState),
    newState: canonicalizeJson(params.newState),
    reason: params.reason,
    occurredAt: params.occurredAtIso,
  });
}

/**
 * Section 3.11: Tamper-evident hash-chained audit record appender.
 * Must be invoked inside an active DB transaction.
 */
export async function appendAuditLog(tx: DbExecutor, input: AuditAppendInput): Promise<{
  id: string;
  sequenceNumber: number;
  recordHashHex: string;
}> {
  const chainId = input.chainId ?? "primary";

  await tx.query(
    `INSERT INTO audit_chain_heads (chain_id, last_sequence, last_hash)
     VALUES ($1, 0, NULL)
     ON CONFLICT (chain_id) DO NOTHING`,
    [chainId],
  );

  const headRes = await tx.query<{ last_sequence: string | number; last_hash: Buffer | null }>(
    `SELECT last_sequence, last_hash
     FROM audit_chain_heads
     WHERE chain_id = $1
     FOR UPDATE`,
    [chainId],
  );

  const prevSeq = Number(headRes.rows[0]?.last_sequence ?? 0);
  const nextSeq = prevSeq + 1;
  const prevHashBuf = headRes.rows[0]?.last_hash ?? null;
  const prevHashHex = prevHashBuf ? Buffer.from(prevHashBuf).toString("hex") : "GENESIS";

  const occurredAt = new Date().toISOString();
  const normalizedPrevState = input.previousState ? canonicalizeJson(input.previousState) : null;
  const normalizedNewState = input.newState ? canonicalizeJson(input.newState) : null;
  const canonicalPayload = buildCanonicalAuditPayload({
    chainId,
    sequenceNumber: nextSeq,
    prevHashHex,
    actorType: input.actorType,
    actorId: input.actorId ?? null,
    action: input.action,
    resourceType: input.resourceType,
    resourceId: input.resourceId ?? null,
    customerId: input.customerId ?? null,
    previousState: normalizedPrevState,
    newState: normalizedNewState,
    reason: input.reason ?? null,
    occurredAtIso: occurredAt,
  });

  const recordHash = crypto.createHash("sha256").update(canonicalPayload, "utf8").digest();
  const mergedMetadata = {
    ...(input.metadata ?? {}),
    _hashVersion: 2,
    _occurredAtIso: occurredAt,
  };

  const ins = await tx.query<{ id: string }>(
    `INSERT INTO audit_logs (
      chain_id, sequence_number, actor_type, actor_id, action, resource_type, resource_id,
      customer_id, previous_state, new_state, reason, metadata, occurred_at, prev_hash, record_hash
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10::jsonb,$11,$12::jsonb,$13,$14,$15)
    RETURNING id`,
    [
      chainId,
      nextSeq,
      input.actorType,
      input.actorId ?? null,
      input.action,
      input.resourceType,
      input.resourceId ?? null,
      input.customerId ?? null,
      normalizedPrevState ? JSON.stringify(normalizedPrevState) : null,
      normalizedNewState ? JSON.stringify(normalizedNewState) : null,
      input.reason ?? null,
      JSON.stringify(mergedMetadata),
      occurredAt,
      prevHashBuf,
      recordHash,
    ],
  );

  await tx.query(
    `UPDATE audit_chain_heads
     SET last_sequence = $2, last_hash = $3, updated_at = now()
     WHERE chain_id = $1`,
    [chainId, nextSeq, recordHash],
  );

  return {
    id: ins.rows[0].id,
    sequenceNumber: nextSeq,
    recordHashHex: recordHash.toString("hex"),
  };
}

/**
 * Verifies every hash link AND (for v2 rows) recomputes SHA-256 over the canonical row payload
 * to detect in-place tampering of audit columns (Section 10.6.1).
 */
export async function verifyAuditHashChain(tx: DbExecutor, chainId = "primary"): Promise<{
  valid: boolean;
  checkedCount: number;
  contentVerifiedCount: number;
  legacyLinkOnlyCount: number;
  brokenAtSequence: number | null;
  reason?: "PREV_HASH_MISMATCH" | "PAYLOAD_HASH_MISMATCH";
}> {
  const rows = await tx.query<{
    sequence_number: string | number;
    actor_type: string;
    actor_id: string | null;
    action: string;
    resource_type: string;
    resource_id: string | null;
    customer_id: string | null;
    previous_state: unknown;
    new_state: unknown;
    reason: string | null;
    metadata: Record<string, unknown> | null;
    occurred_at: string | Date;
    prev_hash: Buffer | null;
    record_hash: Buffer;
  }>(
    `SELECT sequence_number, actor_type, actor_id, action, resource_type, resource_id,
            customer_id, previous_state, new_state, reason, metadata, occurred_at, prev_hash, record_hash
     FROM audit_logs
     WHERE chain_id = $1
     ORDER BY sequence_number ASC`,
    [chainId],
  );

  let expectedPrevHex: string | null = null;
  let contentVerifiedCount = 0;
  let legacyLinkOnlyCount = 0;

  for (const row of rows.rows) {
    const seq = Number(row.sequence_number);
    const actualPrevHex = row.prev_hash ? Buffer.from(row.prev_hash).toString("hex") : null;
    if (actualPrevHex !== expectedPrevHex) {
      return {
        valid: false,
        checkedCount: seq,
        contentVerifiedCount,
        legacyLinkOnlyCount,
        brokenAtSequence: seq,
        reason: "PREV_HASH_MISMATCH",
      };
    }

    const storedHashHex = Buffer.from(row.record_hash).toString("hex");
    const meta = row.metadata ?? null;
    if (meta && meta._hashVersion === 2 && typeof meta._occurredAtIso === "string") {
      const recomputedPayload = buildCanonicalAuditPayload({
        chainId,
        sequenceNumber: seq,
        prevHashHex: actualPrevHex ?? "GENESIS",
        actorType: row.actor_type,
        actorId: row.actor_id,
        action: row.action,
        resourceType: row.resource_type,
        resourceId: row.resource_id,
        customerId: row.customer_id,
        previousState: row.previous_state ?? null,
        newState: row.new_state ?? null,
        reason: row.reason ?? null,
        occurredAtIso: String(meta._occurredAtIso),
      });
      const recomputedHex: string = crypto
        .createHash("sha256")
        .update(recomputedPayload, "utf8")
        .digest("hex");

      if (recomputedHex !== storedHashHex) {
        return {
          valid: false,
          checkedCount: seq,
          contentVerifiedCount,
          legacyLinkOnlyCount,
          brokenAtSequence: seq,
          reason: "PAYLOAD_HASH_MISMATCH",
        };
      }
      contentVerifiedCount++;
    } else {
      legacyLinkOnlyCount++;
    }

    expectedPrevHex = storedHashHex;
  }

  return {
    valid: true,
    checkedCount: rows.rows.length,
    contentVerifiedCount,
    legacyLinkOnlyCount,
    brokenAtSequence: null,
  };
}
