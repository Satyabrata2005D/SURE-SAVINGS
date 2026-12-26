import { NextRequest, NextResponse } from "next/server";
import { PDFDocument, StandardFonts, rgb, type PDFPage } from "pdf-lib";
import { apiError } from "@/contracts/api";
import { withUserContext } from "@/infrastructure/db/client";
import { handleRouteError, requireCustomer } from "@/infrastructure/http/routeHelpers";
import { formatInrPaise } from "@/domain/money/money";

function safePdfText(value: string | null | undefined, maxLen = 80): string {
  const cleaned = String(value ?? "")
    .replace(/₹/g, "INR ")
    .replace(/[–—]/g, "-")
    .replace(/→/g, "->")
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (cleaned.length <= maxLen) return cleaned;
  return `${cleaned.slice(0, maxLen - 3)}...`;
}

function pdfInr(paise: bigint | string): string {
  return formatInrPaise(paise).replace(/₹/g, "INR ");
}

function fileSlug(name: string): string {
  const s = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return s || "goal";
}

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const auth = await requireCustomer();
    if (!auth.ok) return auth.response;
    const { id } = await params;

    const data = await withUserContext(auth.customer.userId, async (tx) => {
      const gRes = await tx.query<{
        id: string;
        goal_name: string;
        description: string | null;
        target_amount_paise: string;
        start_date: string;
        end_date: string;
        status: string;
        completed_at: string | null;
        progress_counts_self_reported: boolean;
      }>(
        `SELECT id, goal_name, description, target_amount_paise::TEXT,
                start_date::TEXT, end_date::TEXT, status::TEXT,
                completed_at::TEXT, progress_counts_self_reported
         FROM savings_goals
         WHERE id = $1 AND user_id = $2`,
        [id, auth.customer.userId],
      );
      if (gRes.rows.length === 0) return null;
      const goal = gRes.rows[0];

      const catsRes = await tx.query<{
        id: string;
        category_name: string;
        priority_tier: string | null;
        allocated_amount_paise: string;
      }>(
        `SELECT gc.id, gc.category_name, gc.priority_tier::TEXT,
                COALESCE(gca.allocated_amount_paise, 0)::TEXT AS allocated_amount_paise
         FROM goal_categories gc
         LEFT JOIN goal_category_allocations gca
           ON gca.category_id = gc.id AND gca.archived_at IS NULL AND gca.effective_to IS NULL
         WHERE gc.goal_id = $1 AND gc.archived_at IS NULL
         ORDER BY gc.category_name ASC`,
        [id],
      );

      const entriesRes = await tx.query<{
        id: string;
        entry_date: string;
        category_id: string;
        category_name: string;
        amount_paise: string;
        entry_type: string;
        entry_status: string;
        notes: string | null;
      }>(
        `SELECT sce.id, sce.entry_date::TEXT, sce.category_id, gc.category_name,
                sce.amount_paise::TEXT, sce.entry_type::TEXT, sce.entry_status::TEXT, sce.notes
         FROM savings_calendar_entries sce
         JOIN goal_categories gc ON gc.id = sce.category_id
         WHERE sce.goal_id = $1
           AND (
             (sce.entry_type = 'SELF_REPORTED' AND sce.entry_status = 'RECORDED')
             OR (sce.entry_type = 'PARTNER_VERIFIED' AND sce.entry_status = 'VERIFIED')
           )
         ORDER BY sce.entry_date ASC, sce.created_at ASC`,
        [id],
      );

      const profRes = await tx.query<{ full_legal_name: string }>(
        `SELECT full_legal_name FROM user_profiles WHERE user_id = $1 LIMIT 1`,
        [auth.customer.userId],
      );

      return {
        goal,
        holderName: profRes.rows[0]?.full_legal_name ?? auth.customer.customerCode,
        categories: catsRes.rows,
        entries: entriesRes.rows,
      };
    });

    if (!data) return apiError("GOAL_NOT_FOUND", "Goal not found.");

    const { goal, holderName, categories, entries } = data;
    const targetPaise = BigInt(goal.target_amount_paise);
    const totalSelfPaise = entries
      .filter((e) => e.entry_type === "SELF_REPORTED")
      .reduce((acc, e) => acc + BigInt(e.amount_paise), 0n);
    const totalVerifiedPaise = entries
      .filter((e) => e.entry_type === "PARTNER_VERIFIED")
      .reduce((acc, e) => acc + BigInt(e.amount_paise), 0n);
    const totalSavedPaise = goal.progress_counts_self_reported
      ? totalSelfPaise + totalVerifiedPaise
      : totalVerifiedPaise;
    const remainingPaise = targetPaise > totalSavedPaise ? targetPaise - totalSavedPaise : 0n;
    const isCompleted = goal.status === "COMPLETED" || remainingPaise === 0n;

    const spentByCat = new Map<string, bigint>();
    for (const e of entries) {
      if (!goal.progress_counts_self_reported && e.entry_type !== "PARTNER_VERIFIED") continue;
      spentByCat.set(e.category_id, (spentByCat.get(e.category_id) ?? 0n) + BigInt(e.amount_paise));
    }

    const pdfDoc = await PDFDocument.create();
    const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

    const PAGE_W = 595.28;
    const PAGE_H = 841.89;
    const MARGIN = 44;
    const CONTENT_W = PAGE_W - MARGIN * 2;
    const BOTTOM_LIMIT = 56;

    const darkInk = rgb(0.11, 0.13, 0.1);
    const mutedInk = rgb(0.36, 0.39, 0.35);
    const olive = rgb(0.28, 0.34, 0.21);
    const oliveLight = rgb(0.95, 0.97, 0.93);
    const borderGray = rgb(0.84, 0.86, 0.82);

    const pages: PDFPage[] = [];
    let page = pdfDoc.addPage([PAGE_W, PAGE_H]);
    pages.push(page);
    let y = PAGE_H - 44;

    const startNewPage = (continuationTitle: string) => {
      page = pdfDoc.addPage([PAGE_W, PAGE_H]);
      pages.push(page);
      y = PAGE_H - 48;
      page.drawText(safePdfText(continuationTitle), {
        x: MARGIN,
        y,
        size: 10,
        font: bold,
        color: olive,
      });
      y -= 20;
    };

    const ensureSpace = (needed: number, continuationTitle: string) => {
      if (y - needed < BOTTOM_LIMIT) {
        startNewPage(continuationTitle);
      }
    };

    // Top olive header band
    page.drawRectangle({
      x: 0,
      y: PAGE_H - 74,
      width: PAGE_W,
      height: 74,
      color: rgb(0.16, 0.19, 0.13),
    });
    page.drawText("SURE SAVINGS", {
      x: MARGIN,
      y: PAGE_H - 34,
      size: 18,
      font: bold,
      color: rgb(0.93, 0.93, 0.82),
    });
    page.drawText("Goal Savings & Purpose Statement (PDF Export)", {
      x: MARGIN,
      y: PAGE_H - 54,
      size: 10,
      font,
      color: rgb(0.82, 0.87, 0.72),
    });

    const statusBadgeText = isCompleted ? "COMPLETED / EXPIRED" : safePdfText(goal.status, 24);
    page.drawRectangle({
      x: PAGE_W - MARGIN - 150,
      y: PAGE_H - 52,
      width: 150,
      height: 24,
      color: isCompleted ? rgb(0.6, 0.68, 0.42) : rgb(0.28, 0.34, 0.21),
    });
    page.drawText(statusBadgeText, {
      x: PAGE_W - MARGIN - 140,
      y: PAGE_H - 43,
      size: 9,
      font: bold,
      color: isCompleted ? rgb(0.08, 0.1, 0.06) : rgb(1, 1, 1),
    });

    const generatedIst = new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date());

    y = PAGE_H - 100;
    // Goal metadata box
    page.drawRectangle({
      x: MARGIN,
      y: y - 64,
      width: CONTENT_W,
      height: 72,
      color: oliveLight,
      borderColor: borderGray,
      borderWidth: 0.75,
    });
    page.drawText(`Goal: ${safePdfText(goal.goal_name, 52)}`, {
      x: MARGIN + 12,
      y: y - 8,
      size: 13,
      font: bold,
      color: darkInk,
    });
    page.drawText(
      `Account Holder: ${safePdfText(holderName, 36)} (${safePdfText(auth.customer.customerCode, 20)})`,
      { x: MARGIN + 12, y: y - 26, size: 8.5, font, color: mutedInk },
    );
    page.drawText(
      `Period: ${goal.start_date} to ${goal.end_date}${goal.completed_at ? `   |   Completed: ${goal.completed_at.slice(0, 10)}` : ""}`,
      { x: MARGIN + 12, y: y - 40, size: 8.5, font, color: mutedInk },
    );
    page.drawText(`Generated (IST): ${safePdfText(generatedIst, 40)}`, {
      x: MARGIN + 12,
      y: y - 54,
      size: 8,
      font,
      color: mutedInk,
    });
    y -= 86;

    // 4-KPI Summary Row
    const kpiW = (CONTENT_W - 24) / 4;
    const kpis = [
      { label: "GOAL TARGET", value: pdfInr(targetPaise) },
      { label: "TOTAL SAVED", value: pdfInr(totalSavedPaise) },
      { label: "REMAINING", value: pdfInr(remainingPaise) },
      { label: "TOTAL ENTRIES", value: String(entries.length) },
    ];
    kpis.forEach((k, idx) => {
      const kx = MARGIN + idx * (kpiW + 8);
      page.drawRectangle({
        x: kx,
        y: y - 42,
        width: kpiW,
        height: 46,
        color: rgb(1, 1, 1),
        borderColor: borderGray,
        borderWidth: 0.75,
      });
      page.drawText(k.label, {
        x: kx + 8,
        y: y - 10,
        size: 7,
        font: bold,
        color: olive,
      });
      page.drawText(safePdfText(k.value, 22), {
        x: kx + 8,
        y: y - 28,
        size: 11,
        font: bold,
        color: darkInk,
      });
    });
    y -= 66;

    // Section 1: Summary by Purpose / Category
    page.drawText("1. Summary by Purpose / Category", {
      x: MARGIN,
      y,
      size: 11,
      font: bold,
      color: darkInk,
    });
    y -= 18;

    const catCols = [MARGIN + 6, MARGIN + 205, MARGIN + 285, MARGIN + 365, MARGIN + 435];
    const drawCatHeader = () => {
      page.drawRectangle({
        x: MARGIN,
        y: y - 6,
        width: CONTENT_W,
        height: 20,
        color: olive,
      });
      page.drawText("Purpose / Category", { x: catCols[0], y: y + 1, size: 8, font: bold, color: rgb(1, 1, 1) });
      page.drawText("Priority", { x: catCols[1], y: y + 1, size: 8, font: bold, color: rgb(1, 1, 1) });
      page.drawText("Planned", { x: catCols[2], y: y + 1, size: 8, font: bold, color: rgb(1, 1, 1) });
      page.drawText("Recorded", { x: catCols[3], y: y + 1, size: 8, font: bold, color: rgb(1, 1, 1) });
      page.drawText("Remaining", { x: catCols[4], y: y + 1, size: 8, font: bold, color: rgb(1, 1, 1) });
      y -= 22;
    };
    drawCatHeader();

    if (categories.length === 0) {
      page.drawText("No categories configured for this goal.", {
        x: MARGIN + 8,
        y,
        size: 8.5,
        font,
        color: mutedInk,
      });
      y -= 18;
    } else {
      categories.forEach((cat, idx) => {
        ensureSpace(24, `1. Summary by Purpose / Category (cont.) - ${goal.goal_name}`);
        const planned = BigInt(cat.allocated_amount_paise);
        const recorded = spentByCat.get(cat.id) ?? 0n;
        const catRem = planned > recorded ? planned - recorded : 0n;
        if (idx % 2 === 1) {
          page.drawRectangle({
            x: MARGIN,
            y: y - 5,
            width: CONTENT_W,
            height: 18,
            color: rgb(0.97, 0.98, 0.96),
          });
        }
        page.drawText(safePdfText(cat.category_name, 34), { x: catCols[0], y, size: 8.5, font, color: darkInk });
        page.drawText(safePdfText(cat.priority_tier ?? "-", 12), { x: catCols[1], y, size: 8, font, color: mutedInk });
        page.drawText(safePdfText(pdfInr(planned), 16), { x: catCols[2], y, size: 8, font, color: darkInk });
        page.drawText(safePdfText(pdfInr(recorded), 16), { x: catCols[3], y, size: 8, font: bold, color: olive });
        page.drawText(safePdfText(pdfInr(catRem), 16), { x: catCols[4], y, size: 8, font, color: mutedInk });
        y -= 18;
      });
    }

    y -= 16;
    ensureSpace(64, `2. Date-Wise Savings & Purpose Ledger - ${goal.goal_name}`);
    page.drawText("2. Date-Wise Savings & Purpose Ledger", {
      x: MARGIN,
      y,
      size: 11,
      font: bold,
      color: darkInk,
    });
    y -= 18;

    const eCols = [MARGIN + 6, MARGIN + 78, MARGIN + 225, MARGIN + 318, MARGIN + 402];
    const drawEntryHeader = () => {
      page.drawRectangle({
        x: MARGIN,
        y: y - 6,
        width: CONTENT_W,
        height: 20,
        color: olive,
      });
      page.drawText("Date", { x: eCols[0], y: y + 1, size: 8, font: bold, color: rgb(1, 1, 1) });
      page.drawText("Purpose / Category", { x: eCols[1], y: y + 1, size: 8, font: bold, color: rgb(1, 1, 1) });
      page.drawText("Amount", { x: eCols[2], y: y + 1, size: 8, font: bold, color: rgb(1, 1, 1) });
      page.drawText("Type", { x: eCols[3], y: y + 1, size: 8, font: bold, color: rgb(1, 1, 1) });
      page.drawText("Notes", { x: eCols[4], y: y + 1, size: 8, font: bold, color: rgb(1, 1, 1) });
      y -= 22;
    };
    drawEntryHeader();

    if (entries.length === 0) {
      page.drawText("No date-wise entries have been recorded yet.", {
        x: MARGIN + 8,
        y,
        size: 8.5,
        font,
        color: mutedInk,
      });
      y -= 18;
    } else {
      entries.forEach((ent, idx) => {
        if (y - 20 < BOTTOM_LIMIT) {
          startNewPage(`2. Date-Wise Savings & Purpose Ledger (cont.) - ${goal.goal_name}`);
          drawEntryHeader();
        }
        if (idx % 2 === 1) {
          page.drawRectangle({
            x: MARGIN,
            y: y - 5,
            width: CONTENT_W,
            height: 18,
            color: rgb(0.97, 0.98, 0.96),
          });
        }
        const shortType = ent.entry_type === "PARTNER_VERIFIED" ? "VERIFIED" : "SELF-REPORTED";
        page.drawText(safePdfText(ent.entry_date, 12), { x: eCols[0], y, size: 8, font, color: darkInk });
        page.drawText(safePdfText(ent.category_name, 26), { x: eCols[1], y, size: 8, font: bold, color: darkInk });
        page.drawText(safePdfText(pdfInr(ent.amount_paise), 16), { x: eCols[2], y, size: 8, font: bold, color: olive });
        page.drawText(shortType, { x: eCols[3], y, size: 7.2, font, color: mutedInk });
        page.drawText(safePdfText(ent.notes ?? "-", 24), { x: eCols[4], y, size: 7.5, font, color: mutedInk });
        y -= 18;
      });
    }

    // Total row
    ensureSpace(36, `Total Summary - ${goal.goal_name}`);
    page.drawRectangle({
      x: MARGIN,
      y: y - 8,
      width: CONTENT_W,
      height: 24,
      color: oliveLight,
      borderColor: olive,
      borderWidth: 0.75,
    });
    page.drawText(`Total Recorded (${entries.length} ${entries.length === 1 ? "entry" : "entries"})`, {
      x: MARGIN + 8,
      y: y,
      size: 9,
      font: bold,
      color: darkInk,
    });
    page.drawText(safePdfText(pdfInr(totalSavedPaise), 22), {
      x: eCols[2],
      y: y,
      size: 9.5,
      font: bold,
      color: olive,
    });

    // Footer on all pages
    const totalPages = pages.length;
    pages.forEach((p, idx) => {
      p.drawLine({
        start: { x: MARGIN, y: 38 },
        end: { x: PAGE_W - MARGIN, y: 38 },
        thickness: 0.5,
        color: borderGray,
      });
      p.drawText(
        "Notice: Self-reported entries are customer tracking logs, distinct from regulated bank custody.",
        { x: MARGIN, y: 24, size: 7.2, font, color: mutedInk },
      );
      p.drawText(`Page ${idx + 1} of ${totalPages}`, {
        x: PAGE_W - MARGIN - 54,
        y: 24,
        size: 7.5,
        font: bold,
        color: mutedInk,
      });
    });

    const pdfBytes = await pdfDoc.save();
    const todayIso = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
    const fileName = `sure-savings-${fileSlug(goal.goal_name)}-${todayIso}.pdf`;

    return new NextResponse(new Uint8Array(pdfBytes), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${fileName}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return handleRouteError(err);
  }
}
