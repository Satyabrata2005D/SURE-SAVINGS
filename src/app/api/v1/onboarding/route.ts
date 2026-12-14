import { NextRequest } from "next/server";
import { z } from "zod";
import { apiSuccess } from "@/contracts/api";
import { withUserContext } from "@/infrastructure/db/client";
import { handleRouteError, requireCustomer } from "@/infrastructure/http/routeHelpers";
import { appendAuditLog } from "@/infrastructure/security/audit";
import { computeAndSnapshotSixBalances } from "@/infrastructure/ledger/ledgerService";
import { evaluateAffordability } from "@/domain/affordability/engine";

const SaveOnboardingProgressSchema = z.object({
  onboardingStep: z.number().int().min(1).max(11).optional(),
  hasCurrentIncome: z.boolean().nullable().optional(),
  draft: z.record(z.string(), z.unknown()).optional(),
});

const ActivateOnboardingSchema = z.object({
  action: z.literal("ACTIVATE"),
  hasCurrentIncome: z.boolean().optional(),
});

export async function GET() {
  const auth = await requireCustomer();
  if (!auth.ok) return auth.response;

  const state = await withUserContext(auth.customer.userId, async (tx) => {
    const profRes = await tx.query<{
      customer_code: string;
      full_legal_name: string;
      phone_e164: string | null;
      email: string | null;
      profession_group_label: string | null;
      occupation_label: string | null;
      income_range_label: string | null;
      preferred_language: string;
      city: string | null;
      district: string | null;
      state: string | null;
      pin_code: string | null;
      has_current_income: boolean | null;
      onboarding_step: number;
      onboarding_completed_at: string | null;
      onboarding_draft: Record<string, unknown>;
    }>(
      `SELECT u.customer_code, p.full_legal_name, u.phone_e164, u.email::TEXT,
              p.profession_group_label, p.occupation_label, p.income_range_label, p.preferred_language,
              p.city, p.district, p.state, p.pin_code,
              p.has_current_income, p.onboarding_step, p.onboarding_completed_at::TEXT, p.onboarding_draft
       FROM users u
       JOIN user_profiles p ON p.user_id = u.id
       WHERE u.id = $1`,
      [auth.customer.userId],
    );

    const [kyc, sources, incomeEntries, expenses, aff, goals, pockets, receivables, participants, categories, balances] =
      await Promise.all([
        tx.query<Record<string, unknown>>(
          `SELECT id, document_type, status::TEXT, masked_identifier, verification_method, submitted_at::TEXT
           FROM identity_verifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 3`,
          [auth.customer.userId],
        ),
        tx.query<Record<string, unknown>>(
          `SELECT id, source_name, income_frequency::TEXT, expected_amount_paise::TEXT, is_variable, started_on::TEXT, notes
           FROM income_sources WHERE user_id = $1 AND archived_at IS NULL ORDER BY created_at DESC`,
          [auth.customer.userId],
        ),
        tx.query<{ total: string }>(`SELECT COALESCE(SUM(amount_paise),0)::TEXT AS total FROM income_entries WHERE user_id = $1`, [
          auth.customer.userId,
        ]),
        tx.query<Record<string, unknown>>(
          `SELECT id, expense_label, amount_paise::TEXT, expense_frequency::TEXT, payment_date::TEXT, period_start::TEXT, period_end::TEXT, recurring, description
           FROM essential_expense_profiles WHERE user_id = $1 AND archived_at IS NULL ORDER BY created_at DESC`,
          [auth.customer.userId],
        ),
        tx.query<{ committed_obligations_paise: string; protected_cash_floor_paise: string; period_days: number }>(
          `SELECT committed_obligations_paise::TEXT, protected_cash_floor_paise::TEXT, period_days
           FROM affordability_profiles WHERE user_id = $1`,
          [auth.customer.userId],
        ),
        tx.query<Record<string, unknown>>(
          `SELECT id, goal_name, description, target_amount_paise::TEXT, start_date::TEXT, end_date::TEXT, status::TEXT, priority_rank
           FROM savings_goals WHERE user_id = $1 AND archived_at IS NULL ORDER BY COALESCE(priority_rank, 999) ASC`,
          [auth.customer.userId],
        ),
        tx.query<Record<string, unknown>>(
          `SELECT id, pocket_name, target_amount_paise::TEXT, contribution_frequency::TEXT, description
           FROM emergency_pockets WHERE user_id = $1 AND archived_at IS NULL ORDER BY created_at DESC`,
          [auth.customer.userId],
        ),
        tx.query<Record<string, unknown>>(
          `SELECT ra.id, ra.receivable_code, ra.payer_name, ra.payment_purpose, rs.expected_amount_paise::TEXT, rs.frequency::TEXT, rs.next_due_date::TEXT
           FROM receivable_accounts ra
           LEFT JOIN receivable_schedules rs ON rs.receivable_account_id = ra.id AND rs.archived_at IS NULL
           WHERE ra.user_id = $1 AND ra.archived_at IS NULL ORDER BY ra.created_at DESC`,
          [auth.customer.userId],
        ),
        tx.query<Record<string, unknown>>(
          `SELECT id, goal_id, display_name, relationship_label, notes
           FROM goal_participants WHERE user_id = $1 AND archived_at IS NULL ORDER BY created_at DESC`,
          [auth.customer.userId],
        ),
        tx.query<Record<string, unknown>>(
          `SELECT gc.id, gc.goal_id, gc.parent_category_id, gc.category_name, gc.priority_tier,
                  COALESCE(gca.allocated_amount_paise, 0)::TEXT AS allocated_amount_paise
           FROM goal_categories gc
           JOIN savings_goals sg ON sg.id = gc.goal_id
           LEFT JOIN goal_category_allocations gca ON gca.category_id = gc.id AND gca.archived_at IS NULL AND gca.effective_to IS NULL
           WHERE sg.user_id = $1 AND gc.archived_at IS NULL
           ORDER BY COALESCE(gc.priority_rank, 999) ASC, gc.created_at ASC`,
          [auth.customer.userId],
        ),
        computeAndSnapshotSixBalances(tx, auth.customer.userId, false),
      ]);

    const expTotalPaise = expenses.rows.reduce((sum, r) => sum + BigInt(String(r.amount_paise ?? "0")), 0n);
    const incTotalPaise =
      BigInt(incomeEntries.rows[0]?.total ?? "0") > 0n
        ? BigInt(incomeEntries.rows[0].total)
        : sources.rows.reduce((sum, s) => sum + BigInt(String(s.expected_amount_paise ?? "0")), 0n);
    const affRow = aff.rows[0] ?? { committed_obligations_paise: "0", protected_cash_floor_paise: "0", period_days: 30 };

    const affordability = evaluateAffordability({
      goalTargetPaise: BigInt(String(goals.rows[0]?.target_amount_paise ?? "0")),
      eligibleSavingsPaise: 0n,
      remainingDays: affRow.period_days,
      incomePeriodPaise: incTotalPaise,
      essentialExpensesPaise: expTotalPaise,
      committedObligationsPaise: BigInt(affRow.committed_obligations_paise),
      protectedCashFloorPaise: BigInt(affRow.protected_cash_floor_paise),
      periodDays: affRow.period_days,
    });

    const p = profRes.rows[0];
    return {
      profile: p,
      isCompleted: Boolean(p?.onboarding_completed_at),
      currentStep: p?.onboarding_step ?? 1,
      hasCurrentIncome: p?.has_current_income ?? null,
      draft: p?.onboarding_draft ?? {},
      kyc: kyc.rows,
      incomeSources: sources.rows,
      totalIncomeEstimatePaise: incTotalPaise.toString(),
      expenses: expenses.rows,
      totalExpensesPaise: expTotalPaise.toString(),
      affordabilityProfile: affRow,
      affordabilityPreview: {
        availableSurplusPaise: affordability.availableSurplusPaise.toString(),
        savingCeilingPaise: affordability.savingCeilingPaise.toString(),
        affordableDailyPaise: affordability.affordableDailyPaise.toString(),
      },
      goals: goals.rows,
      categories: categories.rows,
      participants: participants.rows,
      emergencyPockets: pockets.rows,
      receivables: receivables.rows,
      sixBalances: balances,
    };
  });

  return apiSuccess(state);
}

export async function PATCH(req: NextRequest) {
  try {
    const auth = await requireCustomer();
    if (!auth.ok) return auth.response;
    const input = SaveOnboardingProgressSchema.parse(await req.json());

    const updated = await withUserContext(auth.customer.userId, async (tx) => {
      const res = await tx.query<{ onboarding_step: number; has_current_income: boolean | null; onboarding_draft: Record<string, unknown> }>(
        `UPDATE user_profiles
         SET onboarding_step = COALESCE($2, onboarding_step),
             has_current_income = CASE WHEN $3::boolean IS NULL THEN has_current_income ELSE $3::boolean END,
             onboarding_draft = CASE WHEN $4::jsonb IS NULL THEN onboarding_draft ELSE onboarding_draft || $4::jsonb END,
             updated_at = now()
         WHERE user_id = $1
         RETURNING onboarding_step, has_current_income, onboarding_draft`,
        [
          auth.customer.userId,
          input.onboardingStep ?? null,
          input.hasCurrentIncome ?? null,
          input.draft ? JSON.stringify(input.draft) : null,
        ],
      );
      return res.rows[0];
    });

    return apiSuccess(updated);
  } catch (err) {
    return handleRouteError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireCustomer();
    if (!auth.ok) return auth.response;
    const input = ActivateOnboardingSchema.parse(await req.json());

    const activated = await withUserContext(auth.customer.userId, async (tx) => {
      const res = await tx.query<{ onboarding_completed_at: string; onboarding_step: number }>(
        `UPDATE user_profiles
         SET onboarding_completed_at = COALESCE(onboarding_completed_at, now()),
             onboarding_step = 11,
             has_current_income = COALESCE($2, has_current_income),
             updated_at = now()
         WHERE user_id = $1
         RETURNING onboarding_completed_at::TEXT, onboarding_step`,
        [auth.customer.userId, input.hasCurrentIncome ?? null],
      );

      await appendAuditLog(tx, {
        actorType: "CUSTOMER",
        actorId: auth.customer.userId,
        action: "ONBOARDING_WORKSPACE_ACTIVATED",
        resourceType: "USER_PROFILE",
        resourceId: auth.customer.userId,
        customerId: auth.customer.userId,
        newState: { onboardingStep: 11, activated: true },
      });

      return res.rows[0];
    });

    return apiSuccess({ activated: true, ...activated });
  } catch (err) {
    return handleRouteError(err);
  }
}
