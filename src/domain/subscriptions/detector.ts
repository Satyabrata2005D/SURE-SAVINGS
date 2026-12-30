import { divideRoundHalfEven, type MoneyPaise } from "../money/money";
import { addIsoDays, diffIsoDays, normalizeMerchantName, type LedgerTransaction } from "../transactions/engine";

export type SubscriptionFrequency = "WEEKLY" | "MONTHLY" | "QUARTERLY" | "YEARLY";
export type SubscriptionStatus = "SUGGESTED" | "CONFIRMED" | "KEEP" | "REVIEW_LATER" | "REJECTED";

export interface SubscriptionRecord {
  id: string;
  merchantNormalized: string;
  displayName: string;
  chargeAmountPaise: MoneyPaise;
  frequency: SubscriptionFrequency;
  nextRenewalDate: string | null;
  status: SubscriptionStatus;
  selectedForSavings: boolean;
  usageFlag: "NORMAL" | "RARELY_USED";
  priceHikeFromPaise?: MoneyPaise | null;
  overlapGroup?: string | null;
  linkedBillId?: string | null;
  cancellationSteps?: string | null;
  reminderDaysBefore?: number | null;
  transactionIds: string[];
  reviewReasons: string[];
}

export interface SubscriptionTotals {
  monthlyEquivalentPaise: MoneyPaise;
  estimatedYearlyPaise: MoneyPaise;
  selectedAnnualSavingsPaise: MoneyPaise;
  activeCount: number;
}

const EXCLUDED_BILL_PATTERNS =
  /\b(rent|landlord|house|electricity|bescom|tata power|cesc|mseb|emi|loan|mortgage|grocer|vegetable|milk|medical|medicine|hospital|school|tuition|fee|fuel|petrol|diesel)\b/i;

const OVERLAP_GROUPS: Array<{ group: string; rx: RegExp }> = [
  { group: "Video Streaming", rx: /netflix|prime video|hotstar|jiohotstar|sonyliv|zee5|youtube/i },
  { group: "Music Streaming", rx: /spotify|apple music|gaana|wynk|jiosaavn/i },
  { group: "Cloud Storage", rx: /icloud|google one|dropbox|onedrive/i },
  { group: "AI / Productivity", rx: /chatgpt|openai|claude|gemini|notion|canva/i },
];

export function subscriptionToYearlyPaise(amountPaise: MoneyPaise, frequency: SubscriptionFrequency): MoneyPaise {
  switch (frequency) {
    case "WEEKLY":
      return amountPaise * 52n;
    case "MONTHLY":
      return amountPaise * 12n;
    case "QUARTERLY":
      return amountPaise * 4n;
    case "YEARLY":
      return amountPaise;
  }
}

export function subscriptionToMonthlyEquivalentPaise(
  amountPaise: MoneyPaise,
  frequency: SubscriptionFrequency,
): MoneyPaise {
  return divideRoundHalfEven(subscriptionToYearlyPaise(amountPaise, frequency), 12n);
}

/**
 * Calculates active subscription monthly equivalent, yearly estimate, and selected-only savings.
 * - REJECTED items ("Not a subscription") are excluded from totals while expenses remain in ledger.
 */
export function computeSubscriptionTotals(subscriptions: SubscriptionRecord[]): SubscriptionTotals {
  const active = subscriptions.filter((s) => s.status !== "REJECTED");
  let estimatedYearlyPaise = 0n;
  let monthlyEquivalentPaise = 0n;
  let selectedAnnualSavingsPaise = 0n;

  for (const s of active) {
    const yearly = subscriptionToYearlyPaise(s.chargeAmountPaise, s.frequency);
    estimatedYearlyPaise += yearly;
    monthlyEquivalentPaise += subscriptionToMonthlyEquivalentPaise(s.chargeAmountPaise, s.frequency);
    if (s.selectedForSavings) {
      selectedAnnualSavingsPaise += yearly;
    }
  }

  return {
    monthlyEquivalentPaise,
    estimatedYearlyPaise,
    selectedAnnualSavingsPaise,
    activeCount: active.length,
  };
}

/**
 * Detects candidate recurring subscriptions from posted EXPENSE transactions.
 * - Groups by normalized merchant; allows small calendar shifts and price changes.
 * - Excludes rent, utilities, EMIs, groceries, medical, and frequent one-off purchases (<25d avg gap for monthly).
 */
export function detectSubscriptionCandidates(params: {
  transactions: LedgerTransaction[];
  existingSubscriptions?: SubscriptionRecord[];
}): Array<{
  merchantNormalized: string;
  displayName: string;
  chargeAmountPaise: MoneyPaise;
  frequency: SubscriptionFrequency;
  nextRenewalDate: string;
  priceHikeFromPaise: MoneyPaise | null;
  overlapGroup: string | null;
  transactionIds: string[];
  reviewReasons: string[];
}> {
  const rejectedKeys = new Set(
    (params.existingSubscriptions ?? [])
      .filter((s) => s.status === "REJECTED")
      .map((s) => `${s.merchantNormalized}|${s.frequency}`),
  );

  const grouped = new Map<string, LedgerTransaction[]>();
  for (const tx of params.transactions) {
    if (tx.status !== "POSTED" || tx.transactionType !== "EXPENSE" || tx.duplicateOfTransactionId) {
      continue;
    }
    const rawName = tx.merchantRaw || tx.notes || "";
    if (!rawName || EXCLUDED_BILL_PATTERNS.test(rawName) || EXCLUDED_BILL_PATTERNS.test(tx.category)) {
      continue;
    }
    const norm = tx.merchantNormalized || normalizeMerchantName(rawName);
    if (!norm || norm === "unknown") continue;
    const arr = grouped.get(norm) ?? [];
    arr.push(tx);
    grouped.set(norm, arr);
  }

  const candidates = [];
  for (const [norm, list] of grouped.entries()) {
    if (list.length < 2) continue;
    const sorted = [...list].sort((a, b) => a.localDate.localeCompare(b.localDate));

    const gaps: number[] = [];
    for (let i = 1; i < sorted.length; i++) {
      gaps.push(diffIsoDays(sorted[i - 1].localDate, sorted[i].localDate));
    }
    const avgGap = gaps.reduce((a, b) => a + b, 0) / gaps.length;

    let frequency: SubscriptionFrequency | null = null;
    if (avgGap >= 24 && avgGap <= 38) frequency = "MONTHLY";
    else if (avgGap >= 80 && avgGap <= 105) frequency = "QUARTERLY";
    else if (avgGap >= 350 && avgGap <= 385) frequency = "YEARLY";
    else if (avgGap >= 6 && avgGap <= 8 && sorted.length >= 3) frequency = "WEEKLY";
    if (!frequency) continue; // ignore irregular / frequent one-offs

    if (rejectedKeys.has(`${norm}|${frequency}`)) continue;

    // Check price variance: allow up to 35% shift (price hikes), otherwise treat as inconsistent variable spend
    const amounts = sorted.map((t) => t.amountPaise);
    const minAmt = amounts.reduce((m, v) => (v < m ? v : m), amounts[0]);
    const maxAmt = amounts.reduce((m, v) => (v > m ? v : m), amounts[0]);
    if (minAmt > 0n && maxAmt * 100n > minAmt * 135n) {
      continue;
    }

    const latest = sorted[sorted.length - 1];
    const prior = sorted[sorted.length - 2];
    const priceHikeFromPaise = latest.amountPaise > prior.amountPaise ? prior.amountPaise : null;

    const overlap = OVERLAP_GROUPS.find((g) => g.rx.test(norm) || g.rx.test(latest.merchantRaw || ""))?.group ?? null;
    const reviewReasons: string[] = [];
    if (priceHikeFromPaise !== null) {
      reviewReasons.push("Price increased vs previous charge");
    }
    if (overlap) {
      reviewReasons.push(`Category: ${overlap} (check for overlap)`);
    }
    if (sorted.length >= 3 && reviewReasons.length === 0) {
      reviewReasons.push(`Recurring ${frequency.toLowerCase()} charge (${sorted.length} payments)`);
    }

    const nextDays = frequency === "WEEKLY" ? 7 : frequency === "MONTHLY" ? 30 : frequency === "QUARTERLY" ? 91 : 365;
    candidates.push({
      merchantNormalized: norm,
      displayName: latest.merchantRaw || norm,
      chargeAmountPaise: latest.amountPaise,
      frequency,
      nextRenewalDate: addIsoDays(latest.localDate, nextDays),
      priceHikeFromPaise,
      overlapGroup: overlap,
      transactionIds: sorted.map((t) => t.id),
      reviewReasons,
    });
  }

  return candidates;
}
