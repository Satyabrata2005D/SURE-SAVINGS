import { NextRequest } from "next/server";
import { apiSuccess } from "@/contracts/api";
import { withUserContext } from "@/infrastructure/db/client";
import { requireCustomer } from "@/infrastructure/http/routeHelpers";
import { buildSpendingHeatmap, type HeatmapGranularity } from "@/domain/expenses/heatmap";
import { addIsoDays, getIstTodayIso } from "@/domain/transactions/engine";
import {
  loadDailyMarkers,
  loadUserTransactions,
  serializeJsonSafe,
} from "@/infrastructure/finance/unifiedCashflowService";

export async function GET(req: NextRequest) {
  const auth = await requireCustomer();
  if (!auth.ok) return auth.response;

  const todayIso = getIstTodayIso();
  const granParam = (req.nextUrl.searchParams.get("granularity") ?? "DAY").toUpperCase();
  const granularity: HeatmapGranularity =
    granParam === "WEEK" || granParam === "MONTH" ? granParam : "DAY";

  const defaultFrom =
    granularity === "DAY"
      ? `${todayIso.slice(0, 7)}-01`
      : granularity === "WEEK"
        ? addIsoDays(todayIso, -55)
        : addIsoDays(todayIso, -180);

  const fromDate = req.nextUrl.searchParams.get("fromDate")?.trim() || defaultFrom;
  const toDate = req.nextUrl.searchParams.get("toDate")?.trim() || todayIso;
  const categoryFilter = req.nextUrl.searchParams.get("category")?.trim() || undefined;
  const accountFilter = req.nextUrl.searchParams.get("account")?.trim() || undefined;

  const data = await withUserContext(auth.customer.userId, async (tx) => {
    const allTxs = await loadUserTransactions(tx, auth.customer.userId);
    const { verifiedZeroDates } = await loadDailyMarkers(tx, auth.customer.userId);

    const heatmap = buildSpendingHeatmap({
      todayIso,
      granularity,
      fromDate,
      toDate,
      transactions: allTxs,
      verifiedZeroDates,
      categoryFilter,
      accountFilter,
    });

    return serializeJsonSafe({ todayIso, heatmap });
  });

  return apiSuccess(data);
}
