import { NextRequest } from "next/server";
import { apiSuccess } from "@/contracts/api";
import { withUserContext } from "@/infrastructure/db/client";
import { requireCustomer } from "@/infrastructure/http/routeHelpers";
import { loadMonthlyReportForUser } from "@/infrastructure/finance/monthlyReportService";
import { serializeJsonSafe } from "@/infrastructure/finance/unifiedCashflowService";

export async function GET(req: NextRequest) {
  const auth = await requireCustomer();
  if (!auth.ok) return auth.response;

  const month = req.nextUrl.searchParams.get("month")?.trim() || null;

  const data = await withUserContext(auth.customer.userId, async (tx) => {
    const out = await loadMonthlyReportForUser(tx, auth.customer.userId, month);
    return serializeJsonSafe(out);
  });

  return apiSuccess(data);
}
