import { NextRequest } from "next/server";
import { z } from "zod";
import { apiError, apiSuccess, IsoDateSchema, PaiseStringSchema } from "@/contracts/api";
import { withSystemContext } from "@/infrastructure/db/client";
import { ensureDemoSeeded } from "@/infrastructure/db/seed";
import { hashPassword } from "@/infrastructure/security/crypto";
import { createCustomerSession } from "@/infrastructure/security/session";
import { ensureUserLedgerBooks } from "@/infrastructure/ledger/ledgerService";
import { appendAuditLog } from "@/infrastructure/security/audit";
import { getIdempotencyKey, handleRouteError } from "@/infrastructure/http/routeHelpers";
import { beginIdempotentOperation, completeIdempotentOperation } from "@/infrastructure/security/idempotency";
import { initiateTokenizedKycSession } from "@/integrations/kyc";
import { normalizeEmailAddress, normalizeIndianPhoneE164 } from "@/infrastructure/auth/phone";
import {
  clearRegistrationProofCookies,
  consumeEmailRegistrationProofInTx,
  REG_EMAIL_PROOF_COOKIE,
} from "@/infrastructure/auth/verificationProofs";

const RegisterSchema = z.object({
  fullLegalName: z.string().min(2).max(120),
  phone: z.string().max(18).optional().or(z.literal("")),
  email: z.string().email("Valid email address is required"),
  password: z.string().min(8).max(128),
  professionGroup: z.string().max(100).optional(),
  occupation: z.string().max(100).optional(),
  incomeRange: z.string().max(100).optional(),
  preferredLanguage: z.enum(["en", "bn", "hi"]).default("en"),
  addressLine1: z.string().max(160).optional(),
  city: z.string().max(80).optional(),
  district: z.string().max(80).optional(),
  state: z.string().max(80).optional(),
  pinCode: z.string().regex(/^[0-9]{6}$/).optional(),
  profilePhotoDataUrl: z
    .string()
    .max(450000)
    .refine(
      (v) => v.startsWith("data:image/png;base64,") || v.startsWith("data:image/jpeg;base64,") || v.startsWith("data:image/webp;base64,"),
      "Profile photo must be PNG, JPEG, or WEBP under 320 KB.",
    )
    .optional(),
  verifiedEmailProof: z.string().optional(),
  kycSubmission: z
    .object({
      documentType: z.enum([
        "VOTER_ID",
        "PAN",
        "DRIVING_LICENCE",
        "PASSPORT",
        "DIGILOCKER_TOKEN",
        "AADHAAR_OFFLINE_TOKEN",
      ]),
      verificationMethod: z.enum(["DOCUMENT_TOKEN", "DIGILOCKER", "OFFLINE_XML_TOKEN"]).default("DOCUMENT_TOKEN"),
      referenceHint: z.string().min(4).max(60),
    })
    .optional(),
  initialPlan: z
    .object({
      goalName: z.string().min(2).max(120),
      targetAmountPaise: PaiseStringSchema,
      days: z.number().int().min(1).max(3650).default(30),
      startDate: IsoDateSchema,
      endDate: IsoDateSchema,
      incomeFrequency: z.enum(["DAILY", "WEEKLY", "MONTHLY", "QUARTERLY", "YEARLY", "IRREGULAR", "CUSTOM"]).default("DAILY"),
      averagePeriodIncomePaise: PaiseStringSchema.optional(),
      essentialExpensesPaise: PaiseStringSchema.optional(),
      protectedCashFloorPaise: PaiseStringSchema.optional(),
      categories: z
        .array(
          z.object({
            categoryName: z.string().min(1).max(80),
            allocatedAmountPaise: PaiseStringSchema.default("0"),
          }),
        )
        .optional(),
    })
    .optional(),
  consents: z.object({
    accountProcessing: z.literal(true),
    notifications: z.boolean().default(true),
  }),
});

export async function POST(req: NextRequest) {
  try {
    await ensureDemoSeeded();
    const body = await req.json();
    const input = RegisterSchema.parse(body);
    const idempotencyKey = getIdempotencyKey(req);

    let normalizedPhone: string | null = null;
    let normalizedEmail: string;
    try {
      if (input.phone && input.phone.trim().length > 0) {
        normalizedPhone = normalizeIndianPhoneE164(input.phone);
      }
      normalizedEmail = normalizeEmailAddress(input.email);
    } catch (err) {
      return apiError(
        "INVALID_REQUEST",
        err instanceof Error ? err.message : "Valid email address and optional Indian (+91) mobile number are required.",
      );
    }

    const emailProofToken =
      input.verifiedEmailProof?.trim() || req.cookies.get(REG_EMAIL_PROOF_COOKIE)?.value || "";

    if (!emailProofToken) {
      return apiError(
        "VERIFICATION_INCOMPLETE",
        "Verify your email address with the 6-digit Email OTP before creating your account.",
      );
    }

    // Pre-validate tokenized KYC input before inserting anything (UIDAI Q-06 guard)
    const kycSession = input.kycSubmission
      ? initiateTokenizedKycSession({
          documentType: input.kycSubmission.documentType,
          verificationMethod: input.kycSubmission.verificationMethod,
          referenceHint: input.kycSubmission.referenceHint,
        })
      : null;

    const passwordHash = await hashPassword(input.password);

    const actorRef = normalizedPhone ?? normalizedEmail;

    const outcome = await withSystemContext(async (tx) => {
      const idem = await beginIdempotentOperation(tx, {
        actorReference: actorRef,
        operationName: "AUTH_REGISTER",
        idempotencyKey,
        requestBody: body,
      });
      if (idem.conflict) return { conflict: true as const };
      if (idem.hit) return { cached: idem.responseBody };

      if (normalizedPhone) {
        const dupPhone = await tx.query(`SELECT id FROM users WHERE phone_e164 = $1 AND archived_at IS NULL`, [
          normalizedPhone,
        ]);
        if (dupPhone.rows.length > 0) return { errorCode: "PHONE_EXISTS" as const };
      }

      const dupEmail = await tx.query(`SELECT id FROM users WHERE email = $1 AND archived_at IS NULL`, [
        normalizedEmail,
      ]);
      if (dupEmail.rows.length > 0) return { errorCode: "EMAIL_EXISTS" as const };

      const proofs = await consumeEmailRegistrationProofInTx(tx, {
        normalizedEmail,
        emailProofToken,
      });
      if (!proofs.ok) {
        return { proofError: proofs };
      }

      const uRes = await tx.query<{ id: string; customer_code: string }>(
        `INSERT INTO users (
           phone_e164, email, password_hash, status,
           phone_verified_at, email_verified_at,
           phone_verification_status, email_verification_provider
         ) VALUES ($1, $2, $3, 'ACTIVE', NULL, $4, 'UNVERIFIED', 'BACKEND_EMAIL_OTP')
         RETURNING id, customer_code`,
        [
          normalizedPhone,
          normalizedEmail,
          passwordHash,
          proofs.emailVerifiedAt,
        ],
      );
      const user = uRes.rows[0];

      await tx.query(
        `UPDATE verification_proofs SET user_id = $1 WHERE id = $2`,
        [user.id, proofs.consumedProofId],
      );

      await tx.query(
        `INSERT INTO user_profiles (
           user_id, full_legal_name, profile_photo_object_key, address_line_1,
           city, district, state, pin_code,
           profession_group_label, occupation_label, income_range_label, preferred_language, timezone_name,
           onboarding_step, onboarding_completed_at
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'Asia/Kolkata',$13,$14)`,
        [
          user.id,
          input.fullLegalName.trim(),
          input.profilePhotoDataUrl ?? null,
          input.addressLine1 ?? null,
          input.city ?? null,
          input.district ?? null,
          input.state ?? null,
          input.pinCode ?? null,
          input.professionGroup ?? null,
          input.occupation ?? null,
          input.incomeRange ?? "₹0 (No current income)",
          input.preferredLanguage,
          input.initialPlan ? 11 : kycSession ? 3 : 2,
          input.initialPlan ? new Date().toISOString() : null,
        ],
      );

      if (kycSession && input.kycSubmission) {
        await tx.query(
          `INSERT INTO identity_verifications (
             user_id, provider_name, provider_case_reference, document_type, status,
             provider_token_reference, masked_identifier, verification_method, submitted_at
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,now())`,
          [
            user.id,
            kycSession.providerName,
            kycSession.providerCaseReference,
            input.kycSubmission.documentType,
            kycSession.status,
            kycSession.providerTokenReference,
            kycSession.maskedIdentifier,
            input.kycSubmission.verificationMethod,
          ],
        );
      }

      const cashFloor = input.initialPlan?.protectedCashFloorPaise ?? "0";
      const periodDays = input.initialPlan?.days ?? 30;
      await tx.query(
        `INSERT INTO affordability_profiles (user_id, committed_obligations_paise, protected_cash_floor_paise, saving_rate_bps, period_days)
         VALUES ($1, 0, $2, 7000, $3)`,
        [user.id, cashFloor, periodDays],
      );

      if (input.initialPlan) {
        const src = await tx.query<{ id: string }>(
          `INSERT INTO income_sources (user_id, source_name, income_frequency, expected_amount_paise, is_variable, started_on)
           VALUES ($1, $2, $3, $4, TRUE, $5) RETURNING id`,
          [
            user.id,
            input.occupation || input.professionGroup || "Primary Earning Stream",
            input.initialPlan.incomeFrequency,
            input.initialPlan.averagePeriodIncomePaise ?? "0",
            input.initialPlan.startDate,
          ],
        );
        if (input.initialPlan.averagePeriodIncomePaise && BigInt(input.initialPlan.averagePeriodIncomePaise) > 0n) {
          await tx.query(
            `INSERT INTO income_entries (user_id, income_source_id, amount_paise, earning_date, provenance, notes)
             VALUES ($1, $2, $3, $4, 'USER_ENTERED', 'Initial estimated period income during registration')`,
            [user.id, src.rows[0].id, input.initialPlan.averagePeriodIncomePaise, input.initialPlan.startDate],
          );
        }
        if (input.initialPlan.essentialExpensesPaise && BigInt(input.initialPlan.essentialExpensesPaise) > 0n) {
          await tx.query(
            `INSERT INTO essential_expense_profiles (user_id, expense_label, amount_paise, period_start, period_end, recurring)
             VALUES ($1, 'Essential Living & Bills', $2, $3, $4, TRUE)`,
            [user.id, input.initialPlan.essentialExpensesPaise, input.initialPlan.startDate, input.initialPlan.endDate],
          );
        }
        const gRes = await tx.query<{ id: string }>(
          `INSERT INTO savings_goals (user_id, goal_name, target_amount_paise, start_date, end_date, status, allow_unallocated_activation, priority_rank)
           VALUES ($1, $2, $3, $4, $5, 'ACTIVE', TRUE, 1) RETURNING id`,
          [user.id, input.initialPlan.goalName, input.initialPlan.targetAmountPaise, input.initialPlan.startDate, input.initialPlan.endDate],
        );
        const goalId = gRes.rows[0].id;
        for (let i = 0; i < (input.initialPlan.categories?.length ?? 0); i++) {
          const cat = input.initialPlan.categories![i];
          const cRes = await tx.query<{ id: string }>(
            `INSERT INTO goal_categories (goal_id, category_name, priority_rank, priority_tier)
             VALUES ($1, $2, $3, 'ESSENTIAL') RETURNING id`,
            [goalId, cat.categoryName, i + 1],
          );
          if (BigInt(cat.allocatedAmountPaise) > 0n) {
            await tx.query(
              `INSERT INTO goal_category_allocations (goal_id, category_id, allocated_amount_paise)
               VALUES ($1, $2, $3)`,
              [goalId, cRes.rows[0].id, cat.allocatedAmountPaise],
            );
          }
        }
      }

      await tx.query(
        `INSERT INTO consent_records (user_id, consent_purpose, notice_version, purpose_description, status, granted_at, capture_method)
         VALUES ($1, 'ACCOUNT_PROCESSING', 'DPDP-v1.0', 'Goal planning, calculations & financial ledger processing', 'GRANTED', now(), 'REGISTRATION_EXPLICIT')`,
        [user.id],
      );

      if (input.consents.notifications) {
        await tx.query(
          `INSERT INTO consent_records (user_id, consent_purpose, notice_version, purpose_description, status, granted_at, capture_method)
           VALUES ($1, 'NOTIFICATIONS', 'DPDP-v1.0', 'Savings reminders & receivable notifications', 'GRANTED', now(), 'REGISTRATION_EXPLICIT')`,
          [user.id],
        );
      }

      await ensureUserLedgerBooks(tx, user.id);
      await appendAuditLog(tx, {
        actorType: "CUSTOMER",
        actorId: user.id,
        action: "CUSTOMER_REGISTERED",
        resourceType: "USER",
        resourceId: user.id,
        customerId: user.id,
        newState: {
          customerCode: user.customer_code,
          preferredLanguage: input.preferredLanguage,
          emailVerificationProvider: "BACKEND_EMAIL_OTP",
        },
      });

      const payload = {
        userId: user.id,
        customerCode: user.customer_code,
        emailVerified: true,
        nextStep: input.initialPlan ? "DASHBOARD" : "ONBOARDING",
        onboardingStep: input.initialPlan ? 11 : kycSession ? 3 : 2,
        onboardingCompleted: Boolean(input.initialPlan),
      };
      await completeIdempotentOperation(tx, {
        actorReference: actorRef,
        operationName: "AUTH_REGISTER",
        idempotencyKey,
        responseStatus: 201,
        responseBody: payload,
      });

      return { payload };
    });

    if ("conflict" in outcome) {
      return apiError("IDEMPOTENCY_CONFLICT", "Idempotency key reused with different payload.");
    }
    if ("proofError" in outcome && outcome.proofError) {
      return apiError(outcome.proofError.code, outcome.proofError.message);
    }
    if ("errorCode" in outcome && outcome.errorCode) {
      const conflictMsg =
        outcome.errorCode === "PHONE_EXISTS"
          ? "This mobile number is already linked to another SURE SAVINGS account."
          : "This email ID is already taken. You need to sign in — you do not need to sign up.";
      return apiError(outcome.errorCode, conflictMsg);
    }
    if ("cached" in outcome) {
      return apiSuccess(outcome.cached, 200);
    }

    await createCustomerSession({
      userId: outcome.payload.userId,
      userAgent: req.headers.get("user-agent") ?? undefined,
    });
    await clearRegistrationProofCookies();

    return apiSuccess(outcome.payload, 201);
  } catch (err) {
    return handleRouteError(err);
  }
}
