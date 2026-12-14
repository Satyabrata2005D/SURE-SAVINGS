import { NextRequest } from "next/server";
import { z } from "zod";
import { apiError, apiSuccess, PaiseStringSchema } from "@/contracts/api";
import { withUserContext } from "@/infrastructure/db/client";
import { handleRouteError, requireCustomer } from "@/infrastructure/http/routeHelpers";
import { buildAllocationTree, validateGoalAllocation } from "@/domain/allocations/validator";
import { computeAndSnapshotSixBalances } from "@/infrastructure/ledger/ledgerService";

const SaveAllocationsSchema = z.object({
  allocations: z.array(
    z.object({
      categoryId: z.string().uuid(),
      amountPaise: PaiseStringSchema,
      participantId: z.string().uuid().nullable().optional(),
    }),
  ),
});

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireCustomer();
    if (!auth.ok) return auth.response;
    const { id } = await params;
    const input = SaveAllocationsSchema.parse(await req.json());

    const outcome = await withUserContext(auth.customer.userId, async (tx) => {
      const gRes = await tx.query<{
        id: string;
        target_amount_paise: string;
        allow_unallocated_activation: boolean;
      }>(
        `SELECT id, target_amount_paise::TEXT, allow_unallocated_activation
         FROM savings_goals WHERE id = $1 AND user_id = $2 AND archived_at IS NULL FOR UPDATE`,
        [id, auth.customer.userId],
      );
      if (gRes.rows.length === 0) return { notFound: true as const };

      const cats = await tx.query<{
        id: string;
        goal_id: string;
        parent_category_id: string | null;
        category_name: string;
        archived_at: string | null;
      }>(
        `SELECT id, goal_id, parent_category_id, category_name, archived_at::TEXT
         FROM goal_categories WHERE goal_id = $1 AND archived_at IS NULL`,
        [id],
      );

      const allocMap = new Map<string, bigint>();
      for (const item of input.allocations) {
        allocMap.set(item.categoryId, BigInt(item.amountPaise));
      }

      const tree = buildAllocationTree(
        id,
        cats.rows.map((c) => ({
          id: c.id,
          goalId: c.goal_id,
          parentCategoryId: c.parent_category_id,
          categoryName: c.category_name,
          archivedAt: c.archived_at,
        })),
        allocMap,
      );
      if (!tree.ok) {
        return { errorCode: "HIERARCHY_CYCLE" as const, message: tree.message };
      }

      const targetPaise = BigInt(gRes.rows[0].target_amount_paise);
      const val = validateGoalAllocation(targetPaise, tree.roots, gRes.rows[0].allow_unallocated_activation);
      if (val.status === "OVER_ALLOCATED" || val.status === "HIERARCHY_MISMATCH") {
        return {
          errorCode: "OVER_ALLOCATED" as const,
          message: val.message,
          details: {
            targetPaise: val.targetPaise.toString(),
            allocatedPaise: val.allocatedPaise.toString(),
            remainingPaise: val.remainingPaise.toString(),
          },
        };
      }

      // Close previous effective allocations and write new version cleanly
      await tx.query(
        `UPDATE goal_category_allocations
         SET effective_to = CURRENT_DATE
         WHERE goal_id = $1 AND archived_at IS NULL AND effective_to IS NULL`,
        [id],
      );

      const maxV = await tx.query<{ mv: number }>(
        `SELECT COALESCE(MAX(version), 0) AS mv FROM goal_category_allocations WHERE goal_id = $1`,
        [id],
      );
      const nextVersion = (maxV.rows[0]?.mv ?? 0) + 1;

      for (const item of input.allocations) {
        if (BigInt(item.amountPaise) >= 0n) {
          await tx.query(
            `INSERT INTO goal_category_allocations (goal_id, category_id, participant_id, allocated_amount_paise, version)
             VALUES ($1,$2,$3,$4,$5)`,
            [id, item.categoryId, item.participantId ?? null, item.amountPaise, nextVersion],
          );
        }
      }

      await computeAndSnapshotSixBalances(tx, auth.customer.userId, true);

      return {
        data: {
          allocationVersion: nextVersion,
          validation: {
            status: val.status,
            targetPaise: val.targetPaise.toString(),
            allocatedPaise: val.allocatedPaise.toString(),
            remainingPaise: val.remainingPaise.toString(),
            canActivate: val.canActivate,
            message: val.message,
          },
        },
      };
    });

    if ("notFound" in outcome) return apiError("GOAL_NOT_FOUND", "Goal not found.");
    if ("errorCode" in outcome && outcome.errorCode) {
      return apiError(outcome.errorCode, outcome.message, outcome.details);
    }
    return apiSuccess(outcome.data);
  } catch (err) {
    return handleRouteError(err);
  }
}
