import { type MoneyPaise } from "../money/money";

export type FlexibleStreakDayStatus = "SAVED" | "PROTECTED" | "MISSED" | "PENDING";

export interface StreakDayInput {
  localDate: string; // YYYY-MM-DD
  suggestedPaise: MoneyPaise; // dated suggestion for that day
  reportedSavedPaise: MoneyPaise; // recorded savings (unique per day)
  confirmedDepositPaise: MoneyPaise; // linked confirmed deposit (NOT added to reported!)
  hasConfirmedLink?: boolean; // true when confirmed deposit confirms the reported saving
  dayClosedWithCompleteRecords: boolean;
  isFuture?: boolean;
}

export interface StreakDayEvaluated extends StreakDayInput {
  effectiveSavedPaise: MoneyPaise; // deduplicated so confirming a reported ₹100 never becomes ₹200
  status: FlexibleStreakDayStatus;
  streakAfterDay: number;
}

export interface StreakBadgeAward {
  badgeCode: string;
  badgeTitle: string;
  badgeDescription: string;
  periodKey: string;
  awardedOn: string;
}

export interface FlexibleStreakResult {
  currentStreak: number;
  longestStreak: number;
  savedDaysCount: number;
  protectedDaysCount: number;
  missedDaysCount: number;
  pendingDaysCount: number;
  summaryMessage: string;
  days: StreakDayEvaluated[];
  lastSevenDays: StreakDayEvaluated[];
  earnedBadges: StreakBadgeAward[];
}

/**
 * Flexible Savings Streak (supports irregular earnings):
 * - ₹0 suggestion => PROTECTED (freezes streak count without penalty or deposit prompt).
 * - Positive-target day counts ONCE when effective saved >= target.
 * - Confirmed deposit linked to reported saving confirms it without counting twice (max, never sum when linked).
 * - Missing / open local day remains PENDING; MISSED is evaluated only after local day closes with complete records.
 * - Awards non-duplicate weekly achievements, consistency badges, and a single Recovery badge when resuming after protected/missed days.
 */
export function evaluateFlexibleSavingsStreak(params: {
  todayIso: string;
  dayRecords: StreakDayInput[];
}): FlexibleStreakResult {
  const sorted = [...params.dayRecords].sort((a, b) => a.localDate.localeCompare(b.localDate));

  let streak = 0;
  let longest = 0;
  let savedDaysCount = 0;
  let protectedDaysCount = 0;
  let missedDaysCount = 0;
  let pendingDaysCount = 0;
  let hadDifficultPeriod = false;
  let recoveryAwardedDate: string | null = null;

  const days: StreakDayEvaluated[] = [];

  for (const d of sorted) {
    // Prevent double counting when a deposit confirms an already-reported saving
    const effectiveSavedPaise =
      d.hasConfirmedLink !== false
        ? (d.confirmedDepositPaise > d.reportedSavedPaise ? d.confirmedDepositPaise : d.reportedSavedPaise)
        : d.reportedSavedPaise + d.confirmedDepositPaise;

    let status: FlexibleStreakDayStatus;
    if (d.isFuture || d.localDate > params.todayIso) {
      status = "PENDING";
    } else if (d.suggestedPaise === 0n) {
      status = "PROTECTED";
    } else if (effectiveSavedPaise >= d.suggestedPaise) {
      status = "SAVED";
    } else if (d.localDate === params.todayIso || !d.dayClosedWithCompleteRecords) {
      status = "PENDING";
    } else {
      status = "MISSED";
    }

    if (status === "SAVED") {
      savedDaysCount++;
      streak++;
      if (streak > longest) longest = streak;
      if (hadDifficultPeriod && !recoveryAwardedDate) {
        recoveryAwardedDate = d.localDate;
      }
    } else if (status === "PROTECTED") {
      protectedDaysCount++;
      if (streak > 0) {
        hadDifficultPeriod = true;
      }
      // Streak strictly frozen!
    } else if (status === "MISSED") {
      missedDaysCount++;
      hadDifficultPeriod = true;
      streak = 0;
    } else {
      pendingDaysCount++;
    }

    days.push({
      ...d,
      effectiveSavedPaise,
      status,
      streakAfterDay: streak,
    });
  }

  const lastSevenDays = days.slice(-7);
  const todayRec = days.find((d) => d.localDate === params.todayIso);

  let summaryMessage: string;
  if (todayRec?.status === "PROTECTED") {
    summaryMessage = `Your ${streak}-day streak is safe. Today's suggestion is ₹0.`;
  } else if (streak > 0) {
    summaryMessage = `Active ${streak}-day streak. Every qualifying or ₹0 protected day keeps your rhythm going.`;
  } else {
    summaryMessage = "Start at your own pace — ₹0 low-income days never break your streak.";
  }

  // Build deduplicated badges by (badgeCode, periodKey)
  const badgesMap = new Map<string, StreakBadgeAward>();
  const addBadge = (b: StreakBadgeAward) => {
    const key = `${b.badgeCode}|${b.periodKey}`;
    if (!badgesMap.has(key)) badgesMap.set(key, b);
  };

  if (longest >= 3) {
    addBadge({
      badgeCode: "STREAK_3_DAYS",
      badgeTitle: "3-Day Rhythm",
      badgeDescription: "Completed 3 qualifying savings days.",
      periodKey: "LIFETIME",
      awardedOn: days.find((d) => d.streakAfterDay >= 3)?.localDate ?? params.todayIso,
    });
  }
  if (longest >= 7) {
    addBadge({
      badgeCode: "CONSISTENCY_7_DAYS",
      badgeTitle: "Weekly Consistency",
      badgeDescription: "Reached a 7-day flexible savings streak.",
      periodKey: "LIFETIME",
      awardedOn: days.find((d) => d.streakAfterDay >= 7)?.localDate ?? params.todayIso,
    });
  }
  if (recoveryAwardedDate) {
    addBadge({
      badgeCode: "COMEBACK_RECOVERY",
      badgeTitle: "Strong Recovery",
      badgeDescription: "Resumed saving calmly after a protected ₹0 or missed period.",
      periodKey: recoveryAwardedDate.slice(0, 7),
      awardedOn: recoveryAwardedDate,
    });
  }
  const last7SavedOrProtected = lastSevenDays.filter((d) => d.status === "SAVED" || d.status === "PROTECTED").length;
  if (lastSevenDays.length === 7 && last7SavedOrProtected === 7) {
    addBadge({
      badgeCode: "WEEKLY_ALL_SAFE",
      badgeTitle: "Full Safe Week",
      badgeDescription: "Every day in the past 7 days was Saved or Protected.",
      periodKey: lastSevenDays[6].localDate,
      awardedOn: lastSevenDays[6].localDate,
    });
  }

  return {
    currentStreak: streak,
    longestStreak: longest,
    savedDaysCount,
    protectedDaysCount,
    missedDaysCount,
    pendingDaysCount,
    summaryMessage,
    days,
    lastSevenDays,
    earnedBadges: Array.from(badgesMap.values()),
  };
}
