import { assertNonNegativePaise, type MoneyPaise } from "../money/money";

export type TransactionType =
  | "INCOME_RECEIPT"
  | "EXPENSE"
  | "REFUND"
  | "SAVINGS_TRANSFER"
  | "BILL_PAYMENT"
  | "ADJUSTMENT";

export type TransactionStatus = "POSTED" | "REVERSED";

export interface LedgerTransaction {
  id: string;
  localDate: string; // YYYY-MM-DD in user's local timezone (IST)
  transactionType: TransactionType;
  amountPaise: MoneyPaise;
  category: string;
  merchantRaw?: string | null;
  merchantNormalized?: string | null;
  accountLabel: string;
  status: TransactionStatus;
  externalReference?: string | null;
  earningEntryId?: string | null;
  receivablePaymentId?: string | null;
  billId?: string | null;
  goalId?: string | null;
  calendarEntryId?: string | null;
  refundOfTransactionId?: string | null;
  reversesTransactionId?: string | null;
  duplicateOfTransactionId?: string | null;
  notes?: string | null;
}

/**
 * Normalizes a merchant name for grouping recurring charges / subscriptions without altering display label.
 */
export function normalizeMerchantName(raw: string | null | undefined): string {
  if (!raw) return "unknown";
  return raw
    .toLowerCase()
    .replace(/\b(upi|imps|neft|pos|txn|ref|india|pvt|ltd|private|limited|billing|autopay)\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ") || "unknown";
}

/**
 * Filters out reversed, duplicate, and reversal-target rows so every financial event is counted exactly once.
 */
export function getEffectiveTransactions(transactions: LedgerTransaction[]): LedgerTransaction[] {
  const reversedIds = new Set<string>();
  for (const tx of transactions) {
    if (tx.status === "POSTED" && tx.reversesTransactionId) {
      reversedIds.add(tx.reversesTransactionId);
    }
  }
  return transactions.filter(
    (tx) =>
      tx.status === "POSTED" &&
      !tx.reversesTransactionId &&
      !reversedIds.has(tx.id) &&
      !tx.duplicateOfTransactionId,
  );
}

export interface CashSummaryFromTransactions {
  incomeReceiptsPaise: MoneyPaise;
  grossExpensesPaise: MoneyPaise;
  refundsPaise: MoneyPaise;
  netExpensesPaise: MoneyPaise; // grossExpenses + billPayments - refunds (may be negative for net credits)
  billPaymentsPaise: MoneyPaise;
  savingsTransfersPaise: MoneyPaise;
  adjustmentsSignedPaise: MoneyPaise;
  netCashDeltaPaise: MoneyPaise; // excludes savings transfer? No: transfers leave available cash into goals/reserves!
}

/**
 * Computes single-counted cash movement from posted effective transactions.
 * - EXPENSE & BILL_PAYMENT reduce available cash and count in expenses.
 * - REFUND increases available cash and offsets expenses.
 * - SAVINGS_TRANSFER reduces available cash (moved to goal/reserve) and NEVER counts as an expense.
 * - INCOME_RECEIPT increases available cash.
 */
export function summarizeEffectiveTransactions(
  transactions: LedgerTransaction[],
  options?: { fromDate?: string; toDate?: string },
): CashSummaryFromTransactions {
  const effective = getEffectiveTransactions(transactions).filter((tx) => {
    if (options?.fromDate && tx.localDate < options.fromDate) return false;
    if (options?.toDate && tx.localDate > options.toDate) return false;
    return true;
  });

  let incomeReceiptsPaise = 0n;
  let grossExpensesPaise = 0n;
  let refundsPaise = 0n;
  let billPaymentsPaise = 0n;
  let savingsTransfersPaise = 0n;
  let adjustmentsSignedPaise = 0n;

  for (const tx of effective) {
    assertNonNegativePaise(tx.amountPaise, `transaction(${tx.id})`);
    switch (tx.transactionType) {
      case "INCOME_RECEIPT":
        incomeReceiptsPaise += tx.amountPaise;
        break;
      case "EXPENSE":
        grossExpensesPaise += tx.amountPaise;
        break;
      case "BILL_PAYMENT":
        billPaymentsPaise += tx.amountPaise;
        break;
      case "REFUND":
        refundsPaise += tx.amountPaise;
        break;
      case "SAVINGS_TRANSFER":
        savingsTransfersPaise += tx.amountPaise;
        break;
      case "ADJUSTMENT":
        adjustmentsSignedPaise += tx.amountPaise;
        break;
    }
  }

  const netExpensesPaise = grossExpensesPaise + billPaymentsPaise - refundsPaise;
  const netCashDeltaPaise =
    incomeReceiptsPaise +
    refundsPaise +
    adjustmentsSignedPaise -
    grossExpensesPaise -
    billPaymentsPaise -
    savingsTransfersPaise;

  return {
    incomeReceiptsPaise,
    grossExpensesPaise,
    refundsPaise,
    netExpensesPaise,
    billPaymentsPaise,
    savingsTransfersPaise,
    adjustmentsSignedPaise,
    netCashDeltaPaise,
  };
}

/**
 * Expense-only filter for anomaly detection & spending heatmap:
 * Includes EXPENSE, BILL_PAYMENT (when not disabled), and REFUND. Strictly excludes SAVINGS_TRANSFER.
 */
export function getSpendingTransactions(
  transactions: LedgerTransaction[],
  options?: {
    fromDate?: string;
    toDate?: string;
    category?: string;
    accountLabel?: string;
    includeBillPayments?: boolean;
  },
): LedgerTransaction[] {
  const includeBills = options?.includeBillPayments ?? true;
  return getEffectiveTransactions(transactions).filter((tx) => {
    if (tx.transactionType === "SAVINGS_TRANSFER" || tx.transactionType === "INCOME_RECEIPT" || tx.transactionType === "ADJUSTMENT") {
      return false;
    }
    if (tx.transactionType === "BILL_PAYMENT" && !includeBills) return false;
    if (options?.fromDate && tx.localDate < options.fromDate) return false;
    if (options?.toDate && tx.localDate > options.toDate) return false;
    if (options?.category && tx.category.toLowerCase() !== options.category.toLowerCase()) return false;
    if (options?.accountLabel && tx.accountLabel.toLowerCase() !== options.accountLabel.toLowerCase()) return false;
    return true;
  });
}

export function addIsoDays(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

export function diffIsoDays(fromIso: string, toIso: string): number {
  const fromMs = new Date(`${fromIso}T00:00:00Z`).getTime();
  const toMs = new Date(`${toIso}T00:00:00Z`).getTime();
  return Math.round((toMs - fromMs) / 86_400_000);
}

export function getIstTodayIso(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(now);
}
