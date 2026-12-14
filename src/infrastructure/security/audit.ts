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
  const canonicalPayload = JSON.stringify({
    chainId,
    sequenceNumber: nextSeq,
    prevHashHex,
    actorType: input.actorType,
    actorId: input.actorId ?? null,
    action: input.action,
    resourceType: input.resourceType,
    resourceId: input.resourceId ?? null,
    customerId: input.customerId ?? null,
    previousState: input.previousState ?? null,
    newState: input.newState ?? null,
    reason: input.reason ?? null,
    occurredAt,
  });

  const recordHash = crypto.createHash("sha256").update(canonicalPayload, "utf8").digest();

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
      input.previousState ? JSON.stringify(input.previousState) : null,
      input.newState ? JSON.stringify(input.newState) : null,
      input.reason ?? null,
      input.metadata ? JSON.stringify(input.metadata) : null,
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
 * Verifies every hash link in audit_logs for tamper detection (Section 10.6.1).
 */
export async function verifyAuditHashChain(tx: DbExecutor, chainId = "primary"): Promise<{
  valid: boolean;
  checkedCount: number;
  brokenAtSequence: number | null;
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
    occurred_at: string | Date;
    prev_hash: Buffer | null;
    record_hash: Buffer;
  }>(
    `SELECT sequence_number, actor_type, actor_id, action, resource_type, resource_id,
            customer_id, previous_state, new_state, reason, occurred_at, prev_hash, record_hash
     FROM audit_logs
     WHERE chain_id = $1
     ORDER BY sequence_number ASC`,
    [chainId],
  );

  let expectedPrevHex: string | null = null;
  for (const row of rows.rows) {
    const seq = Number(row.sequence_number);
    const actualPrevHex = row.prev_hash ? Buffer.from(row.prev_hash).toString("hex") : null;
    if (actualPrevHex !== expectedPrevHex) {
      return { valid: false, checkedCount: seq, brokenAtSequence: seq };
    }
    expectedPrevHex = Buffer.from(row.record_hash).toString("hex");
  }

  return {
    valid: true,
    checkedCount: rows.rows.length,
    brokenAtSequence: null,
  };
}
