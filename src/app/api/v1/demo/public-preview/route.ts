import { NextResponse } from "next/server";
import { ensureDemoSeeded } from "@/infrastructure/db/seed";
import { withSystemContext } from "@/infrastructure/db/client";
import { computeAndSnapshotSixBalances } from "@/infrastructure/ledger/ledgerService";
import { calculateDynamicTarget } from "@/domain/goals/engine";
import { evaluateAffordability } from "@/domain/affordability/engine";
import { getCurrentEnvironmentMode } from "@/integrations/financial-provider";

/**
 * Returns explicitly labeled demonstration preview metrics derived from seeded staging personas
 * for the public landing showcase in non-production environments only.
 */
export async function GET() {
  if (getCurrentEnvironmentMode() === "PRODUCTION" || process.env.DISABLE_DEMO_SEED === "true") {
    return NextResponse.json({
      success: true,
      data: {
        isDemonstrationFixture: false,
        demoAllowed: false,
        disclosure: "Production Environment: Real authenticated accounts only.",
        personaName: null,
        customerCode: null,
        sixBalances: null,
        featuredGoal: null,
        receivablesOutstandingPaise: "0",
      },
    });
  }

  await ensureDemoSeeded();

  const data = await withSystemContext(async (tx) => {
    const userRes = await tx.query<{ id: string; customer_code: string; full_legal_name: string }>(
      `SELECT u.id, u.customer_code, p.full_legal_name
       FROM users u
       JOIN user_profiles p ON p.user_id = u.id
       WHERE u.customer_code = 'SS-0000000003' LIMIT 1`,
    );
    const demoUser = userRes.rows[0];
    if (!demoUser) {
      return null;
    }

    const sixBalances = await computeAndSnapshotSixBalances(tx, demoUser.id, false);
    const goalsRes = await tx.query<{
      id: string;
      goal_name: string;
      target_amount_paise: string;
      end_date: string;
      progress_counts_self_reported: boolean;
    }>(
      `SELECT id, goal_name, target_amount_paise::TEXT, end_date::TEXT, progress_counts_self_reported
       FROM savings_goals WHERE user_id = $1 AND status = 'ACTIVE' ORDER BY priority_rank ASC LIMIT 1`,
      [demoUser.id],
    );
    const goal = goalsRes.rows[0];
    const istToday = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
    const remainingDays = goal
      ? Math.max(
          1,
          Math.ceil(
            (new Date(`${goal.end_date}T00:00:00Z`).getTime() - new Date(`${istToday}T00:00:00Z`).getTime()) /
              86_400_000,
          ),
        )
      : 20;

    const dyn = goal
      ? calculateDynamicTarget(
          BigInt(goal.target_amount_paise),
          BigInt(sixBalances.selfReportedSavingsPaise) + BigInt(sixBalances.verifiedDepositedBalancePaise),
          remainingDays,
        )
      : null;

    const [incRes, expRes, affRes] = await Promise.all([
      tx.query<{ total: string }>(`SELECT COALESCE(SUM(amount_paise),0)::TEXT AS total FROM income_entries WHERE user_id = $1`, [
        demoUser.id,
      ]),
      tx.query<{ total: string }>(`SELECT COALESCE(SUM(amount_paise),0)::TEXT AS total FROM essential_expense_profiles WHERE user_id = $1 AND archived_at IS NULL`, [
        demoUser.id,
      ]),
      tx.query<{ committed_obligations_paise: string; protected_cash_floor_paise: string; period_days: number }>(
        `SELECT committed_obligations_paise::TEXT, protected_cash_floor_paise::TEXT, period_days FROM affordability_profiles WHERE user_id = $1`,
        [demoUser.id],
      ),
    ]);

    const aff = goal
      ? evaluateAffordability({
          goalTargetPaise: BigInt(goal.target_amount_paise),
          eligibleSavingsPaise:
            BigInt(sixBalances.selfReportedSavingsPaise) + BigInt(sixBalances.verifiedDepositedBalancePaise),
          remainingDays,
          incomePeriodPaise: BigInt(incRes.rows[0]?.total ?? "0"),
          essentialExpensesPaise: BigInt(expRes.rows[0]?.total ?? "0"),
          committedObligationsPaise: BigInt(affRes.rows[0]?.committed_obligations_paise ?? "0"),
          protectedCashFloorPaise: BigInt(affRes.rows[0]?.protected_cash_floor_paise ?? "0"),
          periodDays: affRes.rows[0]?.period_days ?? 30,
        })
      : null;

    const recRes = await tx.query<{ total: string }>(
      `SELECT COALESCE(SUM(ri.outstanding_amount_paise),0)::TEXT AS total
       FROM receivable_installments ri
       JOIN receivable_accounts ra ON ra.id = ri.receivable_account_id
       WHERE ra.user_id = $1 AND ra.archived_at IS NULL`,
      [demoUser.id],
    );

    return {
      isDemonstrationFixture: true,
      demoAllowed: true,
      disclosure:
        "Demonstration Fixture (Model A Tracking & Sandbox Mode). Values reflect seeded staging records and do not represent live bank custody.",
      personaName: demoUser.full_legal_name,
      customerCode: demoUser.customer_code,
      sixBalances,
      featuredGoal: goal
        ? {
            goalName: goal.goal_name,
            targetAmountPaise: goal.target_amount_paise,
            remainingDays,
            requiredDailyPaise: dyn?.requiredDailyPaise.toString() ?? "0",
            affordableDailyPaise: aff?.affordableDailyPaise.toString() ?? "0",
            feasibility: aff?.feasibility ?? "FEASIBLE",
          }
        : null,
      receivablesOutstandingPaise: recRes.rows[0]?.total ?? "0",
    };
  });

  return NextResponse.json({ success: true, data });
}
