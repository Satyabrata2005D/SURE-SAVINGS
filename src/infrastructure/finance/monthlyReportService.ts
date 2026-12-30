import type { DbExecutor } from "../db/client";
import { buildMonthlyReportData, type MonthlyReportData } from "../../domain/reports/monthly";
import { getIstTodayIso, summarizeEffectiveTransactions } from "../../domain/transactions/engine";
import { loadCashAndEmergencyContext, loadShieldStatus, loadUserTransactions } from "./unifiedCashflowService";

function previousMonthKey(monthKey: string): string {
  const [y, m] = monthKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 2, 1));
  return dt.toISOString().slice(0, 7);
}

export async function loadMonthlyReportForUser(
  tx: DbExecutor,
  userId: string,
  monthKeyInput?: string | null,
): Promise<{
  monthKey: string;
  generatedAtIso: string;
  displayName: string;
  report: MonthlyReportData;
}> {
  const todayIso = getIstTodayIso();
  const monthKey = monthKeyInput && /^\d{4}-\d{2}$/.test(monthKeyInput) ? monthKeyInput : todayIso.slice(0, 7);
  const priorKey = previousMonthKey(monthKey);

  const [profRes, allTxs, cashCtx, earnRes, sugRes, calRes] = await Promise.all([
    tx.query<{ full_legal_name: string }>(`SELECT full_legal_name FROM user_profiles WHERE user_id = $1`, [userId]),
    loadUserTransactions(tx, userId),
    loadCashAndEmergencyContext(tx, userId),
    tx.query<{ earning_date: string; amount_paise: string }>(
      `SELECT earning_date::TEXT, amount_paise::TEXT FROM income_entries WHERE user_id = $1`,
      [userId],
    ),
    tx.query<{ suggestion_date: string; suggested_daily_paise: string }>(
      `SELECT DISTINCT ON (suggestion_date) suggestion_date::TEXT, suggested_daily_paise::TEXT
       FROM daily_savings_suggestions
       WHERE user_id = $1 AND to_char(suggestion_date, 'YYYY-MM') = $2
       ORDER BY suggestion_date ASC, revision DESC`,
      [userId, monthKey],
    ),
    tx.query<{
      entry_date: string;
      amount_paise: string;
      entry_type: string;
      entry_status: string;
      confirmed_deposit_transaction_id: string | null;
    }>(
      `SELECT entry_date::TEXT, amount_paise::TEXT, entry_type::TEXT, entry_status::TEXT,
              confirmed_deposit_transaction_id
       FROM savings_calendar_entries
       WHERE user_id = $1 AND to_char(entry_date, 'YYYY-MM') = $2`,
      [userId, monthKey],
    ),
  ]);

  const { shield } = await loadShieldStatus(tx, userId, cashCtx);

  const txById = new Map(allTxs.map((t) => [t.id, t]));
  const reportedSavings = calRes.rows
    .filter((r) => r.entry_type === "SELF_REPORTED" && r.entry_status === "RECORDED")
    .map((r) => {
      const linkedTx = r.confirmed_deposit_transaction_id
        ? txById.get(r.confirmed_deposit_transaction_id)
        : undefined;
      return {
        entryDate: r.entry_date,
        amountPaise: BigInt(r.amount_paise),
        confirmedDepositTransactionId: r.confirmed_deposit_transaction_id,
        confirmedAmountPaise:
          linkedTx && linkedTx.status === "POSTED" ? linkedTx.amountPaise : 0n,
      };
    });

  // Prior month cash flow check
  const priorMonthHasActivity = allTxs.some((t) => t.localDate.slice(0, 7) === priorKey);
  const priorSum = priorMonthHasActivity
    ? summarizeEffectiveTransactions(allTxs, { fromDate: `${priorKey}-01`, toDate: `${priorKey}-31` })
    : null;

  const report = buildMonthlyReportData({
    monthKey,
    todayIso,
    earnings: earnRes.rows.map((e) => ({
      workDate: e.earning_date,
      amountEarnedPaise: BigInt(e.amount_paise),
    })),
    transactions: allTxs,
    dailySuggestions: sugRes.rows.map((s) => ({
      suggestionDate: s.suggestion_date,
      suggestedDailyPaise: BigInt(s.suggested_daily_paise),
    })),
    reportedSavings,
    emergencyCoverageDaysCurrent: shield.status === "READY" ? shield.wholeDaysCovered : null,
    priorMonth: priorSum
      ? {
          netCashFlowBeforeSavingsPaise: priorSum.incomeReceiptsPaise - priorSum.netExpensesPaise,
          emergencyCoverageDays: null,
        }
      : null,
  });

  // Omit sensitive identifiers (no phone, email, PAN, or internal UUIDs in report header)
  return {
    monthKey,
    generatedAtIso: new Date().toISOString(),
    displayName: profRes.rows[0]?.full_legal_name || "SURE SAVINGS Member",
    report,
  };
}
