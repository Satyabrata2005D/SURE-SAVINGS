import { NextRequest } from "next/server";
import { z } from "zod";
import { apiError, apiSuccess, IsoDateSchema } from "@/contracts/api";
import { withUserContext } from "@/infrastructure/db/client";
import { handleRouteError, requireCustomer } from "@/infrastructure/http/routeHelpers";
import { validateCategoryHierarchyMutation } from "@/domain/allocations/validator";

const CreateCategorySchema = z.object({
  categoryName: z.string().min(1).max(80),
  parentCategoryId: z.string().uuid().nullable().optional(),
  description: z.string().max(240).optional(),
  priorityRank: z.number().int().min(1).max(999).optional(),
  priorityTier: z.enum(["ESSENTIAL", "IMPORTANT", "DESIRABLE"]).optional(),
  isBillLinked: z.boolean().default(false),
  billDueDate: IsoDateSchema.optional(),
});

const PatchCategorySchema = z.object({
  categoryId: z.string().uuid(),
  categoryName: z.string().min(1).max(80).optional(),
  parentCategoryId: z.string().uuid().nullable().optional(),
  priorityRank: z.number().int().min(1).max(999).optional(),
  priorityTier: z.enum(["ESSENTIAL", "IMPORTANT", "DESIRABLE"]).nullable().optional(),
  archive: z.boolean().optional(),
});

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireCustomer();
  if (!auth.ok) return auth.response;
  const { id } = await params;

  const categories = await withUserContext(auth.customer.userId, async (tx) => {
    const owner = await tx.query(`SELECT id FROM savings_goals WHERE id = $1 AND user_id = $2`, [
      id,
      auth.customer.userId,
    ]);
    if (owner.rows.length === 0) return null;

    const res = await tx.query<Record<string, unknown>>(
      `SELECT gc.id, gc.goal_id, gc.parent_category_id, gc.category_name, gc.description,
              gc.priority_rank, gc.priority_tier, gc.is_bill_linked, gc.bill_due_date::TEXT,
              COALESCE(gca.allocated_amount_paise, 0)::TEXT AS allocated_amount_paise
       FROM goal_categories gc
       LEFT JOIN goal_category_allocations gca ON gca.category_id = gc.id AND gca.archived_at IS NULL AND gca.effective_to IS NULL
       WHERE gc.goal_id = $1 AND gc.archived_at IS NULL
       ORDER BY COALESCE(gc.priority_rank, 999) ASC, gc.created_at ASC`,
      [id],
    );
    return res.rows;
  });

  if (!categories) return apiError("GOAL_NOT_FOUND", "Goal not found.");
  return apiSuccess({ categories });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireCustomer();
    if (!auth.ok) return auth.response;
    const { id } = await params;
    const input = CreateCategorySchema.parse(await req.json());

    const created = await withUserContext(auth.customer.userId, async (tx) => {
      const owner = await tx.query(`SELECT id FROM savings_goals WHERE id = $1 AND user_id = $2`, [
        id,
        auth.customer.userId,
      ]);
      if (owner.rows.length === 0) throw new Error("NOT_OWNER: Goal not found");

      const res = await tx.query<Record<string, unknown>>(
        `INSERT INTO goal_categories (
           goal_id, parent_category_id, category_name, description,
           priority_rank, priority_tier, is_bill_linked, bill_due_date
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
         RETURNING id, goal_id, parent_category_id, category_name, priority_rank, priority_tier, is_bill_linked, bill_due_date::TEXT`,
        [
          id,
          input.parentCategoryId ?? null,
          input.categoryName.trim(),
          input.description ?? null,
          input.priorityRank ?? null,
          input.priorityTier ?? null,
          input.isBillLinked,
          input.billDueDate ?? null,
        ],
      );
      return res.rows[0];
    });

    return apiSuccess(created, 201);
  } catch (err) {
    return handleRouteError(err);
  }
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireCustomer();
    if (!auth.ok) return auth.response;
    const { id } = await params;
    const input = PatchCategorySchema.parse(await req.json());

    const res = await withUserContext(auth.customer.userId, async (tx) => {
      const owner = await tx.query(`SELECT id FROM savings_goals WHERE id = $1 AND user_id = $2`, [
        id,
        auth.customer.userId,
      ]);
      if (owner.rows.length === 0) throw new Error("NOT_OWNER: Goal not found");

      if (input.archive) {
        const children = await tx.query(
          `SELECT id FROM goal_categories WHERE parent_category_id = $1 AND archived_at IS NULL`,
          [input.categoryId],
        );
        if (children.rows.length > 0) {
          return { error: "Archive or move child subcategories before archiving parent." };
        }
        await tx.query(`UPDATE goal_categories SET archived_at = now() WHERE id = $1 AND goal_id = $2`, [
          input.categoryId,
          id,
        ]);
        await tx.query(`UPDATE goal_category_allocations SET archived_at = now() WHERE category_id = $1`, [
          input.categoryId,
        ]);
        return { archived: true };
      }

      if (input.parentCategoryId !== undefined) {
        const all = await tx.query<{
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
        const check = validateCategoryHierarchyMutation(
          id,
          input.categoryId,
          input.parentCategoryId,
          all.rows.map((r) => ({
            id: r.id,
            goalId: r.goal_id,
            parentCategoryId: r.parent_category_id,
            categoryName: r.category_name,
            archivedAt: r.archived_at,
          })),
        );
        if (!check.ok) {
          throw new Error(`${check.code}: ${check.message}`);
        }
      }

      const upd = await tx.query<Record<string, unknown>>(
        `UPDATE goal_categories
         SET category_name = COALESCE($3, category_name),
             parent_category_id = CASE WHEN $4::boolean THEN $5 ELSE parent_category_id END,
             priority_rank = COALESCE($6, priority_rank),
             priority_tier = COALESCE($7, priority_tier),
             version = version + 1,
             updated_at = now()
         WHERE id = $1 AND goal_id = $2
         RETURNING id, category_name, parent_category_id, priority_rank, priority_tier`,
        [
          input.categoryId,
          id,
          input.categoryName?.trim() ?? null,
          input.parentCategoryId !== undefined,
          input.parentCategoryId ?? null,
          input.priorityRank ?? null,
          input.priorityTier ?? null,
        ],
      );
      return upd.rows[0];
    });

    if ("error" in res) return apiError("INVALID_REQUEST", String(res.error));
    return apiSuccess(res);
  } catch (err) {
    return handleRouteError(err);
  }
}
