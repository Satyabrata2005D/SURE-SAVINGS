import { NextRequest } from "next/server";
import { z } from "zod";
import { apiError, apiSuccess } from "@/contracts/api";
import { withUserContext } from "@/infrastructure/db/client";
import { handleRouteError, requireCustomer } from "@/infrastructure/http/routeHelpers";

const ParticipantSchema = z.object({
  displayName: z.string().min(1).max(100),
  relationshipLabel: z.string().max(60).optional(),
  notes: z.string().max(240).optional(),
});

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireCustomer();
  if (!auth.ok) return auth.response;
  const { id } = await params;

  const list = await withUserContext(auth.customer.userId, async (tx) => {
    const owner = await tx.query(`SELECT id FROM savings_goals WHERE id = $1 AND user_id = $2`, [
      id,
      auth.customer.userId,
    ]);
    if (owner.rows.length === 0) return null;
    const res = await tx.query<Record<string, unknown>>(
      `SELECT id, goal_id, display_name, relationship_label, notes, created_at::TEXT
       FROM goal_participants
       WHERE goal_id = $1 AND user_id = $2 AND archived_at IS NULL
       ORDER BY created_at ASC`,
      [id, auth.customer.userId],
    );
    return res.rows;
  });

  if (!list) return apiError("GOAL_NOT_FOUND", "Goal not found.");
  return apiSuccess({ participants: list });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireCustomer();
    if (!auth.ok) return auth.response;
    const { id } = await params;
    const input = ParticipantSchema.parse(await req.json());

    const created = await withUserContext(auth.customer.userId, async (tx) => {
      const owner = await tx.query(`SELECT id FROM savings_goals WHERE id = $1 AND user_id = $2`, [
        id,
        auth.customer.userId,
      ]);
      if (owner.rows.length === 0) return null;
      const ins = await tx.query<Record<string, unknown>>(
        `INSERT INTO goal_participants (user_id, goal_id, display_name, relationship_label, notes)
         VALUES ($1,$2,$3,$4,$5)
         RETURNING id, goal_id, display_name, relationship_label, notes`,
        [auth.customer.userId, id, input.displayName.trim(), input.relationshipLabel ?? null, input.notes ?? null],
      );
      return ins.rows[0];
    });

    if (!created) return apiError("GOAL_NOT_FOUND", "Goal not found.");
    return apiSuccess(created, 201);
  } catch (err) {
    return handleRouteError(err);
  }
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireCustomer();
  if (!auth.ok) return auth.response;
  const { id } = await params;
  const participantId = req.nextUrl.searchParams.get("participantId");
  if (!participantId) {
    return apiError("INVALID_REQUEST", "participantId query parameter required.");
  }

  await withUserContext(auth.customer.userId, (tx) =>
    tx.query(
      `UPDATE goal_participants SET archived_at = now() WHERE id = $1 AND goal_id = $2 AND user_id = $3`,
      [participantId, id, auth.customer.userId],
    ),
  );
  return apiSuccess({ archived: participantId });
}
