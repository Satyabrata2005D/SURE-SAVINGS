import React from "react";
import { ensureDemoSeeded } from "@/infrastructure/db/seed";
import { withSystemContext } from "@/infrastructure/db/client";
import { computeAndSnapshotSixBalances } from "@/infrastructure/ledger/ledgerService";
import { calculateDynamicTarget } from "@/domain/goals/engine";
import { evaluateAffordability } from "@/domain/affordability/engine";
import { verifyAuditHashChain } from "@/infrastructure/security/audit";
import { getCurrentEnvironmentMode, getFinancialProvider } from "@/integrations/financial-provider";
import { CinematicHomepage } from "@/components/landing/CinematicHomepage";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const isProduction =
    process.env.SURE_SAVINGS_ENV === "PRODUCTION" || process.env.DISABLE_DEMO_SEED === "true";

  if (!isProduction) {
    await ensureDemoSeeded();
  }

  const { preview, health } = await withSystemContext(async (tx) => {
    const chain = await verifyAuditHashChain(tx);
    const adminSeats = await tx.query<{ cnt: string }>(
      `SELECT COUNT(*)::TEXT AS cnt FROM admin_accounts WHERE status = 'ACTIVE'`,
    );
    const provider = getFinancialProvider();

    if (isProduction) {
      return {
        preview: {
          demoAllowed: false,
          isDemonstrationFixture: false,
          disclosure:
            "Production Mode Active — Demo fixtures are disabled. Register or sign in to create and view your personal financial records.",
        },
        health: {
          environment: getCurrentEnvironmentMode(),
          custodyMode: provider.mode,
          databaseEngine: process.env.DATABASE_URL ? "PostgreSQL" : "PostgreSQL (Embedded PGlite)",
          auditChain: chain,
          activeAdminSeats: Number(adminSeats.rows[0]?.cnt ?? 0),
          maxAdminSeats: 7,
        },
      };
    }

    const userRes = await tx.query<{ id: string; customer_code: string; full_legal_name: string }>(
      `SELECT u.id, u.customer_code, p.full_legal_name
       FROM users u
       JOIN user_profiles p ON p.user_id = u.id
       WHERE u.customer_code = 'SS-0000000003' LIMIT 1`,
    );
    const demoUser = userRes.rows[0];
    let previewData = null;

    if (demoUser) {
      const [sixBalances, goalsRes, incRes, expRes, affRes, recRes] = await Promise.all([
        computeAndSnapshotSixBalances(tx, demoUser.id, false),
        tx.query<{ id: string; goal_name: string; target_amount_paise: string; end_date: string }>(
          `SELECT id, goal_name, target_amount_paise::TEXT, end_date::TEXT
           FROM savings_goals WHERE user_id = $1 AND status = 'ACTIVE' ORDER BY priority_rank ASC LIMIT 1`,
          [demoUser.id],
        ),
        tx.query<{ total: string }>(
          `SELECT COALESCE(SUM(amount_paise),0)::TEXT AS total FROM income_entries WHERE user_id = $1`,
          [demoUser.id],
        ),
        tx.query<{ total: string }>(
          `SELECT COALESCE(SUM(amount_paise),0)::TEXT AS total FROM essential_expense_profiles WHERE user_id = $1 AND archived_at IS NULL`,
          [demoUser.id],
        ),
        tx.query<{
          committed_obligations_paise: string;
          protected_cash_floor_paise: string;
          period_days: number;
        }>(
          `SELECT committed_obligations_paise::TEXT, protected_cash_floor_paise::TEXT, period_days
           FROM affordability_profiles WHERE user_id = $1`,
          [demoUser.id],
        ),
        tx.query<{ total: string }>(
          `SELECT COALESCE(SUM(ri.outstanding_amount_paise),0)::TEXT AS total
           FROM receivable_installments ri
           JOIN receivable_accounts ra ON ra.id = ri.receivable_account_id
           WHERE ra.user_id = $1 AND ra.archived_at IS NULL`,
          [demoUser.id],
        ),
      ]);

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
      const eligible = BigInt(sixBalances.selfReportedSavingsPaise) + BigInt(sixBalances.verifiedDepositedBalancePaise);
      const dyn = goal ? calculateDynamicTarget(BigInt(goal.target_amount_paise), eligible, remainingDays) : null;
      const affProf = affRes.rows[0];
      const aff = goal
        ? evaluateAffordability({
            goalTargetPaise: BigInt(goal.target_amount_paise),
            eligibleSavingsPaise: eligible,
            remainingDays,
            incomePeriodPaise: BigInt(incRes.rows[0]?.total ?? "0"),
            essentialExpensesPaise: BigInt(expRes.rows[0]?.total ?? "0"),
            committedObligationsPaise: BigInt(affProf?.committed_obligations_paise ?? "0"),
            protectedCashFloorPaise: BigInt(affProf?.protected_cash_floor_paise ?? "0"),
            periodDays: affProf?.period_days ?? 30,
          })
        : null;

      previewData = {
        demoAllowed: true,
        isDemonstrationFixture: true,
        disclosure:
          "Staging Demonstration Fixture (Model A Tracking & Sandbox Mode). Log in or register to enter your own real income, goals, categories, and balances.",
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
    }

    return {
      preview: previewData,
      health: {
        environment: getCurrentEnvironmentMode(),
        custodyMode: provider.mode,
        databaseEngine: process.env.DATABASE_URL ? "PostgreSQL" : "PostgreSQL (Embedded PGlite)",
        auditChain: chain,
        activeAdminSeats: Number(adminSeats.rows[0]?.cnt ?? 0),
        maxAdminSeats: 7,
      },
    };
  });

  return <CinematicHomepage initialPreview={preview} initialHealth={health} />;
}
