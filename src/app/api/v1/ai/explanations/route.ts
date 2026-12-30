import { NextRequest } from "next/server";
import { z } from "zod";
import { apiSuccess } from "@/contracts/api";
import { withUserContext } from "@/infrastructure/db/client";
import { loadNormalizedCustomerCashflow } from "@/infrastructure/db/cashflowQueries";
import { handleRouteError, requireCustomer } from "@/infrastructure/http/routeHelpers";
import { computeAndSnapshotSixBalances } from "@/infrastructure/ledger/ledgerService";
import { calculateDynamicTarget } from "@/domain/goals/engine";
import { evaluateAffordability } from "@/domain/affordability/engine";
import { generateSafeFinancialExplanation } from "@/integrations/gemini";
import { explainSuggestionChange, type AdvisorSnapshot } from "@/domain/advisor/engine";
import { computeAndPersistDailySuggestion, serializeJsonSafe } from "@/infrastructure/finance/unifiedCashflowService";

const AskSchema = z.object({
  question: z.string().min(2).max(600),
  language: z.enum(["en", "bn", "hi"]).optional(),
});

export async function GET() {
  const auth = await requireCustomer();
  if (!auth.ok) return auth.response;

  const data = await withUserContext(auth.customer.userId, async (tx) => {
    await computeAndPersistDailySuggestion(tx, auth.customer.userId, { persist: true });

    const [logsRes, sugRes] = await Promise.all([
      tx.query<Record<string, unknown>>(
        `SELECT id, provider_name, model_identifier, provenance_summary, output_validation_status, created_at::TEXT
         FROM ai_interaction_logs
         WHERE user_id = $1
         ORDER BY created_at DESC LIMIT 20`,
        [auth.customer.userId],
      ),
      tx.query<{
        suggestion_date: string;
        revision: number;
        planning_period_days: number;
        days_remaining_incl_today: number;
        available_cash_paise: string;
        protected_essentials_paise: string;
        unpaid_commitments_paise: string;
        buffer_paise: string;
        unallocated_remainder_paise: string;
        suggested_daily_paise: string;
        inputs_json: { obligations?: Array<{ id: string; label: string; amountPaise: string; dueDate: string }> };
      }>(
        `SELECT suggestion_date::TEXT, revision, planning_period_days, days_remaining_incl_today,
                available_cash_paise::TEXT, protected_essentials_paise::TEXT,
                unpaid_commitments_paise::TEXT, buffer_paise::TEXT,
                unallocated_remainder_paise::TEXT, suggested_daily_paise::TEXT, inputs_json
         FROM daily_savings_suggestions
         WHERE user_id = $1
         ORDER BY suggestion_date DESC, revision DESC
         LIMIT 2`,
        [auth.customer.userId],
      ),
    ]);

    const toSnap = (r: (typeof sugRes.rows)[number]): AdvisorSnapshot => ({
      suggestionDate: r.suggestion_date,
      planningPeriodDays: r.planning_period_days,
      daysRemainingInclToday: r.days_remaining_incl_today,
      availableCashPaise: BigInt(r.available_cash_paise),
      protectedEssentialsPaise: BigInt(r.protected_essentials_paise),
      unpaidCommitmentsPaise: BigInt(r.unpaid_commitments_paise),
      bufferPaise: BigInt(r.buffer_paise),
      freeCashPaise: BigInt(r.unallocated_remainder_paise),
      suggestedDailyPaise: BigInt(r.suggested_daily_paise),
      obligations: (r.inputs_json?.obligations ?? []).map((o) => ({
        id: o.id,
        label: o.label,
        amountPaise: BigInt(o.amountPaise),
        dueDate: o.dueDate,
      })),
    });

    const latestDiff =
      sugRes.rows.length > 0
        ? explainSuggestionChange({
            current: toSnap(sugRes.rows[0]),
            previous: sugRes.rows[1] ? toSnap(sugRes.rows[1]) : null,
          })
        : null;

    return serializeJsonSafe({
      interactions: logsRes.rows,
      suggestionComparison: latestDiff,
    });
  });

  return apiSuccess(data);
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
      const recRes = await tx.query<{ total: string }>(
        `SELECT COALESCE(SUM(ri.outstanding_amount_paise),0)::TEXT AS total
         FROM receivable_installments ri
         JOIN receivable_accounts ra ON ra.id = ri.receivable_account_id
         WHERE ra.user_id = $1 AND ra.archived_at IS NULL`,
        [auth.customer.userId],
      );
      const cf = await loadNormalizedCustomerCashflow(tx, auth.customer.userId);
      const istToday = cf.istToday;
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
          incomePeriodPaise: cf.periodIncomePaise,
          essentialExpensesPaise: cf.normalizedExpensesPaise,
          committedObligationsPaise: cf.committedObligationsPaise,
          protectedCashFloorPaise: cf.protectedCashFloorPaise,
          periodDays: cf.periodDays,
          savingRateBasisPoints: cf.effectiveSavingRateBps,
          allowDynamicPolicyRate: true,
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

      const sugRes = await tx.query<{
        suggestion_date: string;
        planning_period_days: number;
        days_remaining_incl_today: number;
        available_cash_paise: string;
        protected_essentials_paise: string;
        unpaid_commitments_paise: string;
        buffer_paise: string;
        unallocated_remainder_paise: string;
        suggested_daily_paise: string;
        inputs_json: { obligations?: Array<{ id: string; label: string; amountPaise: string; dueDate: string }> };
      }>(
        `SELECT suggestion_date::TEXT, planning_period_days, days_remaining_incl_today,
                available_cash_paise::TEXT, protected_essentials_paise::TEXT,
                unpaid_commitments_paise::TEXT, buffer_paise::TEXT,
                unallocated_remainder_paise::TEXT, suggested_daily_paise::TEXT, inputs_json
         FROM daily_savings_suggestions
         WHERE user_id = $1
         ORDER BY suggestion_date DESC, revision DESC
         LIMIT 2`,
        [auth.customer.userId],
      );
      const toSnap = (r: (typeof sugRes.rows)[number]): AdvisorSnapshot => ({
        suggestionDate: r.suggestion_date,
        planningPeriodDays: r.planning_period_days,
        daysRemainingInclToday: r.days_remaining_incl_today,
        availableCashPaise: BigInt(r.available_cash_paise),
        protectedEssentialsPaise: BigInt(r.protected_essentials_paise),
        unpaidCommitmentsPaise: BigInt(r.unpaid_commitments_paise),
        bufferPaise: BigInt(r.buffer_paise),
        freeCashPaise: BigInt(r.unallocated_remainder_paise),
        suggestedDailyPaise: BigInt(r.suggested_daily_paise),
        obligations: (r.inputs_json?.obligations ?? []).map((o) => ({
          id: o.id,
          label: o.label,
          amountPaise: BigInt(o.amountPaise),
          dueDate: o.dueDate,
        })),
      });
      const suggestionComparison =
        sugRes.rows.length > 0
          ? explainSuggestionChange({
              current: toSnap(sugRes.rows[0]),
              previous: sugRes.rows[1] ? toSnap(sugRes.rows[1]) : null,
            })
          : null;

      return {
        customerCode: auth.customer.customerCode,
        language,
        sixBalances,
        activeGoals,
        receivablesOutstandingPaise: recRes.rows[0]?.total ?? "0",
        suggestionComparison,
      };
    });

    const aiRes = await generateSafeFinancialExplanation({ question: input.question, context: {
      customerCode: context.customerCode,
      language: context.language,
      sixBalances: context.sixBalances,
      activeGoals: context.activeGoals,
      receivablesOutstandingPaise: context.receivablesOutstandingPaise,
    } });

    await withUserContext(auth.customer.userId, async (tx) => {
      await tx.query(
        `INSERT INTO ai_interaction_logs (
           user_id, provider_name, model_identifier, context_version, provenance_summary,
           prompt_hash, response_hash, output_validation_status
         ) VALUES ($1,$2,$3,'v1',$4::jsonb,$5,$6,$7)`,
        [
          auth.customer.userId,
          aiRes.mode === "GEMINI_API" ? "google-gemini-readonly" : "deterministic-explainer",
          aiRes.mode === "GEMINI_API" ? (aiRes.modelUsed ?? "gemini") : "rules-v1",
          JSON.stringify(aiRes.numericalClaims),
          aiRes.promptHash,
          aiRes.responseHash,
          aiRes.unsupportedClaimsDetected ? "REJECTED" : "ACCEPTED",
        ],
      );
    });

    return apiSuccess(
      serializeJsonSafe({
        ...aiRes,
        suggestionComparison: context.suggestionComparison,
      }),
    );
  } catch (err) {
    return handleRouteError(err);
  }
}
