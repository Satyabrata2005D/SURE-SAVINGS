import { NextRequest } from "next/server";
import { apiSuccess } from "@/contracts/api";
import { withUserContext } from "@/infrastructure/db/client";
import { requireCustomer } from "@/infrastructure/http/routeHelpers";
import { predictIncomeGap } from "@/domain/income-gap/engine";
import {
  loadBillsAsCommitments,
  loadCashAndEmergencyContext,
  loadExpectedClientReceipts,
  loadShieldStatus,
  loadUserTransactions,
  serializeJsonSafe,
} from "@/infrastructure/finance/unifiedCashflowService";

export async function GET(req: NextRequest) {
  const auth = await requireCustomer();
  if (!auth.ok) return auth.response;

  const includeReserve = req.nextUrl.searchParams.get("includeReserve") === "true";
  const horizonDays = Math.max(7, Math.min(90, Number(req.nextUrl.searchParams.get("horizonDays") ?? "30")));
  const includeDelayedInvoiceId = req.nextUrl.searchParams.get("invoiceId")?.trim() || null;

  const data = await withUserContext(auth.customer.userId, async (tx) => {
    const allTxs = await loadUserTransactions(tx, auth.customer.userId);
    const cashCtx = await loadCashAndEmergencyContext(tx, auth.customer.userId, allTxs);
    const bills = await loadBillsAsCommitments(tx, auth.customer.userId);
    const expectedReceipts = await loadExpectedClientReceipts(tx, auth.customer.userId);
    const { shield } = await loadShieldStatus(tx, auth.customer.userId, cashCtx);

    const gapBills = bills
      .filter((b) => b.confirmed)
      .map((b) => ({
        id: b.id,
        title: b.title,
        dueDate: b.dueDate,
        unpaidAmountPaise: b.expectedAmountPaise > b.paidAmountPaise ? b.expectedAmountPaise - b.paidAmountPaise : 0n,
      }))
      .filter((b) => b.unpaidAmountPaise > 0n);

    const dailyEssentialCostPaise = shield.status === "READY" ? shield.dailyEssentialsPaise : null;

    const cashOnly = predictIncomeGap({
      startDate: cashCtx.istToday,
      horizonDays,
      availableCashPaise: cashCtx.availableCashPaise,
      emergencyReservePaise: cashCtx.accessibleEmergencyReservePaise,
      includeEmergencyReserve: false,
      dailyEssentialCostPaise,
      bills: gapBills,
    });

    const withReserve = predictIncomeGap({
      startDate: cashCtx.istToday,
      horizonDays,
      availableCashPaise: cashCtx.availableCashPaise,
      emergencyReservePaise: cashCtx.accessibleEmergencyReservePaise,
      includeEmergencyReserve: true,
      dailyEssentialCostPaise,
      bills: gapBills,
    });

    const selectedInvoice = includeDelayedInvoiceId
      ? expectedReceipts.find((r) => r.id === includeDelayedInvoiceId)
      : expectedReceipts[0] ?? null;

    const withDelayedPayment = selectedInvoice
      ? predictIncomeGap({
          startDate: cashCtx.istToday,
          horizonDays,
          availableCashPaise: cashCtx.availableCashPaise,
          emergencyReservePaise: cashCtx.accessibleEmergencyReservePaise,
          includeEmergencyReserve: includeReserve,
          dailyEssentialCostPaise,
          bills: gapBills,
          expectedReceipts: [
            {
              id: selectedInvoice.id,
              label: selectedInvoice.label,
              expectedDate: selectedInvoice.expectedReceiptDate,
              amountPaise: selectedInvoice.amountPaise,
            },
          ],
        })
      : null;

    return serializeJsonSafe({
      istToday: cashCtx.istToday,
      lastBalanceUpdatedAt: cashCtx.lastBalanceUpdatedAt,
      includeReserve,
      availableCashPaise: cashCtx.availableCashPaise,
      accessibleEmergencyReservePaise: cashCtx.accessibleEmergencyReservePaise,
      lockedEmergencyDisclosedPaise: cashCtx.lockedEmergencyDisclosedPaise,
      active: includeReserve ? withReserve : cashOnly,
      cashOnly,
      withReserve,
      delayedInvoiceComparison: withDelayedPayment,
      selectableInvoices: expectedReceipts,
    });
  });

  return apiSuccess(data);
}
