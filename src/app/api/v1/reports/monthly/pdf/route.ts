import fs from "node:fs";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { PDFDocument, rgb } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { withUserContext } from "@/infrastructure/db/client";
import { handleRouteError, requireCustomer } from "@/infrastructure/http/routeHelpers";
import { loadMonthlyReportForUser } from "@/infrastructure/finance/monthlyReportService";
import { formatInrPaise } from "@/domain/money/money";

let cachedRegularFont: Uint8Array | null = null;
let cachedBoldFont: Uint8Array | null = null;

function loadBundledFonts(): { regular: Uint8Array; bold: Uint8Array } {
  if (!cachedRegularFont) {
    cachedRegularFont = fs.readFileSync(path.resolve(process.cwd(), "public/fonts/NotoSans-Regular.ttf"));
  }
  if (!cachedBoldFont) {
    cachedBoldFont = fs.readFileSync(path.resolve(process.cwd(), "public/fonts/NotoSans-Bold.ttf"));
  }
  return { regular: cachedRegularFont, bold: cachedBoldFont };
}

export async function GET(req: NextRequest) {
  try {
    const auth = await requireCustomer();
    if (!auth.ok) return auth.response;

    const month = req.nextUrl.searchParams.get("month")?.trim() || null;

    const payload = await withUserContext(auth.customer.userId, async (tx) => {
      const data = await loadMonthlyReportForUser(tx, auth.customer.userId, month);
      const { report } = data;
      const fonts = loadBundledFonts();

      const pdfDoc = await PDFDocument.create();
      pdfDoc.registerFontkit(fontkit);
      const regular = await pdfDoc.embedFont(fonts.regular, { subset: true });
      const bold = await pdfDoc.embedFont(fonts.bold, { subset: true });

      const PAGE_W = 595.28; // A4 width
      const PAGE_H = 841.89; // A4 height
      const M = 44;
      const CW = PAGE_W - M * 2;

      const ink = rgb(0.11, 0.12, 0.11);
      const muted = rgb(0.36, 0.39, 0.36);
      const olive = rgb(0.28, 0.34, 0.21);
      const oliveBg = rgb(0.95, 0.97, 0.93);
      const amber = rgb(0.65, 0.42, 0.08);
      const border = rgb(0.84, 0.86, 0.82);
      const white = rgb(1, 1, 1);

      const page1 = pdfDoc.addPage([PAGE_W, PAGE_H]);
      let y = PAGE_H - 48;

      // Header band (no sensitive identifiers — no phone, email, PAN, or internal IDs)
      page1.drawRectangle({ x: M, y: y - 52, width: CW, height: 64, color: olive });
      page1.drawText("SURE SAVINGS — Monthly Financial Report", {
        x: M + 16,
        y: y - 16,
        size: 16,
        font: bold,
        color: white,
      });
      const periodLabel = `${data.monthKey}${report.isPartialMonth ? " (Partial month to date)" : ""}`;
      page1.drawText(`Period: ${periodLabel}  |  Generated: ${data.generatedAtIso.slice(0, 10)}`, {
        x: M + 16,
        y: y - 36,
        size: 9.5,
        font: regular,
        color: rgb(0.92, 0.94, 0.86),
      });
      y -= 78;

      // Six-Part Summary Cards
      page1.drawText("Six-Part Monthly Summary", { x: M, y, size: 12, font: bold, color: ink });
      y -= 14;
      const cards: Array<[string, string, string]> = [
        ["Total Earnings (Work Date)", formatInrPaise(report.totalEarningsPaise), "By date work was done"],
        ["Cash Received (Receipt Date)", formatInrPaise(report.cashReceivedPaise), "Actual money received"],
        ["Total Expenses (Net)", formatInrPaise(report.totalExpensesNetPaise), `After ${formatInrPaise(report.refundsPaise)} refunds`],
        ["Net Cash Flow (Pre-Savings)", formatInrPaise(report.netCashFlowBeforeSavingsPaise), "Received minus net expenses"],
        ["Recommended Savings", formatInrPaise(report.recommendedSavingsPaise), "Sum of 1 suggestion/day"],
        ["Reported vs Confirmed", `${formatInrPaise(report.reportedSavingsPaise)} / ${formatInrPaise(report.confirmedDepositsPaise)}`, `${formatInrPaise(report.awaitingConfirmationPaise)} awaiting confirmation`],
      ];

      const cardW = (CW - 12) / 2;
      const cardH = 54;
      cards.forEach(([title, val, sub], idx) => {
        const col = idx % 2;
        const row = Math.floor(idx / 2);
        const cx = M + col * (cardW + 12);
        const cy = y - row * (cardH + 10) - cardH;
        page1.drawRectangle({ x: cx, y: cy, width: cardW, height: cardH, color: oliveBg, borderColor: border, borderWidth: 1 });
        page1.drawText(title, { x: cx + 10, y: cy + cardH - 15, size: 8.5, font: regular, color: muted });
        page1.drawText(val, { x: cx + 10, y: cy + 20, size: 12.5, font: bold, color: ink });
        page1.drawText(sub, { x: cx + 10, y: cy + 7, size: 7.5, font: regular, color: idx === 5 && report.awaitingConfirmationPaise > 0n ? amber : muted });
      });

      y -= 3 * (cardH + 10) + 20;

      // Income vs Expense Vector Bar Chart
      page1.drawText("Cash Received vs. Net Expenses (Labelled Chart)", { x: M, y, size: 11.5, font: bold, color: ink });
      y -= 18;
      const chartMax = Math.max(
        Number(report.cashReceivedPaise),
        Number(report.totalExpensesNetPaise > 0n ? report.totalExpensesNetPaise : 0n),
        Number(report.recommendedSavingsPaise),
        100,
      );
      const barItems: Array<[string, bigint, ReturnType<typeof rgb>]> = [
        ["Earnings (work)", report.totalEarningsPaise, rgb(0.28, 0.34, 0.21)],
        ["Cash received", report.cashReceivedPaise, rgb(0.16, 0.45, 0.26)],
        ["Net expenses", report.totalExpensesNetPaise > 0n ? report.totalExpensesNetPaise : 0n, rgb(0.75, 0.36, 0.14)],
        ["Recommended", report.recommendedSavingsPaise, rgb(0.36, 0.32, 0.62)],
      ];
      for (const [label, amt, col] of barItems) {
        const ratio = Math.min(1, Number(amt) / chartMax);
        const bw = Math.max(2, (CW - 220) * ratio);
        page1.drawText(label, { x: M, y: y - 10, size: 9, font: regular, color: ink });
        page1.drawRectangle({ x: M + 105, y: y - 13, width: CW - 220, height: 14, color: rgb(0.94, 0.94, 0.92) });
        page1.drawRectangle({ x: M + 105, y: y - 13, width: bw, height: 14, color: col });
        page1.drawText(formatInrPaise(amt), { x: M + CW - 105, y: y - 10, size: 9, font: bold, color: ink });
        y -= 24;
      }

      y -= 12;
      // Savings Separation Note
      page1.drawRectangle({ x: M, y: y - 54, width: CW, height: 54, color: rgb(0.98, 0.96, 0.92), borderColor: amber, borderWidth: 0.75 });
      page1.drawText("Savings Reconciliation (Reported and Confirmed Are Never Added Together)", {
        x: M + 10,
        y: y - 16,
        size: 9,
        font: bold,
        color: amber,
      });
      page1.drawText(
        `Reported savings: ${formatInrPaise(report.reportedSavingsPaise)}  |  Confirmed deposits matched: ${formatInrPaise(report.confirmedDepositsPaise)}  |  Awaiting confirmation: ${formatInrPaise(report.awaitingConfirmationPaise)}`,
        { x: M + 10, y: y - 32, size: 8.5, font: regular, color: ink },
      );
      page1.drawText(
        "Savings transfers are excluded from expenses. Transfers do not inflate earnings.",
        { x: M + 10, y: y - 45, size: 8, font: regular, color: muted },
      );
      y -= 72;

      // Financial Health Changes
      page1.drawText("Changes in Financial Health vs Prior Month", { x: M, y, size: 11.5, font: bold, color: ink });
      y -= 16;
      for (const line of report.healthChangesText) {
        page1.drawText(`• ${line}`, { x: M + 6, y, size: 9, font: regular, color: ink });
        y -= 14;
      }

      // Page 2: Category Breakdown & Missing Data Disclosures
      const page2 = pdfDoc.addPage([PAGE_W, PAGE_H]);
      let y2 = PAGE_H - 48;
      page2.drawText("Category Expense Breakdown (Net of Posted Refunds)", { x: M, y: y2, size: 12, font: bold, color: ink });
      y2 -= 20;
      page2.drawText("Category", { x: M + 8, y: y2, size: 9, font: bold, color: muted });
      page2.drawText("Net Amount", { x: M + CW - 110, y: y2, size: 9, font: bold, color: muted });
      y2 -= 8;
      page2.drawLine({ start: { x: M, y: y2 }, end: { x: M + CW, y: y2 }, thickness: 1, color: border });
      y2 -= 16;

      if (report.categoryBreakdown.length === 0) {
        page2.drawText("No posted expense categories recorded for this month.", { x: M + 8, y: y2, size: 9.5, font: regular, color: muted });
        y2 -= 20;
      } else {
        for (const cat of report.categoryBreakdown.slice(0, 22)) {
          page2.drawText(cat.category, { x: M + 8, y: y2, size: 9.5, font: regular, color: ink });
          page2.drawText(formatInrPaise(cat.netPaise), { x: M + CW - 110, y: y2, size: 9.5, font: bold, color: ink });
          y2 -= 16;
        }
      }

      y2 -= 18;
      page2.drawText("Data Completeness & Privacy Notes", { x: M, y: y2, size: 11, font: bold, color: ink });
      y2 -= 16;
      const notes = [
        ...(report.hasMissingData ? report.missingDataNotes : ["All core monthly fields were populated from recorded entries."]),
        "Sensitive identifiers (phone number, email, PAN, bank account numbers) are intentionally omitted from this export.",
        "Recorded ₹0 entries are distinguished from missing days where no entry was confirmed.",
      ];
      for (const n of notes) {
        page2.drawText(`• ${n}`, { x: M + 6, y: y2, size: 8.5, font: regular, color: muted });
        y2 -= 14;
      }

      // Page numbers & footers on every page
      const allPages = pdfDoc.getPages();
      allPages.forEach((p, i) => {
        p.drawLine({ start: { x: M, y: 40 }, end: { x: PAGE_W - M, y: 40 }, thickness: 0.5, color: border });
        p.drawText(`SURE SAVINGS · ${data.monthKey} · Generated ${data.generatedAtIso.slice(0, 10)}`, {
          x: M,
          y: 26,
          size: 8,
          font: regular,
          color: muted,
        });
        p.drawText(`Page ${i + 1} of ${allPages.length}`, {
          x: PAGE_W - M - 60,
          y: 26,
          size: 8,
          font: regular,
          color: muted,
        });
      });

      const pdfBytes = await pdfDoc.save();
      const buffer = Buffer.from(pdfBytes);
      const fileName = `sure-savings-monthly-report-${data.monthKey}.pdf`;

      await tx.query(
        `INSERT INTO report_exports (user_id, format, section, status, file_name, mime_type, content_base64, expires_at)
         VALUES ($1,'PDF','FULL_SUMMARY','READY',$2,'application/pdf',$3,$4)`,
        [
          auth.customer.userId,
          fileName,
          buffer.toString("base64"),
          new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
        ],
      );

      return { buffer, fileName };
    });

    return new NextResponse(new Uint8Array(payload.buffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${payload.fileName}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    return handleRouteError(err);
  }
}
