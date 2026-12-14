import { ensureDemoSeeded } from "../src/infrastructure/db/seed";
import { closeDbConnections, withSystemContext } from "../src/infrastructure/db/client";
import { verifyAuditHashChain } from "../src/infrastructure/security/audit";

async function main() {
  try {
    await ensureDemoSeeded();
    const audit = await withSystemContext((tx) => verifyAuditHashChain(tx));
    console.log(
      JSON.stringify({
        status: "ok",
        seeded: true,
        auditChainValid: audit.valid,
        auditRows: audit.checkedCount,
      }),
    );
  } finally {
    await closeDbConnections();
  }
}

main().catch((err) => {
  console.error("Migration/seed failed:", err);
  process.exit(1);
});
