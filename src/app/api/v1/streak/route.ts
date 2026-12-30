import { apiSuccess } from "@/contracts/api";
import { withUserContext } from "@/infrastructure/db/client";
import { requireCustomer } from "@/infrastructure/http/routeHelpers";
import { evaluateFlexibleSavingsStreak, type StreakDayInput } from "@/domain/goals/streak";
import { addIsoDays, getIstTodayIso } from "@/domain/transactions/engine";
import { loadDailyMarkers, serializeJsonSafe } from "@/infrastructure/finance/unifiedCashflowService";

export async function GET() {
  const auth = await requireCustomer();
  if (!auth.ok) return auth.response;

  const data = await withUserContext(auth.customer.userId, async (tx) => {
    const todayIso = getIstTodayIso();
    const fromDate = addIsoDays(todayIso, -27);
    const { completeRecordDates } = await loadDailyMarkers(tx, auth.customer.userId);

    const [sugRes, calRes, txSaveRes] = await Promise.all([
      tx.query<{ suggestion_date: string; suggested_daily_paise: string }>(
        `SELECT DISTINCT ON (suggestion_date) suggestion_date::TEXT, suggested_daily_paise::TEXT
         FROM daily_savings_suggestions
         WHERE user_id = $1 AND suggestion_date >= $2
         ORDER BY suggestion_date ASC, revision DESC`,
        [auth.customer.userId, fromDate],
      ),
      tx.query<{
        entry_date: string;
        reported: string;
        verified: string;
        linked_count: string;
      }>(
        `SELECT entry_date::TEXT,
                COALESCE(SUM(amount_paise) FILTER (WHERE entry_type='SELF_REPORTED' AND entry_status='RECORDED'), 0)::TEXT AS reported,
                COALESCE(SUM(amount_paise) FILTER (WHERE entry_type='PARTNER_VERIFIED' AND entry_status='VERIFIED'), 0)::TEXT AS verified,
                COUNT(*) FILTER (WHERE confirmed_deposit_transaction_id IS NOT NULL)::TEXT AS linked_count
         FROM savings_calendar_entries
         WHERE user_id = $1 AND entry_date >= $2
         GROUP BY entry_date`,
        [auth.customer.userId, fromDate],
      ),
      tx.query<{ local_date: string; total: string }>(
        `SELECT local_date::TEXT, COALESCE(SUM(amount_paise), 0)::TEXT AS total
         FROM transactions
         WHERE user_id = $1 AND transaction_type='SAVINGS_TRANSFER' AND status='POSTED' AND local_date >= $2
         GROUP BY local_date`,
        [auth.customer.userId, fromDate],
      ),
    ]);

    const sugByDate = new Map(sugRes.rows.map((r) => [r.suggestion_date, BigInt(r.suggested_daily_paise)]));
    const calByDate = new Map(
      calRes.rows.map((r) => [
        r.entry_date,
        {
          reported: BigInt(r.reported),
          verified: BigInt(r.verified),
          hasLink: Number(r.linked_count) > 0,
        },
      ]),
    );
    const txByDate = new Map(txSaveRes.rows.map((r) => [r.local_date, BigInt(r.total)]));

    const dayRecords: StreakDayInput[] = [];
    let cursor = fromDate;
    while (cursor <= todayIso) {
      const sug = sugByDate.get(cursor);
      const cal = calByDate.get(cursor);
      const txSave = txByDate.get(cursor) ?? 0n;
      const reported = cal?.reported ?? 0n;
      const confirmed = (cal?.verified ?? 0n) > txSave ? (cal?.verified ?? 0n) : txSave;

      // Only include days that have a saved suggestion or activity (avoid false misses on days with missing data)
      if (sug !== undefined || reported > 0n || confirmed > 0n) {
        dayRecords.push({
          localDate: cursor,
          suggestedPaise: sug ?? 0n,
          reportedSavedPaise: reported,
          confirmedDepositPaise: confirmed,
          hasConfirmedLink: true,
          dayClosedWithCompleteRecords: cursor < todayIso && completeRecordDates.has(cursor),
        });
      }
      cursor = addIsoDays(cursor, 1);
    }

    const result = evaluateFlexibleSavingsStreak({ todayIso, dayRecords });

    // Persist newly earned badges idempotently (unique constraint prevents duplicates!)
    for (const b of result.earnedBadges) {
      await tx.query(
        `INSERT INTO streak_badges (user_id, badge_code, badge_title, badge_description, period_key, awarded_on)
         VALUES ($1,$2,$3,$4,$5,$6)
         ON CONFLICT (user_id, badge_code, period_key) DO NOTHING`,
        [auth.customer.userId, b.badgeCode, b.badgeTitle, b.badgeDescription, b.periodKey, b.awardedOn],
      );
    }

    return serializeJsonSafe({ todayIso, streak: result });
  });

  return apiSuccess(data);
}
