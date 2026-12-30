import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { citext } from "@electric-sql/pglite/contrib/citext";
import { Pool, type PoolClient } from "pg";

export interface QueryResult<T = Record<string, unknown>> {
  rows: T[];
  rowCount: number;
}

export interface DbExecutor {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<QueryResult<T>>;
  exec(sql: string): Promise<void>;
}

const g = globalThis as unknown as {
  __ssPglitePromise?: Promise<PGlite> | null;
  __ssPgPool?: Pool | null;
  __ssDbInitPromise?: Promise<void> | null;
  __ssPgliteQueue?: Promise<unknown>;
};

let pgliteQueue: Promise<unknown> = g.__ssPgliteQueue ?? Promise.resolve();

function enqueuePglite<T>(fn: () => Promise<T>): Promise<T> {
  const next = pgliteQueue.then(fn, fn);
  pgliteQueue = next.then(
    () => undefined,
    () => undefined,
  );
  g.__ssPgliteQueue = pgliteQueue;
  return next;
}

function getMigrationsDir(): string {
  return path.resolve(process.cwd(), "db/migrations");
}

function wrapPglite(db: Pick<PGlite, "query" | "exec">): DbExecutor {
  return {
    async query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<QueryResult<T>> {
      const normalized = params?.map((p) => (typeof p === "bigint" ? p.toString() : p));
      const res = await db.query<T>(sql, normalized);
      return { rows: res.rows, rowCount: res.affectedRows ?? res.rows.length };
    },
    async exec(sql: string): Promise<void> {
      await db.exec(sql);
    },
  };
}

function wrapPgClient(client: PoolClient): DbExecutor {
  return {
    async query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<QueryResult<T>> {
      const normalized = params?.map((p) => (typeof p === "bigint" ? p.toString() : p));
      const res = await client.query(sql, normalized);
      return { rows: res.rows as T[], rowCount: res.rowCount ?? res.rows.length };
    },
    async exec(sql: string): Promise<void> {
      await client.query(sql);
    },
  };
}

async function getPgliteInstance(): Promise<PGlite> {
  if (!g.__ssPglitePromise) {
    const dataDir = process.env.SURE_SAVINGS_PG_DIR || path.resolve(process.cwd(), ".data/suresavings-pg");
    fs.mkdirSync(dataDir, { recursive: true });
    g.__ssPglitePromise = PGlite.create(dataDir, {
      extensions: { pgcrypto, citext },
    })
      .then((instance) => {
        const shutdown = async () => {
          try {
            await instance.close();
          } catch {
            // Ignore shutdown errors
          }
        };
        process.once("SIGTERM", () => {
          void shutdown();
        });
        process.once("SIGINT", () => {
          void shutdown();
        });
        return instance;
      })
      .catch((err) => {
        g.__ssPglitePromise = null;
        throw err;
      });
  }
  return g.__ssPglitePromise;
}

async function applyMigrations(exec: DbExecutor): Promise<void> {
  await exec.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      filename TEXT PRIMARY KEY,
      checksum_sha256 TEXT NOT NULL,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);

  const appliedRes = await exec.query<{ filename: string; checksum_sha256: string }>(
    `SELECT filename, checksum_sha256 FROM schema_migrations`,
  );
  const applied = new Map(appliedRes.rows.map((r) => [r.filename, r.checksum_sha256]));

  const dir = getMigrationsDir();
  const files = [
    "001_initial_schema.sql",
    "002_triggers_and_rls.sql",
    "003_user_driven_onboarding_and_periods.sql",
    "004_firebase_phone_and_email_otp.sql",
    "005_zero_cost_phone_verification_status.sql",
    "006_permanent_email_immutability.sql",
    "007_admin_self_registration_and_deletion.sql",
    "008_emergency_lock_and_early_withdrawal.sql",
    "009_kyc_document_vault.sql",
    "010_kyc_pan_and_identity_slots.sql",
    "011_unified_cashflow_and_insights.sql",
    "012_app_user_set_role_and_grants.sql",
  ];
  for (const file of files) {
    const full = path.join(dir, file);
    if (!fs.existsSync(full)) continue;
    const sql = fs.readFileSync(full, "utf8");
    const checksum = crypto.createHash("sha256").update(sql, "utf8").digest("hex");
    if (applied.has(file)) {
      continue; // Already applied — skip full DDL re-execution on cold start
    }
    await exec.exec(sql);
    await exec.query(
      `INSERT INTO schema_migrations (filename, checksum_sha256)
       VALUES ($1, $2)
       ON CONFLICT (filename) DO NOTHING`,
      [file, checksum],
    );
  }
}

export async function ensureDbReady(): Promise<void> {
  if (!g.__ssDbInitPromise) {
    g.__ssDbInitPromise = (async () => {
      if (process.env.DATABASE_URL) {
        g.__ssPgPool = new Pool({ connectionString: process.env.DATABASE_URL });
        const client = await g.__ssPgPool.connect();
        try {
          await applyMigrations(wrapPgClient(client));
        } finally {
          client.release();
        }
      } else {
        const db = await getPgliteInstance();
        await enqueuePglite(() => applyMigrations(wrapPglite(db)));
      }
    })().catch((err) => {
      g.__ssDbInitPromise = null;
      throw err;
    });
  }
  return g.__ssDbInitPromise;
}

/**
 * Execute inside an atomic PostgreSQL transaction.
 */
export async function withTransaction<T>(fn: (tx: DbExecutor) => Promise<T>): Promise<T> {
  await ensureDbReady();
  if (g.__ssPgPool) {
    const client = await g.__ssPgPool.connect();
    const exec = wrapPgClient(client);
    try {
      await exec.exec("BEGIN");
      const result = await fn(exec);
      await exec.exec("COMMIT");
      return result;
    } catch (err) {
      await exec.exec("ROLLBACK").catch(() => undefined);
      throw err;
    } finally {
      client.release();
    }
  }

  const db = await getPgliteInstance();
  return enqueuePglite(() =>
    db.transaction(async (pgTx) => {
      return fn(wrapPglite(pgTx));
    }),
  );
}

/**
 * Run query/command inside transaction-scoped PostgreSQL RLS customer isolation context.
 */
export async function withUserContext<T>(userId: string, fn: (tx: DbExecutor) => Promise<T>): Promise<T> {
  return withTransaction(async (tx) => {
    await tx.exec("SET LOCAL ROLE app_user");
    await tx.query("SELECT set_config('app.bypass_rls', 'false', true)");
    await tx.query("SELECT set_config('app.user_id', $1, true)", [userId]);
    return fn(tx);
  });
}

/**
 * Run query/command inside explicit audited system/admin RLS-bypass context.
 */
export async function withSystemContext<T>(fn: (tx: DbExecutor) => Promise<T>): Promise<T> {
  return withTransaction(async (tx) => {
    await tx.query("SELECT set_config('app.bypass_rls', 'true', true)");
    await tx.query("SELECT set_config('app.user_id', '', true)");
    return fn(tx);
  });
}

/**
 * Ephemeral in-memory PostgreSQL instance for isolated unit/integration/concurrency tests.
 */
export async function createEphemeralTestDb(): Promise<{
  withTx: <T>(fn: (tx: DbExecutor) => Promise<T>) => Promise<T>;
  withUser: <T>(userId: string, fn: (tx: DbExecutor) => Promise<T>) => Promise<T>;
  withSystem: <T>(fn: (tx: DbExecutor) => Promise<T>) => Promise<T>;
  close: () => Promise<void>;
}> {
  const db = await PGlite.create({ extensions: { pgcrypto, citext } });
  await applyMigrations(wrapPglite(db));
  let queue: Promise<unknown> = Promise.resolve();
  const serialize = <T>(fn: () => Promise<T>): Promise<T> => {
    const next = queue.then(fn, fn);
    queue = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  };
  const withTx = <T>(fn: (tx: DbExecutor) => Promise<T>): Promise<T> =>
    serialize(() => db.transaction((tx) => fn(wrapPglite(tx))));

  return {
    withTx,
    withUser: (userId, fn) =>
      withTx(async (tx) => {
        await tx.exec("SET LOCAL ROLE app_user");
        await tx.query("SELECT set_config('app.bypass_rls', 'false', true)");
        await tx.query("SELECT set_config('app.user_id', $1, true)", [userId]);
        return fn(tx);
      }),
    withSystem: (fn) =>
      withTx(async (tx) => {
        await tx.query("SELECT set_config('app.bypass_rls', 'true', true)");
        await tx.query("SELECT set_config('app.user_id', '', true)");
        return fn(tx);
      }),
    close: () => db.close(),
  };
}

/**
 * Cleanly checkpoint and close persistent database pools / PGlite WASM storage.
 */
export async function closeDbConnections(): Promise<void> {
  if (g.__ssPglitePromise) {
    try {
      const db = await g.__ssPglitePromise;
      await db.close();
    } catch {
      // Ignore close error
    }
    g.__ssPglitePromise = null;
    g.__ssDbInitPromise = null;
  }
  if (g.__ssPgPool) {
    await g.__ssPgPool.end();
    g.__ssPgPool = null;
    g.__ssDbInitPromise = null;
  }
}
