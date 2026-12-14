import { NextRequest } from "next/server";
import { z } from "zod";
import { apiSuccess } from "@/contracts/api";
import { withUserContext } from "@/infrastructure/db/client";
import { handleRouteError, requireCustomer } from "@/infrastructure/http/routeHelpers";
import { computeAndSnapshotSixBalances } from "@/infrastructure/ledger/ledgerService";
import { calculateDynamicTarget } from "@/domain/goals/engine";
import { evaluateAffordability } from "@/domain/affordability/engine";
import { generateSafeFinancialExplanation } from "@/integrations/gemini";

const AskSchema = z.object({
  question: z.string().min(2).max(600),
  language: z.enum(["en", "bn", "hi"]).optional(),
});

export async function GET() {
  const auth = await requireCustomer();
  if (!auth.ok) return auth.response;

  const logs = await withUserContext(auth.customer.userId, async (tx) => {
    const res = await tx.query<Record<string, unknown>>(
      `SELECT id, provider_name, model_identifier, provenance_summary, output_validation_status, created_at::TEXT
       FROM ai_interaction_logs
       WHERE user_id = $1
       ORDER BY created_at DESC LIMIT 20`,
      [auth.customer.userId],
    );
    return res.rows;
  });

  return apiSuccess({ interactions: logs });
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireCustomer();
    if (!auth.ok) return auth.response;
    const input = AskSchema.parse(await req.json());
    const language = input.language ?? auth.customer.preferredLanguage;

    const context = await withUserContext(auth.customer.userId, async (tx) => {
      const sixBalances = await computeAndSnapshotSixBalances(tx, auth.customer.userId, false);
      const goals = await tx.query<{
        id: string;
        goal_name: string;
        target_amount_paise: string;
        end_date: string;
        progress_counts_self_reported: boolean;
      }>(
        `SELECT id, goal_name, target_amount_paise::TEXT, end_date::TEXT, progress_counts_self_reported
         FROM savings_goals WHERE user_id = $1 AND status IN ('ACTIVE','EXTENDED') AND archived_at IS NULL`,
        [auth.customer.userId],
      );
      const incRes = await tx.query<{ total: string }>(`SELECT COALESCE(SUM(amount_paise),0)::TEXT AS total FROM income_entries WHERE user_id = $1`, [auth.customer.userId]);
      const expRes = await tx.query<{ total: string }>(`SELECT COALESCE(SUM(amount_paise),0)::TEXT AS total FROM essential_expense_profiles WHERE user_id = $1 AND archived_at IS NULL`, [auth.customer.userId]);
      const affRes = await tx.query<{ committed_obligations_paise: string; protected_cash_floor_paise: string; period_days: number }>(
        `SELECT committed_obligations_paise::TEXT, protected_cash_floor_paise::TEXT, period_days FROM affordability_profiles WHERE user_id = $1`,
        [auth.customer.userId],
      );
      const recRes = await tx.query<{ total: string }>(
        `SELECT COALESCE(SUM(ri.outstanding_amount_paise),0)::TEXT AS total
         FROM receivable_installments ri
         JOIN receivable_accounts ra ON ra.id = ri.receivable_account_id
         WHERE ra.user_id = $1 AND ra.archived_at IS NULL`,
        [auth.customer.userId],
      );

      const istToday = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
      const todayMs = new Date(`${istToday}T00:00:00Z`).getTime();
      const activeGoals = [];

      for (const g of goals.rows) {
        const sums = await tx.query<{ reported: string; verified: string }>(
          `SELECT
             COALESCE(SUM(amount_paise) FILTER (WHERE entry_type = 'SELF_REPORTED' AND entry_status = 'RECORDED'), 0)::TEXT AS reported,
             COALESCE(SUM(amount_paise) FILTER (WHERE entry_type = 'PARTNER_VERIFIED' AND entry_status = 'VERIFIED'), 0)::TEXT AS verified
           FROM savings_calendar_entries WHERE goal_id = $1`,
          [g.id],
        );
        const reported = BigInt(sums.rows[0]?.reported ?? "0");
        const verified = BigInt(sums.rows[0]?.verified ?? "0");
        const eligible = g.progress_counts_self_reported ? reported + verified : verified;
        const remainingDays = Math.max(0, Math.ceil((new Date(`${g.end_date}T00:00:00Z`).getTime() - todayMs) / 86_400_000));
        const dyn = calculateDynamicTarget(BigInt(g.target_amount_paise), eligible, remainingDays);
        const aff = evaluateAffordability({
          goalTargetPaise: BigInt(g.target_amount_paise),
          eligibleSavingsPaise: eligible,
          remainingDays,
          incomePeriodPaise: BigInt(incRes.rows[0]?.total ?? "0"),
          essentialExpensesPaise: BigInt(expRes.rows[0]?.total ?? "0"),
          committedObligationsPaise: BigInt(affRes.rows[0]?.committed_obligations_paise ?? "0"),
          protectedCashFloorPaise: BigInt(affRes.rows[0]?.protected_cash_floor_paise ?? "0"),
          periodDays: affRes.rows[0]?.period_days ?? 30,
        });
        activeGoals.push({
          goalName: g.goal_name,
          targetPaise: g.target_amount_paise,
          selfReportedPaise: reported.toString(),
          verifiedPaise: verified.toString(),
          remainingPaise: dyn.remainingPaise.toString(),
          requiredDailyPaise: dyn.requiredDailyPaise.toString(),
          affordableDailyPaise: aff.affordableDailyPaise.toString(),
          dailyGapPaise: aff.dailyGapPaise.toString(),
          feasibility: aff.feasibility,
        });
      }

      return {
        customerCode: auth.customer.customerCode,
        language,
        sixBalances,
        activeGoals,
        receivablesOutstandingPaise: recRes.rows[0]?.total ?? "0",
      };
    });

    const aiRes = await generateSafeFinancialExplanation({ question: input.question, context });

    await withUserContext(auth.customer.userId, async (tx) => {
      await tx.query(
        `INSERT INTO ai_interaction_logs (
           user_id, provider_name, model_identifier, context_version, provenance_summary,
           prompt_hash, response_hash, output_validation_status
         ) VALUES ($1,$2,$3,'v1',$4::jsonb,$5,$6,$7)`,
        [
          auth.customer.userId,
          aiRes.mode === "GEMINI_API" ? "google-gemini-readonly" : "deterministic-explainer",
          aiRes.mode === "GEMINI_API" ? "gemini-2.5-flash" : "rules-v1",
          JSON.stringify(aiRes.numericalClaims),
          aiRes.promptHash,
          aiRes.responseHash,
          aiRes.unsupportedClaimsDetected ? "REJECTED" : "ACCEPTED",
        ],
      );
    });

    return apiSuccess(aiRes);
  } catch (err) {
    return handleRouteError(err);
  }
}
