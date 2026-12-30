import { apiSuccess } from "@/contracts/api";
import { withUserContext } from "@/infrastructure/db/client";
import { handleRouteError, requireCustomer } from "@/infrastructure/http/routeHelpers";
import { addIsoDays, getIstTodayIso } from "@/domain/transactions/engine";
import { computeAndPersistDailySuggestion } from "@/infrastructure/finance/unifiedCashflowService";

/**
 * Explicit user-triggered demo workspace loader & cleaner (Q6).
 * Every row is flagged `is_demo_fixture = TRUE` so real records remain cleanly isolated.
 */
export async function POST() {
  try {
    const auth = await requireCustomer();
    if (!auth.ok) return auth.response;

    const result = await withUserContext(auth.customer.userId, async (tx) => {
      const today = getIstTodayIso();
      const uid = auth.customer.userId;

      // Clean any previous demo rows first so reloading stays idempotent
      await clearDemoRows(tx, uid);

      // 1. Opening cash baseline
      await tx.query(
        `UPDATE user_profiles
         SET unallocated_cash_paise = 1200000, planning_period_days = 5,
             planning_buffer_paise = 100000, last_balance_updated_at = now()
         WHERE user_id = $1`,
        [uid],
      );

      // 2. Demo income source + today's earnings (₹800 paid + ₹500 due tomorrow)
      const src = await tx.query<{ id: string }>(
        `INSERT INTO income_sources (user_id, source_name, income_frequency, is_variable, is_demo_fixture)
         VALUES ($1,'Design Freelance','IRREGULAR',TRUE,TRUE) RETURNING id`,
        [uid],
      );
      const earnPaid = await tx.query<{ id: string }>(
        `INSERT INTO income_entries (
           user_id, income_source_id, amount_paise, earning_date, provenance,
           receipt_status, source_label, notes, is_demo_fixture
         ) VALUES ($1,$2,80000,$3,'SELF_REPORTED','PAID_NOW','Delivery Shifts','DEMO: Paid same day',TRUE)
         RETURNING id`,
        [uid, src.rows[0].id, today],
      );
      await tx.query(
        `INSERT INTO income_entries (
           user_id, income_source_id, amount_paise, earning_date, provenance,
           receipt_status, expected_receipt_date, source_label, notes, is_demo_fixture
         ) VALUES ($1,$2,50000,$3,'SELF_REPORTED','UNPAID',$4,'Design Freelance','DEMO: Due tomorrow',TRUE)`,
        [uid, src.rows[0].id, today, addIsoDays(today, 1)],
      );
      await tx.query(
        `INSERT INTO transactions (
           user_id, local_date, transaction_type, amount_paise, category, merchant_raw,
           merchant_normalized, account_label, status, earning_entry_id, notes, is_demo_fixture
         ) VALUES ($1,$2,'INCOME_RECEIPT',80000,'Earnings','Delivery Shifts','delivery shifts','Primary Bank','POSTED',$3,'DEMO: Same-day receipt',TRUE)`,
        [uid, today, earnPaid.rows[0].id],
      );

      // 3. 20 days of ₹150 Food baseline + ₹250 & ₹350 today (= ₹600 spike, 4× usual!) + refund example
      for (let offset = 20; offset >= 1; offset--) {
        const dt = addIsoDays(today, -offset);
        await tx.query(
          `INSERT INTO transactions (
             user_id, local_date, transaction_type, amount_paise, category, merchant_raw,
             merchant_normalized, account_label, status, notes, is_demo_fixture
           ) VALUES ($1,$2,'EXPENSE',15000,'Food','Local Tiffin','local tiffin','UPI','POSTED','DEMO: Usual daily meal',TRUE)`,
          [uid, dt],
        );
        await tx.query(
          `INSERT INTO daily_records (user_id, local_date, zero_spend_confirmed, records_complete, is_demo_fixture)
           VALUES ($1,$2,FALSE,TRUE,TRUE)
           ON CONFLICT (user_id, local_date) DO UPDATE SET records_complete = TRUE`,
          [uid, dt],
        );
      }
      await tx.query(
        `INSERT INTO transactions (
           user_id, local_date, transaction_type, amount_paise, category, merchant_raw,
           merchant_normalized, account_label, status, notes, is_demo_fixture
         ) VALUES
           ($1,$2,'EXPENSE',25000,'Food','Spice Bistro','spice bistro','UPI','POSTED','DEMO: Lunch',TRUE),
           ($1,$2,'EXPENSE',35000,'Food','Evening Dinner','evening dinner','UPI','POSTED','DEMO: Dinner',TRUE),
           ($1,$3,'REFUND',10000,'Food','Spice Bistro Refund','spice bistro','UPI','POSTED','DEMO: Partial refund',TRUE)`,
        [uid, today, addIsoDays(today, -1)],
      );

      // 4. Recurring subscriptions (3× ₹299 monthly + 1× ₹1,200 annual)
      for (const mOff of [62, 32, 2]) {
        await tx.query(
          `INSERT INTO transactions (
             user_id, local_date, transaction_type, amount_paise, category, merchant_raw,
             merchant_normalized, account_label, status, notes, is_demo_fixture
           ) VALUES ($1,$2,'EXPENSE',29900,'Entertainment','StreamBox Pro','streambox pro','Card','POSTED','DEMO: Monthly OTT',TRUE)`,
          [uid, addIsoDays(today, -mOff)],
        );
      }
      await tx.query(
        `INSERT INTO subscriptions (
           user_id, merchant_normalized, display_name, charge_amount_paise, frequency,
           next_renewal_date, status, cancellation_steps, is_demo_fixture
         ) VALUES
           ($1,'cloudvault','CloudVault Annual',120000,'YEARLY',$2,'CONFIRMED','Open Settings > Billing > Cancel plan',TRUE)
         ON CONFLICT (user_id, merchant_normalized, frequency) DO NOTHING`,
        [uid, addIsoDays(today, 45)],
      );

      // 5. Upcoming bills (#9)
      await tx.query(
        `INSERT INTO bills_commitments (
           user_id, title, category, expected_amount_paise, due_date, recurrence, confirmed, is_essential, is_demo_fixture
         ) VALUES
           ($1,'House Rent','RENT',600000,$2,'MONTHLY',TRUE,TRUE,TRUE),
           ($1,'Bike EMI','EMI',250000,$3,'MONTHLY',TRUE,TRUE,TRUE),
           ($1,'Broadband','INTERNET',79900,$4,'MONTHLY',TRUE,FALSE,TRUE)`,
        [uid, addIsoDays(today, 2), addIsoDays(today, 4), addIsoDays(today, 9)],
      );

      // 6. Emergency Shield config (₹15,000/mo essentials, 2-mo target = ₹30,000)
      await tx.query(
        `INSERT INTO emergency_shield_config (
           user_id, coverage_months_tenths, alert_threshold_days, source_mode,
           monthly_budget_rows, essentials_confirmed_at, updated_at
         ) VALUES ($1,20,20,'MANUAL_BUDGET',$2::jsonb,now(),now())
         ON CONFLICT (user_id) DO UPDATE SET
           coverage_months_tenths = 20, alert_threshold_days = 20,
           monthly_budget_rows = $2::jsonb, essentials_confirmed_at = now(), updated_at = now()`,
        [
          uid,
          JSON.stringify({
            housingPaise: "600000",
            groceriesPaise: "450000",
            utilitiesPaise: "150000",
            transportPaise: "150000",
            medicinesPaise: "100000",
            otherPaise: "50000",
          }),
        ],
      );

      // 7. Two dated suggestions (yesterday ₹200/d vs today ₹120/d for #1 demo!)
      await tx.query(
        `INSERT INTO daily_savings_suggestions (
           user_id, suggestion_date, revision, planning_period_days, period_end_date,
           days_remaining_incl_today, available_cash_paise, protected_essentials_paise,
           unpaid_commitments_paise, buffer_paise, unallocated_remainder_paise,
           suggested_daily_paise, inputs_json, assumptions_json, is_demo_fixture
         ) VALUES ($1,$2,1,5,$3,5,100000,0,0,0,100000,20000,'{"obligations":[]}'::jsonb,'["DEMO earlier snapshot"]'::jsonb,TRUE)
         ON CONFLICT (user_id, suggestion_date, revision) DO NOTHING`,
        [uid, addIsoDays(today, -1), addIsoDays(today, 3)],
      );
      await computeAndPersistDailySuggestion(tx, uid, { persist: true });

      return { loaded: true, label: "DEMO FIXTURE — Clearly separated sample data loaded." };
    });

    return apiSuccess(result, 201);
  } catch (err) {
    return handleRouteError(err);
  }
}

export async function DELETE() {
  try {
    const auth = await requireCustomer();
    if (!auth.ok) return auth.response;

    await withUserContext(auth.customer.userId, async (tx) => {
      await clearDemoRows(tx, auth.customer.userId);
    });
    return apiSuccess({ cleared: true });
  } catch (err) {
    return handleRouteError(err);
  }
}

async function clearDemoRows(
  tx: Parameters<Parameters<typeof withUserContext>[1]>[0],
  userId: string,
) {
  await tx.query(`DELETE FROM expense_anomaly_reviews WHERE user_id = $1 AND is_demo_fixture = TRUE`, [userId]);
  await tx.query(`DELETE FROM subscriptions WHERE user_id = $1 AND is_demo_fixture = TRUE`, [userId]);
  await tx.query(`DELETE FROM streak_badges WHERE user_id = $1 AND is_demo_fixture = TRUE`, [userId]);
  await tx.query(`DELETE FROM daily_savings_suggestions WHERE user_id = $1 AND is_demo_fixture = TRUE`, [userId]);
  await tx.query(`DELETE FROM transactions WHERE user_id = $1 AND is_demo_fixture = TRUE`, [userId]);
  await tx.query(`DELETE FROM daily_records WHERE user_id = $1 AND is_demo_fixture = TRUE`, [userId]);
  await tx.query(`DELETE FROM bills_commitments WHERE user_id = $1 AND is_demo_fixture = TRUE`, [userId]);
  await tx.query(`DELETE FROM income_entries WHERE user_id = $1 AND is_demo_fixture = TRUE`, [userId]);
  await tx.query(`DELETE FROM income_sources WHERE user_id = $1 AND is_demo_fixture = TRUE`, [userId]);
}
