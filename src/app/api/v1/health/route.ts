import { NextResponse } from "next/server";
import { ensureDemoSeeded } from "@/infrastructure/db/seed";
import { withSystemContext } from "@/infrastructure/db/client";
import { verifyAuditHashChain } from "@/infrastructure/security/audit";
import { getCurrentEnvironmentMode, getFinancialProvider } from "@/integrations/financial-provider";

export async function GET() {
  await ensureDemoSeeded();
  const data = await withSystemContext(async (tx) => {
    const chain = await verifyAuditHashChain(tx);
    const adminSeats = await tx.query<{ cnt: string }>(
      `SELECT COUNT(*)::TEXT AS cnt FROM admin_accounts WHERE status = 'ACTIVE'`,
    );
    const provider = getFinancialProvider();
    return {
      status: "ok",
      service: "SURE SAVINGS API",
      environment: getCurrentEnvironmentMode(),
      custodyMode: provider.mode,
      databaseEngine: process.env.DATABASE_URL ? "PostgreSQL" : "PostgreSQL (Embedded PGlite)",
      auditChain: chain,
      activeAdminSeats: Number(adminSeats.rows[0]?.cnt ?? 0),
      maxAdminSeats: 7,
    };
  });
  return NextResponse.json({ success: true, data });
}
