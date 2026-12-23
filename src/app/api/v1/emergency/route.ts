import { NextRequest } from "next/server";
import { z } from "zod";
import crypto from "node:crypto";
import { apiError, apiSuccess, PaiseStringSchema, PositivePaiseStringSchema } from "@/contracts/api";
import { withUserContext } from "@/infrastructure/db/client";
import { handleRouteError, requireCustomer } from "@/infrastructure/http/routeHelpers";
import { computeAndSnapshotSixBalances, ensureUserLedgerBooks, postBalancedJournalInTx } from "@/infrastructure/ledger/ledgerService";
import { getCurrentEnvironmentMode, getFinancialProvider } from "@/integrations/financial-provider";
import { appendAuditLog } from "@/infrastructure/security/audit";

const EmergencyActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("CREATE_POCKET"),
    pocketName: z.string().min(2).max(100),
    targetAmountPaise: PaiseStringSchema.optional(),
    initialFundingPaise: PaiseStringSchema.optional(),
    fundReserveOnCreate: z.boolean().default(true),
    contributionFrequency: z.enum(["DAILY", "WEEKLY", "MONTHLY", "IRREGULAR"]).default("DAILY"),
    description: z.string().max(240).optional(),
  }),
  z.object({
    action: z.literal("ADD_EMERGENCY_FUNDS"),
    pocketId: z.string().uuid(),
    amountPaise: PositivePaiseStringSchema,
    note: z.string().max(240).optional(),
  }),
  z.object({
    action: z.literal("EDIT_POCKET"),
    pocketId: z.string().uuid(),
    pocketName: z.string().min(2).max(100).optional(),
    targetAmountPaise: PaiseStringSchema.nullable().optional(),
    contributionFrequency: z.enum(["DAILY", "WEEKLY", "MONTHLY", "IRREGULAR"]).optional(),
    description: z.string().max(240).nullable().optional(),
  }),
  z.object({
    action: z.literal("ARCHIVE_POCKET"),
    pocketId: z.string().uuid(),
  }),
  z.object({
    action: z.literal("WITHDRAW_EMERGENCY"),
    pocketId: z.string().uuid(),
    amountPaise: PositivePaiseStringSchema,
    reason: z.string().min(3).max(240),
  }),
]);

async function postEmergencyFundingInTx(
  tx: Parameters<Parameters<typeof withUserContext>[1]>[0],
  params: {
    userId: string;
    pocketId: string;
    pocketName: string;
    amountPaise: bigint;
    description?: string;
    idempotencyKey: string;
    isInitialFunding?: boolean;
  },
) {
  const books = await ensureUserLedgerBooks(tx, params.userId);
  const emAsset = await tx.query<{ id: string }>(
    `SELECT id FROM ledger_accounts WHERE ledger_book_id = $1 AND account_code = '1002-EMERGENCY-CUSTODY'`,
    [books.books.EMERGENCY_FUND],
  );
  // Each deposit needs a globally unique source_reference under uq_journal_source while keeping the pocketId prefix for per-pocket rollups.
  const sourceRef = params.isInitialFunding
    ? params.pocketId
    : `${params.pocketId}:${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
  const jrn = await postBalancedJournalInTx(tx, {
    ledgerBookId: books.books.EMERGENCY_FUND,
    bookType: "EMERGENCY_FUND",
    ownerUserId: params.userId,
    journalType: "EMERGENCY_RESERVE_ADD",
    sourceType: "EMERGENCY_POCKET",
    sourceReference: sourceRef,
    idempotencyKey: params.idempotencyKey,
    description: params.description || `Added emergency reserve to ${params.pocketName}`,
    initiatedBy: params.userId,
    postings: [
      {
        accountId: emAsset.rows[0].id,
        accountCode: "1002-EMERGENCY-CUSTODY",
        side: "DEBIT",
        amountPaise: params.amountPaise,
      },
      {
        accountId: books.accounts.emergencyLiabilityId,
        accountCode: "2002-EMERGENCY-RESERVE",
        side: "CREDIT",
        amountPaise: params.amountPaise,
      },
    ],
  });
  const balances = await computeAndSnapshotSixBalances(tx, params.userId, true);
  return { journalReference: jrn.journalReference, balances };
}

export async function GET() {
  const auth = await requireCustomer();
  if (!auth.ok) return auth.response;

  const data = await withUserContext(auth.customer.userId, async (tx) => {
    const pockets = await tx.query<Record<string, unknown>>(
      `SELECT ep.id, ep.pocket_name, ep.target_amount_paise::TEXT, ep.contribution_frequency::TEXT,
              ep.description, ep.created_at::TEXT,
              COALESCE((
                SELECT SUM(lp.amount_paise)
                FROM ledger_journal_entries lje
                JOIN ledger_postings lp ON lp.journal_entry_id = lje.id
                JOIN ledger_accounts la ON la.id = lp.account_id
                WHERE lje.owner_user_id = ep.user_id
                  AND lje.source_type = 'EMERGENCY_POCKET'
                  AND (lje.source_reference = ep.id::TEXT OR lje.source_reference LIKE ep.id::TEXT || ':%')
                  AND lje.status = 'POSTED'
                  AND la.account_code = '2002-EMERGENCY-RESERVE'
                  AND lp.side = 'CREDIT'
              ), 0)::TEXT AS funded_paise
       FROM emergency_pockets ep
       WHERE ep.user_id = $1 AND ep.archived_at IS NULL
       ORDER BY ep.created_at DESC`,
      [auth.customer.userId],
    );
    const balances = await computeAndSnapshotSixBalances(tx, auth.customer.userId, false);
    const history = await tx.query<Record<string, unknown>>(
      `SELECT lje.id, lje.journal_reference, lje.journal_type, lje.description, lje.transaction_at::TEXT,
              SUM(lp.amount_paise) FILTER (WHERE lp.side = 'CREDIT')::TEXT AS amount_paise
       FROM ledger_journal_entries lje
       JOIN ledger_books lb ON lb.id = lje.ledger_book_id
       JOIN ledger_postings lp ON lp.journal_entry_id = lje.id
       WHERE lje.owner_user_id = $1 AND lb.book_type = 'EMERGENCY_FUND' AND lje.status = 'POSTED'
       GROUP BY lje.id
       ORDER BY lje.transaction_at DESC`,
      [auth.customer.userId],
    );
    const withdrawals = await tx.query<Record<string, unknown>>(
      `SELECT id, request_reference, requested_amount_paise::TEXT, reason, status::TEXT,
              provider_release_reference, completed_at::TEXT, submitted_at::TEXT
       FROM withdrawal_requests
       WHERE user_id = $1 AND emergency_pocket_id IS NOT NULL
       ORDER BY submitted_at DESC`,
      [auth.customer.userId],
    );

    return {
      pockets: pockets.rows,
      availableEmergencyBalancePaise: balances.availableEmergencyBalancePaise,
      history: history.rows,
      withdrawals: withdrawals.rows,
    };
  });

  return apiSuccess(data);
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireCustomer();
    if (!auth.ok) return auth.response;
    const input = EmergencyActionSchema.parse(await req.json());

    if (input.action === "CREATE_POCKET") {
      const outcome = await withUserContext(auth.customer.userId, async (tx) => {
        const res = await tx.query<Record<string, unknown>>(
          `INSERT INTO emergency_pockets (user_id, pocket_name, target_amount_paise, contribution_frequency, description)
           VALUES ($1,$2,$3,$4,$5)
           RETURNING id, pocket_name, target_amount_paise::TEXT, contribution_frequency::TEXT, description`,
          [auth.customer.userId, input.pocketName.trim(), input.targetAmountPaise ?? null, input.contributionFrequency, input.description ?? null],
        );
        const pocket = res.rows[0];
        const rawFundPaise =
          input.initialFundingPaise ??
          (input.fundReserveOnCreate ? input.targetAmountPaise : undefined) ??
          "0";
        const fundPaise = BigInt(rawFundPaise);
        if (fundPaise > 0n) {
          const funded = await postEmergencyFundingInTx(tx, {
            userId: auth.customer.userId,
            pocketId: String(pocket.id),
            pocketName: String(pocket.pocket_name),
            amountPaise: fundPaise,
            description: `Initial emergency reserve allocated for ${pocket.pocket_name}`,
            idempotencyKey: `EMG-CREATE-${String(pocket.id)}`,
            isInitialFunding: true,
          });
          return {
            ...pocket,
            fundedAmountPaise: fundPaise.toString(),
            journalReference: funded.journalReference,
            availableEmergencyBalancePaise: funded.balances.availableEmergencyBalancePaise,
          };
        }
        return pocket;
      });
      return apiSuccess(outcome, 201);
    }

    if (input.action === "ADD_EMERGENCY_FUNDS") {
      const amount = BigInt(input.amountPaise);
      const outcome = await withUserContext(auth.customer.userId, async (tx) => {
        const pRes = await tx.query<{ id: string; pocket_name: string }>(
          `SELECT id, pocket_name FROM emergency_pockets WHERE id = $1 AND user_id = $2 AND archived_at IS NULL`,
          [input.pocketId, auth.customer.userId],
        );
        if (pRes.rows.length === 0) return null;
        const p = pRes.rows[0];
        const funded = await postEmergencyFundingInTx(tx, {
          userId: auth.customer.userId,
          pocketId: p.id,
          pocketName: p.pocket_name,
          amountPaise: amount,
          description: input.note?.trim() || `Emergency reserve deposit to ${p.pocket_name}`,
          idempotencyKey: `EMG-ADD-${crypto.randomUUID()}`,
        });
        await appendAuditLog(tx, {
          actorType: "CUSTOMER",
          actorId: auth.customer.userId,
          action: "EMERGENCY_FUNDS_ADDED",
          resourceType: "EMERGENCY_POCKET",
          resourceId: p.id,
          customerId: auth.customer.userId,
          newState: {
            pocketName: p.pocket_name,
            amountPaise: amount.toString(),
            journalReference: funded.journalReference,
          },
        });
        return {
          pocketId: p.id,
          pocketName: p.pocket_name,
          addedAmountPaise: amount.toString(),
          journalReference: funded.journalReference,
          availableEmergencyBalancePaise: funded.balances.availableEmergencyBalancePaise,
        };
      });
      if (!outcome) return apiError("RESOURCE_NOT_FOUND", "Emergency pocket not found.");
      return apiSuccess(outcome, 201);
    }

    if (input.action === "EDIT_POCKET") {
      const updated = await withUserContext(auth.customer.userId, async (tx) => {
        const res = await tx.query<Record<string, unknown>>(
          `UPDATE emergency_pockets
           SET pocket_name = COALESCE($3, pocket_name),
               target_amount_paise = CASE WHEN $4::text IS NULL THEN target_amount_paise ELSE $4::bigint END,
               contribution_frequency = COALESCE($5, contribution_frequency),
               description = COALESCE($6, description),
               updated_at = now()
           WHERE id = $1 AND user_id = $2 AND archived_at IS NULL
           RETURNING id, pocket_name, target_amount_paise::TEXT, contribution_frequency::TEXT, description`,
          [
            input.pocketId,
            auth.customer.userId,
            input.pocketName?.trim() ?? null,
            input.targetAmountPaise ?? null,
            input.contributionFrequency ?? null,
            input.description ?? null,
          ],
        );
        return res.rows[0] ?? null;
      });
      if (!updated) return apiError("RESOURCE_NOT_FOUND", "Emergency pocket not found.");
      return apiSuccess(updated);
    }

    if (input.action === "ARCHIVE_POCKET") {
      await withUserContext(auth.customer.userId, (tx) =>
        tx.query(`UPDATE emergency_pockets SET archived_at = now(), updated_at = now() WHERE id = $1 AND user_id = $2`, [
          input.pocketId,
          auth.customer.userId,
        ]),
      );
      return apiSuccess({ archived: input.pocketId });
    }

    // Immediate emergency withdrawal within available verified reserve
    const provider = getFinancialProvider();
    if (!provider.capabilities.canInitiateWithdrawal) {
      return apiError(
        "PROVIDER_UNAVAILABLE",
        "In Model A tracking mode, emergency funds remain in your own bank account—no internal payout required.",
      );
    }

    const reqRef = `EMG-WDR-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    const amount = BigInt(input.amountPaise);

    const result = await withUserContext(auth.customer.userId, async (tx) => {
      const pocket = await tx.query(`SELECT id FROM emergency_pockets WHERE id = $1 AND user_id = $2`, [
        input.pocketId,
        auth.customer.userId,
      ]);
      if (pocket.rows.length === 0) return { notFound: true as const };

      const balances = await computeAndSnapshotSixBalances(tx, auth.customer.userId, false);
      const available = BigInt(balances.availableEmergencyBalancePaise);
      if (amount > available) {
        return { insufficient: true as const, available: available.toString() };
      }

      const pTx = await provider.requestWithdrawal({
        instructionId: reqRef,
        customerReference: auth.customer.customerCode,
        amountPaise: amount,
        currency: "INR",
        purpose: "WITHDRAWAL",
        idempotencyKey: reqRef,
      });

      const books = await ensureUserLedgerBooks(tx, auth.customer.userId);
      const emAsset = await tx.query<{ id: string }>(
        `SELECT id FROM ledger_accounts WHERE ledger_book_id = $1 AND account_code = '1002-EMERGENCY-CUSTODY'`,
        [books.books.EMERGENCY_FUND],
      );

      const jrn = await postBalancedJournalInTx(tx, {
        ledgerBookId: books.books.EMERGENCY_FUND,
        bookType: "EMERGENCY_FUND",
        ownerUserId: auth.customer.userId,
        journalType: "EMERGENCY_WITHDRAWAL",
        sourceType: "EMERGENCY_WITHDRAWAL",
        sourceReference: reqRef,
        idempotencyKey: reqRef,
        description: `Instant Emergency Reserve Release (${getCurrentEnvironmentMode()}) — ${input.reason}`,
        initiatedBy: auth.customer.userId,
        postings: [
          { accountId: books.accounts.emergencyLiabilityId, accountCode: "2002-EMERGENCY-RESERVE", side: "DEBIT", amountPaise: amount },
          { accountId: emAsset.rows[0].id, accountCode: "1002-EMERGENCY-CUSTODY", side: "CREDIT", amountPaise: amount },
        ],
      });

      const wRes = await tx.query<Record<string, unknown>>(
        `INSERT INTO withdrawal_requests (
           user_id, emergency_pocket_id, request_reference, requested_amount_paise,
           reason, is_medical_emergency, status, review_deadline_at, sla_deadline_at,
           provider_release_reference, completed_at
         ) VALUES ($1,$2,$3,$4,$5,FALSE,'COMPLETED',now(),now(),$6,now())
         RETURNING id, request_reference, requested_amount_paise::TEXT, status::TEXT, provider_release_reference`,
        [auth.customer.userId, input.pocketId, reqRef, input.amountPaise, input.reason, pTx.providerReference],
      );

      const updatedBal = await computeAndSnapshotSixBalances(tx, auth.customer.userId, true);
      await appendAuditLog(tx, {
        actorType: "CUSTOMER",
        actorId: auth.customer.userId,
        action: "EMERGENCY_WITHDRAWAL_COMPLETED",
        resourceType: "WITHDRAWAL_REQUEST",
        resourceId: String(wRes.rows[0].id),
        customerId: auth.customer.userId,
        newState: {
          amountPaise: input.amountPaise,
          journalReference: jrn.journalReference,
          isSimulated: pTx.isSimulated,
        },
      });

      return { data: { withdrawal: wRes.rows[0], journalReference: jrn.journalReference, balances: updatedBal } };
    });

    if ("notFound" in result) return apiError("RESOURCE_NOT_FOUND", "Emergency pocket not found.");
    if ("insufficient" in result) {
      return apiError(
        "INSUFFICIENT_VERIFIED_FUNDS",
        `Available emergency reserve (₹${Number(result.available) / 100}) is below requested amount.`,
      );
    }
    return apiSuccess(result.data, 201);
  } catch (err) {
    return handleRouteError(err);
  }
}
