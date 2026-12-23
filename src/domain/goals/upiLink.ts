import { assertPositivePaise, paiseToDecimalString, type MoneyPaise } from "../money/money";

export interface UpiLinkInput {
  payeeVpa: string;
  payeeName: string;
  amountPaise: MoneyPaise;
  transactionNote: string;
  referenceId?: string;
}

/**
 * Builds a standards-compliant UPI deep link (`upi://pay?...`) for Model A self-transfer nudges.
 * IMPORTANT: Customer initiates transfer directly from their own UPI app; SURE SAVINGS does NOT take custody.
 */
export function buildUpiPaymentDeepLink(input: UpiLinkInput): string {
  const vpa = input.payeeVpa.trim();
  if (!/^[a-zA-Z0-9._-]{2,256}@[a-zA-Z]{2,64}$/.test(vpa)) {
    throw new Error("INVALID_UPI_ID: Enter a valid UPI ID (e.g., name@okaxis).");
  }
  assertPositivePaise(input.amountPaise, "amountPaise");

  const params = new URLSearchParams({
    pa: vpa,
    pn: input.payeeName.trim().slice(0, 60) || "Self Savings Account",
    am: paiseToDecimalString(input.amountPaise),
    cu: "INR",
    tn: input.transactionNote.trim().slice(0, 80) || "SURE SAVINGS Goal Transfer",
  });
  if (input.referenceId?.trim()) {
    params.set("tr", input.referenceId.trim().slice(0, 35));
  }
  return `upi://pay?${params.toString()}`;
}
