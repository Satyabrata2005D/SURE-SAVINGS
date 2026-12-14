import { NextRequest, NextResponse } from "next/server";
import { apiError } from "@/contracts/api";
import { withUserContext } from "@/infrastructure/db/client";
import { requireCustomer } from "@/infrastructure/http/routeHelpers";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireCustomer();
  if (!auth.ok) return auth.response;
  const { id } = await params;

  const file = await withUserContext(auth.customer.userId, async (tx) => {
    const res = await tx.query<{
      file_name: string;
      mime_type: string;
      content_base64: string;
    }>(
      `SELECT file_name, mime_type, content_base64
       FROM report_exports
       WHERE id = $1 AND user_id = $2`,
      [id, auth.customer.userId],
    );
    return res.rows[0] ?? null;
  });

  if (!file || !file.content_base64) {
    return apiError("RESOURCE_NOT_FOUND", "Export file not found or expired.");
  }

  const bytes = Buffer.from(file.content_base64, "base64");
  return new NextResponse(bytes, {
    status: 200,
    headers: {
      "Content-Type": file.mime_type,
      "Content-Disposition": `attachment; filename="${file.file_name}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
