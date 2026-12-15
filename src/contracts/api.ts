import { NextResponse } from "next/server";
import { z } from "zod";
import crypto from "node:crypto";

export const PaiseStringSchema = z
  .string()
  .regex(/^\d+$/, "Amount must be a non-negative integer paise string");

export const PositivePaiseStringSchema = z
  .string()
  .regex(/^[1-9]\d*$/, "Amount must be a positive integer paise string");

export const IsoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD");

export const LanguageCodeSchema = z.enum(["en", "bn", "hi"]);

export const ErrorStatusMap = {
  INVALID_REQUEST: 400,
  UNAUTHENTICATED: 401,
  UNAUTHORIZED: 401,
  INVALID_CREDENTIALS: 401,
  OTP_INVALID: 400,
  OTP_EXPIRED: 400,
  OTP_REPLAYED: 409,
  OTP_ATTEMPTS_EXCEEDED: 429,
  VERIFICATION_INCOMPLETE: 422,
  FIREBASE_UID_CONFLICT: 409,
  FORBIDDEN: 403,
  NOT_OWNER: 404,
  RESOURCE_NOT_FOUND: 404,
  CUSTOMER_NOT_FOUND: 404,
  GOAL_NOT_FOUND: 404,
  IDEMPOTENCY_CONFLICT: 409,
  VERSION_CONFLICT: 409,
  INVALID_STATE_TRANSITION: 409,
  LEDGER_IMBALANCE: 409,
  DUPLICATE_PROVIDER_EVENT: 409,
  SEVEN_SEATS_FULL: 409,
  SAME_APPROVER: 409,
  PHONE_EXISTS: 409,
  EMAIL_EXISTS: 409,
  HIERARCHY_CYCLE: 422,
  ALLOCATION_MISMATCH: 422,
  GOAL_ALLOCATION_MISMATCH: 422,
  OVER_ALLOCATED: 422,
  ALLOCATION_INCOMPLETE: 422,
  INSUFFICIENT_VERIFIED_FUNDS: 422,
  CONSENT_REQUIRED: 422,
  NO_CONSENT: 422,
  PREVIEW_NOT_APPROVED: 422,
  CHILD_PROTECTION_VIOLATION: 422,
  OVERPAYMENT: 422,
  INVALID_AMOUNT: 422,
  ACCOUNT_LOCKED: 423,
  ACCOUNT_SUSPENDED: 423,
  COOLING_OFF_REQUIRED: 425,
  RATE_LIMITED: 429,
  INTERNAL_ERROR: 500,
  PROVIDER_RESPONSE_INVALID: 502,
  PROVIDER_UNAVAILABLE: 503,
  AI_UNAVAILABLE: 503,
  AA_UNAVAILABLE: 503,
  PROVIDER_TIMEOUT: 504,
} as const;

export type ApiErrorCode = keyof typeof ErrorStatusMap;

export function apiSuccess<T>(data: T, status = 200, requestId = crypto.randomUUID(), headers?: HeadersInit) {
  return NextResponse.json(
    {
      success: true,
      data,
      meta: {
        requestId,
        version: "v1",
      },
    },
    { status, headers },
  );
}

export function apiError(
  code: ApiErrorCode,
  message: string,
  details?: Record<string, unknown>,
  requestId = crypto.randomUUID(),
) {
  const status = ErrorStatusMap[code] ?? 400;
  return NextResponse.json(
    {
      success: false,
      error: {
        code,
        message,
        ...(details ? { details } : {}),
      },
      meta: { requestId, version: "v1" },
    },
    { status },
  );
}
