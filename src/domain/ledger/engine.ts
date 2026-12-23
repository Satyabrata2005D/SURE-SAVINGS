import { assertPositivePaise, MoneyPaise } from "../money/money";

export type LedgerBookType =
  | "TRACKING_MEMO"
  | "CUSTODY_MIRROR"
  | "EMERGENCY_FUND"
  | "COMMITMENT";

export type PostingSide = "DEBIT" | "CREDIT";

export interface LedgerPostingDraft {
  accountId: string;
  accountCode: string;
  ledgerBookId: string;
  side: PostingSide;
  amountPaise: MoneyPaise;
  currency: "INR";
}

export interface JournalDraft {
  ledgerBookId: string;
  bookType: LedgerBookType;
  currency: "INR";
  postings: LedgerPostingDraft[];
}

export interface SixBalanceTaxonomy {
  plannedAllocationPaise: MoneyPaise;
  selfReportedSavingsPaise: MoneyPaise;
  pendingDepositPaise: MoneyPaise;
  verifiedDepositedBalancePaise: MoneyPaise;
  availableEmergencyBalancePaise: MoneyPaise;
  lockedCommitmentBalancePaise: MoneyPaise;
}

/**
 * Section 3.7.5 / ADR-04: Enforces double-entry invariant before posting:
 * - At least 2 postings
 * - Every posting amount > 0n
 * - All postings belong to the same ledger book & currency
 * - SUM(DEBIT) === SUM(CREDIT) strictly in integer paise
 */
export function validateBalancedJournal(draft: JournalDraft): {
  debitTotalPaise: MoneyPaise;
  creditTotalPaise: MoneyPaise;
  postingCount: number;
} {
  if (draft.postings.length < 2) {
    throw new Error("LEDGER_IMBALANCE: A posted journal requires at least two postings");
  }

  let debitTotal = 0n;
  let creditTotal = 0n;

  for (const p of draft.postings) {
    assertPositivePaise(p.amountPaise, `posting(${p.accountCode})`);
    if (p.ledgerBookId !== draft.ledgerBookId) {
      throw new Error("LEDGER_IMBALANCE: All postings must belong to the journal's ledger book");
    }
    if (p.currency !== draft.currency) {
      throw new Error("LEDGER_IMBALANCE: Posting currency mismatch");
    }
    if (p.side === "DEBIT") {
      debitTotal += p.amountPaise;
    } else {
      creditTotal += p.amountPaise;
    }
  }

  if (debitTotal !== creditTotal) {
    throw new Error(
      `LEDGER_IMBALANCE: Debit total (${debitTotal}) does not equal credit total (${creditTotal})`,
    );
  }

  return {
    debitTotalPaise: debitTotal,
    creditTotalPaise: creditTotal,
    postingCount: draft.postings.length,
  };
}

/**
 * INV-05 / INV-06: Ensures self-reported savings and planned allocations never inflate verified custody balances.
 */
export function assertSixBalanceSeparation(balances: SixBalanceTaxonomy): SixBalanceTaxonomy {
  const entries = Object.entries(balances) as Array<[keyof SixBalanceTaxonomy, MoneyPaise]>;
  for (const [key, val] of entries) {
    if (val < 0n) {
      throw new Error(`LEDGER_SEPARATION_VIOLATION: Negative balance detected for ${key}: ${val.toString()}`);
    }
  }
  const isolatedVerifiedTotal =
    balances.availableEmergencyBalancePaise + balances.lockedCommitmentBalancePaise;
  if (isolatedVerifiedTotal > balances.verifiedDepositedBalancePaise) {
    throw new Error(
      `LEDGER_SEPARATION_VIOLATION: Emergency (${balances.availableEmergencyBalancePaise}) + Locked Commitment (${balances.lockedCommitmentBalancePaise}) exceeds Verified Deposited Balance (${balances.verifiedDepositedBalancePaise}).`,
    );
  }
  return balances;
}
