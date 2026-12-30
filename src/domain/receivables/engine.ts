import { assertNonNegativePaise, MoneyPaise } from "../money/money";

export type ReceivableStatus =
  | "SCHEDULED"
  | "DUE"
  | "PARTIALLY_PAID"
  | "PAID"
  | "OVERDUE"
  | "ARCHIVED";

export type ReceivableFrequency =
  | "ONE_TIME"
  | "DAILY"
  | "WEEKLY"
  | "MONTHLY"
  | "QUARTERLY"
  | "YEARLY"
  | "CUSTOM";

export interface ReceivableBalanceInput {
  openingOutstandingPaise: MoneyPaise;
  newlyDuePaise: MoneyPaise;
  paymentReceivedPaise: MoneyPaise;
  approvedAdjustmentPaise: MoneyPaise;
}

export interface ReceivableBalanceResult {
  totalDuePaise: MoneyPaise;
  outstandingPaise: MoneyPaise;
  paidPaise: MoneyPaise;
  status: ReceivableStatus;
  isOverdue: boolean;
  isPartiallyPaid: boolean;
}

/**
 * Section 4.4 / Engine 3:
 * Outstanding = O + D - P - A.
 * Also returns simultaneous `isOverdue` and `isPartiallyPaid` flags (#16) so
 * past-due part-paid invoices display both indicators without hiding either.
 */
export function calculateOutstanding(
  input: ReceivableBalanceInput,
  options?: { isPastDueDate?: boolean },
): ReceivableBalanceResult {
  assertNonNegativePaise(input.openingOutstandingPaise, "openingOutstandingPaise");
  assertNonNegativePaise(input.newlyDuePaise, "newlyDuePaise");
  assertNonNegativePaise(input.paymentReceivedPaise, "paymentReceivedPaise");
  assertNonNegativePaise(input.approvedAdjustmentPaise, "approvedAdjustmentPaise");

  const totalDuePaise = input.openingOutstandingPaise + input.newlyDuePaise;
  if (input.paymentReceivedPaise + input.approvedAdjustmentPaise > totalDuePaise) {
    throw new Error("OVERPAYMENT: Payment and adjustment exceed amount due");
  }

  const outstandingPaise =
    totalDuePaise - input.paymentReceivedPaise - input.approvedAdjustmentPaise;

  const isOverdue = outstandingPaise > 0n && Boolean(options?.isPastDueDate);
  const isPartiallyPaid = outstandingPaise > 0n && input.paymentReceivedPaise > 0n;

  let status: ReceivableStatus;
  if (outstandingPaise === 0n) {
    status = "PAID";
  } else if (input.paymentReceivedPaise > 0n) {
    status = "PARTIALLY_PAID";
  } else if (options?.isPastDueDate) {
    status = "OVERDUE";
  } else {
    status = "DUE";
  }

  return {
    totalDuePaise,
    outstandingPaise,
    paidPaise: input.paymentReceivedPaise,
    status,
    isOverdue,
    isPartiallyPaid,
  };
}

export type ReminderRecipientType =
  | "ADULT_PAYER"
  | "PARENT_OR_GUARDIAN"
  | "AUTHORIZED_CONTACT";

/**
 * ADV-12 / Section 9.7.9: Enforce child-data protection in domain/API layer.
 */
export function assertSafeReminderRecipient(params: {
  isMinorOrStudentRecord: boolean;
  recipientType: ReminderRecipientType;
  consentGranted: boolean;
  previewApproved: boolean;
}): void {
  if (!params.consentGranted) {
    throw new Error("NO_CONSENT: Reminder consent is required before sending");
  }
  if (!params.previewApproved) {
    throw new Error("PREVIEW_NOT_APPROVED: Customer must preview and approve the exact reminder message");
  }
  if (params.isMinorOrStudentRecord && params.recipientType !== "PARENT_OR_GUARDIAN") {
    throw new Error(
      "CHILD_PROTECTION_VIOLATION: Reminders for child/student records must route only to PARENT_OR_GUARDIAN",
    );
  }
}

/**
 * Advance a PlainDate string (YYYY-MM-DD) by one schedule period without timezone drift.
 */
export function advanceScheduleDateIso(
  isoDate: string,
  frequency: ReceivableFrequency,
  customDays = 30,
): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  if (!y || !m || !d) throw new Error(`Invalid ISO date: ${isoDate}`);

  const date = new Date(Date.UTC(y, m - 1, d));
  switch (frequency) {
    case "ONE_TIME":
      return isoDate;
    case "DAILY":
      date.setUTCDate(date.getUTCDate() + 1);
      break;
    case "WEEKLY":
      date.setUTCDate(date.getUTCDate() + 7);
      break;
    case "MONTHLY": {
      const targetMonth = date.getUTCMonth() + 1;
      const targetYear = date.getUTCFullYear() + Math.floor(targetMonth / 12);
      const normMonth = targetMonth % 12;
      const lastDay = new Date(Date.UTC(targetYear, normMonth + 1, 0)).getUTCDate();
      date.setUTCFullYear(targetYear, normMonth, Math.min(d, lastDay));
      break;
    }
    case "QUARTERLY": {
      const targetMonth = date.getUTCMonth() + 3;
      const targetYear = date.getUTCFullYear() + Math.floor(targetMonth / 12);
      const normMonth = targetMonth % 12;
      const lastDay = new Date(Date.UTC(targetYear, normMonth + 1, 0)).getUTCDate();
      date.setUTCFullYear(targetYear, normMonth, Math.min(d, lastDay));
      break;
    }
    case "YEARLY": {
      const targetYear = date.getUTCFullYear() + 1;
      const lastDay = new Date(Date.UTC(targetYear, m, 0)).getUTCDate();
      date.setUTCFullYear(targetYear, m - 1, Math.min(d, lastDay));
      break;
    }
    case "CUSTOM":
      date.setUTCDate(date.getUTCDate() + Math.max(1, customDays));
      break;
  }
  return date.toISOString().slice(0, 10);
}
