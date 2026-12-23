import type { DbExecutor } from "./client";
import {
  calculateSafeIncomePaise,
  computeDynamicSavingRateBps,
  normalizeAmountToPeriodPaise,
  POLICY_SAVING_RATE_BPS,
  MIN_DYNAMIC_SAVING_RATE_BPS,
  MAX_DYNAMIC_SAVING_RATE_BPS,
  type CashflowFrequency,
  type DynamicSavingRateResult,
  type SafeIncomeAnalysis,
} from "../../domain/affordability/engine";

function shiftIsoDate(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

export interface NormalizedCustomerCashflow {
  istToday: string;
  windowStartDate: string;
  windowEndDate: string;
  periodDays: number;
  periodIncomePaise: bigint;
  lifetimeIncomePaise: bigint;
  rawExpensesPaise: bigint;
  normalizedExpensesPaise: bigint;
  monthlyEssentialExpensesPaise: bigint;
  committedObligationsPaise: bigint;
  protectedCashFloorPaise: bigint;
  configuredSavingRateBps: bigint;
  effectiveSavingRateBps: bigint;
  safeIncome: SafeIncomeAnalysis;
  dynamicRate: DynamicSavingRateResult;
  emergencyBalancePaise: bigint;
}

/**
 * Single source of truth for period-windowed income, frequency-normalized expenses,
 * volatility-adjusted safe income, and emergency-gated dynamic saving rate.
 */
export async function loadNormalizedCustomerCashflow(
  tx: DbExecutor,
  userId: string,
  emergencyBalanceOverridePaise?: bigint,
): Promise<NormalizedCustomerCashflow> {
  const istToday = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());

  const affRes = await tx.query<{
    committed_obligations_paise: string;
    protected_cash_floor_paise: string;
    saving_rate_bps: number;
    period_days: number;
  }>(
    `SELECT committed_obligations_paise::TEXT, protected_cash_floor_paise::TEXT, saving_rate_bps, period_days
     FROM affordability_profiles
     WHERE user_id = $1`,
    [userId],
  );
  const profile = affRes.rows[0] ?? {
    committed_obligations_paise: "0",
    protected_cash_floor_paise: "0",
    saving_rate_bps: Number(POLICY_SAVING_RATE_BPS),
    period_days: 30,
  };
  const periodDays = Math.max(1, Number(profile.period_days || 30));
  const windowStartDate = shiftIsoDate(istToday, -(periodDays - 1));
  const ninetyDaysAgo = shiftIsoDate(istToday, -Math.max(89, periodDays * 3 - 1));

  const [periodIncRes, lifeIncRes, recentIncRes, expRes] = await Promise.all([
    tx.query<{ total: string }>(
      `SELECT COALESCE(SUM(amount_paise), 0)::TEXT AS total
       FROM income_entries
       WHERE user_id = $1 AND earning_date >= $2::date AND earning_date <= $3::date`,
      [userId, windowStartDate, istToday],
    ),
    tx.query<{ total: string }>(
      `SELECT COALESCE(SUM(amount_paise), 0)::TEXT AS total
       FROM income_entries
       WHERE user_id = $1`,
      [userId],
    ),
    tx.query<{ bucket_idx: string; total: string }>(
      `SELECT FLOOR(($3::date - earning_date) / $4::numeric)::INT::TEXT AS bucket_idx,
              COALESCE(SUM(amount_paise), 0)::TEXT AS total
       FROM income_entries
       WHERE user_id = $1 AND earning_date >= $2::date AND earning_date <= $3::date
       GROUP BY 1
       ORDER BY 1 DESC`,
      [userId, ninetyDaysAgo, istToday, periodDays],
    ),
    tx.query<{ amount_paise: string; expense_frequency: string }>(
      `SELECT amount_paise::TEXT, COALESCE(expense_frequency::TEXT, 'MONTHLY') AS expense_frequency
       FROM essential_expense_profiles
       WHERE user_id = $1 AND archived_at IS NULL`,
      [userId],
    ),
  ]);

  const periodIncomePaise = BigInt(periodIncRes.rows[0]?.total ?? "0");
  const lifetimeIncomePaise = BigInt(lifeIncRes.rows[0]?.total ?? "0");

  let rawExpensesPaise = 0n;
  let normalizedExpensesPaise = 0n;
  let monthlyEssentialExpensesPaise = 0n;
  for (const row of expRes.rows) {
    const amt = BigInt(row.amount_paise);
    const freq = (row.expense_frequency || "MONTHLY") as CashflowFrequency;
    rawExpensesPaise += amt;
    normalizedExpensesPaise += normalizeAmountToPeriodPaise(amt, freq, periodDays);
    monthlyEssentialExpensesPaise += normalizeAmountToPeriodPaise(amt, freq, 30);
  }

  const bucketAmounts = recentIncRes.rows.map((r) => BigInt(r.total));
  const safeIncome = calculateSafeIncomePaise(
    bucketAmounts.length > 0 ? bucketAmounts : periodIncomePaise > 0n ? [periodIncomePaise] : [],
    { latestPeriodIncomePaise: periodIncomePaise },
  );

  let emergencyBalancePaise = emergencyBalanceOverridePaise ?? 0n;
  if (emergencyBalanceOverridePaise === undefined) {
    const emRes = await tx.query<{ bal: string }>(
      `SELECT COALESCE(SUM(CASE WHEN lp.side = 'CREDIT' THEN lp.amount_paise ELSE -lp.amount_paise END), 0)::TEXT AS bal
       FROM ledger_postings lp
       JOIN ledger_accounts la ON la.id = lp.account_id
       JOIN ledger_books lb ON lb.id = la.ledger_book_id
       JOIN ledger_journal_entries je ON je.id = lp.journal_entry_id
       WHERE la.owner_user_id = $1
         AND lb.book_type = 'EMERGENCY_FUND'
         AND la.account_code = '2002-EMERGENCY-RESERVE'
         AND je.status = 'POSTED'`,
      [userId],
    );
    const parsed = BigInt(emRes.rows[0]?.bal ?? "0");
    emergencyBalancePaise = parsed > 0n ? parsed : 0n;
  }

  const committedObligationsPaise = BigInt(profile.committed_obligations_paise);
  const protectedCashFloorPaise = BigInt(profile.protected_cash_floor_paise);
  const rawConfigured = BigInt(profile.saving_rate_bps ?? Number(POLICY_SAVING_RATE_BPS));
  const configuredSavingRateBps =
    rawConfigured < MIN_DYNAMIC_SAVING_RATE_BPS
      ? MIN_DYNAMIC_SAVING_RATE_BPS
      : rawConfigured > MAX_DYNAMIC_SAVING_RATE_BPS
        ? MAX_DYNAMIC_SAVING_RATE_BPS
        : rawConfigured;

  const rawSurplus = periodIncomePaise - normalizedExpensesPaise - committedObligationsPaise;
  const baselineSurplusPaise = rawSurplus > protectedCashFloorPaise ? rawSurplus - protectedCashFloorPaise : 0n;

  const dynamicRate = computeDynamicSavingRateBps({
    emergencyBalancePaise,
    monthlyEssentialExpensesPaise,
    volatilityTier: safeIncome.volatilityTier,
    baselineSurplusPaise,
    protectedCashFloorPaise,
  });

  // Use DB configured rate if user/admin customized it away from default 7000; otherwise use bounded dynamic rate
  const effectiveSavingRateBps =
    configuredSavingRateBps !== POLICY_SAVING_RATE_BPS
      ? configuredSavingRateBps
      : dynamicRate.recommendedRateBps;

  return {
    istToday,
    windowStartDate,
    windowEndDate: istToday,
    periodDays,
    periodIncomePaise,
    lifetimeIncomePaise,
    rawExpensesPaise,
    normalizedExpensesPaise,
    monthlyEssentialExpensesPaise,
    committedObligationsPaise,
    protectedCashFloorPaise,
    configuredSavingRateBps,
    effectiveSavingRateBps,
    safeIncome,
    dynamicRate,
    emergencyBalancePaise,
  };
}
