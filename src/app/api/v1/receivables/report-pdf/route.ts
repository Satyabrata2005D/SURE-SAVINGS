import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { PDFDocument, StandardFonts, rgb, type PDFPage } from "pdf-lib";
import { apiError } from "@/contracts/api";
import { withUserContext } from "@/infrastructure/db/client";
import { handleRouteError, requireCustomer } from "@/infrastructure/http/routeHelpers";
import { formatInrPaise } from "@/domain/money/money";
import { maskPhone } from "@/infrastructure/security/crypto";
import { advanceScheduleDateIso, type ReceivableFrequency } from "@/domain/receivables/engine";

const PdfExportSchema = z.object({
  accountIds: z.array(z.string().uuid()).min(1).max(200),
});

function safePdfText(value: string | null | undefined, maxLen = 84): string {
  const cleaned = String(value ?? "")
    .replace(/₹/g, "INR ")
    .replace(/[–—]/g, "-")
    .replace(/→/g, "->")
    .replace(/✓/g, "[DONE]")
    .replace(/✗/g, "[X]")
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (cleaned.length <= maxLen) return cleaned;
  return `${cleaned.slice(0, maxLen - 3)}...`;
}

function pdfInr(paise: bigint | string): string {
  return formatInrPaise(paise).replace(/₹/g, "INR ");
}

function formatIst(iso: string): string {
  try {
    return new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(iso));
  } catch {
    return safePdfText(iso, 24);
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireCustomer();
    if (!auth.ok) return auth.response;

    const input = PdfExportSchema.parse(await req.json());

    const dbData = await withUserContext(auth.customer.userId, async (tx) => {
      const profRes = await tx.query<{ full_legal_name: string }>(
        `SELECT full_legal_name FROM user_profiles WHERE user_id = $1 LIMIT 1`,
        [auth.customer.userId],
      );
      const holderName = profRes.rows[0]?.full_legal_name ?? auth.customer.customerCode;

      const accounts = await tx.query<{
        id: string;
        receivable_code: string;
        payer_name: string;
        payer_phone_e164: string | null;
        payment_purpose: string;
        is_minor_or_student: boolean;
        guardian_name: string | null;
        guardian_phone_e164: string | null;
        frequency: string | null;
        expected_amount_paise: string | null;
        next_due_date: string | null;
      }>(
        `SELECT ra.id, ra.receivable_code, ra.payer_name, ra.payer_phone_e164,
                ra.payment_purpose, ra.is_minor_or_student, ra.guardian_name, ra.guardian_phone_e164,
                rs.frequency::TEXT, rs.expected_amount_paise::TEXT, rs.next_due_date::TEXT
         FROM receivable_accounts ra
         LEFT JOIN receivable_schedules rs ON rs.receivable_account_id = ra.id AND rs.archived_at IS NULL
         WHERE ra.user_id = $1 AND ra.id = ANY($2::uuid[])
         ORDER BY ra.receivable_number ASC`,
        [auth.customer.userId, input.accountIds],
      );

      if (accounts.rows.length === 0) return null;

      const accIds = accounts.rows.map((a) => a.id);
      const installments = await tx.query<{
        id: string;
        receivable_account_id: string;
        due_date: string;
        opening_outstanding_paise: string;
        scheduled_amount_paise: string;
        amount_paid_cache_paise: string;
        total_due_paise: string;
        outstanding_amount_paise: string;
        status: string;
      }>(
        `SELECT id, receivable_account_id, due_date::TEXT,
                opening_outstanding_paise::TEXT, scheduled_amount_paise::TEXT,
                amount_paid_cache_paise::TEXT, total_due_paise::TEXT,
                outstanding_amount_paise::TEXT, status::TEXT
         FROM receivable_installments
         WHERE receivable_account_id = ANY($1::uuid[])
         ORDER BY due_date ASC, created_at ASC`,
        [accIds],
      );

      const payments = await tx.query<{
        installment_id: string;
        amount_paise: string;
        payment_date: string;
      }>(
        `SELECT rp.installment_id, rp.amount_paise::TEXT, rp.payment_date::TEXT
         FROM receivable_payments rp
         JOIN receivable_installments ri ON ri.id = rp.installment_id
         WHERE ri.receivable_account_id = ANY($1::uuid[])
         ORDER BY rp.payment_date ASC, rp.created_at ASC`,
        [accIds],
      );

      return {
        holderName,
        accounts: accounts.rows,
        installments: installments.rows,
        payments: payments.rows,
      };
    });

    if (!dbData) {
      return apiError("RESOURCE_NOT_FOUND", "No matching student/payer records found.");
    }

    const payByInst = new Map<string, Array<{ amountPaise: string; paymentDate: string }>>();
    for (const p of dbData.payments) {
      const list = payByInst.get(p.installment_id) ?? [];
      list.push({ amountPaise: p.amount_paise, paymentDate: p.payment_date });
      payByInst.set(p.installment_id, list);
    }

    const instByAcc = new Map<string, typeof dbData.installments>();
    for (const i of dbData.installments) {
      const list = instByAcc.get(i.receivable_account_id) ?? [];
      list.push(i);
      instByAcc.set(i.receivable_account_id, list);
    }

    let grandPaidPaise = 0n;
    let grandOutstandingPaise = 0n;
    let grandNextDuePaise = 0n;

    for (const acc of dbData.accounts) {
      const list = instByAcc.get(acc.id) ?? [];
      grandPaidPaise += list.reduce((s, r) => s + BigInt(r.amount_paid_cache_paise || "0"), 0n);
      const latest = list[list.length - 1];
      if (latest) {
        grandOutstandingPaise += BigInt(latest.outstanding_amount_paise || "0");
        if (latest.status !== "PAID") {
          grandNextDuePaise += BigInt(latest.outstanding_amount_paise || "0");
        }
      }
    }

    const pdfDoc = await PDFDocument.create();
    const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

    const PAGE_W = 595.28;
    const PAGE_H = 841.89;
    const MARGIN = 40;
    const CONTENT_W = PAGE_W - MARGIN * 2;
    const BOTTOM_LIMIT = 52;

    const darkInk = rgb(0.11, 0.13, 0.1);
    const mutedInk = rgb(0.36, 0.39, 0.35);
    const olive = rgb(0.28, 0.34, 0.21);
    const oliveLight = rgb(0.95, 0.97, 0.93);
    const redInk = rgb(0.55, 0.16, 0.16);
    const borderGray = rgb(0.83, 0.85, 0.81);

    const pages: PDFPage[] = [];
    let page = pdfDoc.addPage([PAGE_W, PAGE_H]);
    pages.push(page);
    let y = PAGE_H - 40;

    const startNewPage = (title: string) => {
      page = pdfDoc.addPage([PAGE_W, PAGE_H]);
      pages.push(page);
      y = PAGE_H - 44;
      page.drawText(safePdfText(title, 80), { x: MARGIN, y, size: 9.5, font: bold, color: olive });
      y -= 18;
    };

    const ensureSpace = (needed: number, title: string) => {
      if (y - needed < BOTTOM_LIMIT) {
        startNewPage(title);
      }
    };

    // Header banner
    page.drawRectangle({
      x: 0,
      y: PAGE_H - 74,
      width: PAGE_W,
      height: 74,
      color: rgb(0.16, 0.19, 0.13),
    });
    page.drawText("SURE SAVINGS", {
      x: MARGIN,
      y: PAGE_H - 33,
      size: 18,
      font: bold,
      color: rgb(0.93, 0.93, 0.82),
    });
    page.drawText("Money to Collect — Selected Student / Payer Statement (PDF)", {
      x: MARGIN,
      y: PAGE_H - 53,
      size: 9.5,
      font,
      color: rgb(0.82, 0.87, 0.72),
    });
    page.drawRectangle({
      x: PAGE_W - MARGIN - 140,
      y: PAGE_H - 50,
      width: 140,
      height: 22,
      color: rgb(0.6, 0.68, 0.42),
    });
    page.drawText(`${dbData.accounts.length} SELECTED`, {
      x: PAGE_W - MARGIN - 122,
      y: PAGE_H - 42,
      size: 8.5,
      font: bold,
      color: rgb(0.08, 0.1, 0.06),
    });

    y = PAGE_H - 96;
    page.drawText(
      `Account Holder: ${safePdfText(dbData.holderName, 40)} (${auth.customer.customerCode})   |   Generated (IST): ${safePdfText(formatIst(new Date().toISOString()), 34)}`,
      { x: MARGIN, y, size: 8.2, font, color: mutedInk },
    );
    y -= 20;

    // 4-KPI Summary
    const kpiW = (CONTENT_W - 24) / 4;
    const kpis = [
      { label: "SELECTED IDS", value: String(dbData.accounts.length) },
      { label: "TOTAL COLLECTED", value: pdfInr(grandPaidPaise) },
      { label: "PENDING / OVERDUE", value: pdfInr(grandOutstandingPaise) },
      { label: "NEXT PAYMENT DUE", value: pdfInr(grandNextDuePaise) },
    ];
    kpis.forEach((k, idx) => {
      const kx = MARGIN + idx * (kpiW + 8);
      page.drawRectangle({
        x: kx,
        y: y - 38,
        width: kpiW,
        height: 44,
        color: rgb(1, 1, 1),
        borderColor: borderGray,
        borderWidth: 0.75,
      });
      page.drawText(k.label, { x: kx + 8, y: y - 8, size: 7, font: bold, color: olive });
      page.drawText(safePdfText(k.value, 22), { x: kx + 8, y: y - 26, size: 10.5, font: bold, color: darkInk });
    });
    y -= 58;

    const colX = [MARGIN + 6, MARGIN + 78, MARGIN + 150, MARGIN + 215, MARGIN + 280, MARGIN + 348, MARGIN + 420];

    for (let idx = 0; idx < dbData.accounts.length; idx++) {
      const acc = dbData.accounts[idx];
      const list = instByAcc.get(acc.id) ?? [];
      const latest = list[list.length - 1] ?? null;
      const isRecurring = Boolean(acc.frequency && acc.frequency !== "ONE_TIME");
      const contactPhone = maskPhone(
        acc.is_minor_or_student ? acc.guardian_phone_e164 : acc.payer_phone_e164,
      );
      const nextDateText =
        !isRecurring && latest?.status === "PAID"
          ? "Completed (One-Time - No Next Payment)"
          : latest && latest.status !== "PAID"
            ? `${latest.due_date}  |  ${pdfInr(latest.outstanding_amount_paise)}`
            : isRecurring && latest
              ? `${advanceScheduleDateIso(latest.due_date, acc.frequency as ReceivableFrequency)}  |  ${pdfInr(acc.expected_amount_paise ?? "0")}`
              : acc.next_due_date ?? "-";

      ensureSpace(96, "Money to Collect Statement (cont.)");

      // Payer Header Card
      page.drawRectangle({
        x: MARGIN,
        y: y - 40,
        width: CONTENT_W,
        height: 46,
        color: oliveLight,
        borderColor: olive,
        borderWidth: 0.75,
      });
      page.drawText(
        `${idx + 1}.  ${acc.receivable_code}  |  ${safePdfText(acc.payer_name, 34)}  (${safePdfText(acc.frequency ?? "ONE_TIME", 12)})`,
        { x: MARGIN + 8, y: y - 10, size: 9.5, font: bold, color: darkInk },
      );
      page.drawText(
        `Reason / Purpose: ${safePdfText(acc.payment_purpose, 46)}   |   Contact: ${safePdfText(contactPhone, 18)}${acc.is_minor_or_student ? " (Guardian)" : ""}`,
        { x: MARGIN + 8, y: y - 23, size: 7.8, font, color: mutedInk },
      );
      page.drawText(`Next Upcoming Payment: ${safePdfText(nextDateText, 56)}`, {
        x: MARGIN + 8,
        y: y - 35,
        size: 8,
        font: bold,
        color: latest?.status === "OVERDUE" ? redInk : olive,
      });
      y -= 48;

      // Table Header
      page.drawRectangle({ x: MARGIN, y: y - 14, width: CONTENT_W, height: 16, color: olive });
      page.drawText("Due Date", { x: colX[0], y: y - 9, size: 7, font: bold, color: rgb(1, 1, 1) });
      page.drawText("Base Fee", { x: colX[1], y: y - 9, size: 7, font: bold, color: rgb(1, 1, 1) });
      page.drawText("Overdue", { x: colX[2], y: y - 9, size: 7, font: bold, color: rgb(1, 1, 1) });
      page.drawText("Total Due", { x: colX[3], y: y - 9, size: 7, font: bold, color: rgb(1, 1, 1) });
      page.drawText("Paid Amt", { x: colX[4], y: y - 9, size: 7, font: bold, color: rgb(1, 1, 1) });
      page.drawText("Paid Date", { x: colX[5], y: y - 9, size: 7, font: bold, color: rgb(1, 1, 1) });
      page.drawText("Status", { x: colX[6], y: y - 9, size: 7, font: bold, color: rgb(1, 1, 1) });
      y -= 17;

      if (list.length === 0) {
        page.drawText("No installments recorded yet.", { x: colX[0], y: y - 9, size: 7.5, font, color: mutedInk });
        y -= 16;
      } else {
        list.forEach((inst, rowIdx) => {
          ensureSpace(22, `${acc.receivable_code} - ${acc.payer_name} (cont.)`);
          if (rowIdx % 2 === 1) {
            page.drawRectangle({
              x: MARGIN,
              y: y - 13,
              width: CONTENT_W,
              height: 15,
              color: rgb(0.97, 0.98, 0.96),
            });
          }
          const pays = payByInst.get(inst.id) ?? [];
          const paidDateStr =
            pays.length > 0 ? pays[pays.length - 1].paymentDate : "-";
          const statusLabel =
            inst.status === "PAID"
              ? "PAID [DONE]"
              : inst.status === "OVERDUE"
                ? "UNPAID [X]"
                : inst.status === "PARTIALLY_PAID"
                  ? "PARTIAL"
                  : "UPCOMING";

          page.drawText(safePdfText(inst.due_date, 12), { x: colX[0], y: y - 9, size: 7.5, font, color: darkInk });
          page.drawText(safePdfText(pdfInr(inst.scheduled_amount_paise), 12), { x: colX[1], y: y - 9, size: 7.5, font, color: darkInk });
          page.drawText(safePdfText(pdfInr(inst.opening_outstanding_paise), 12), {
            x: colX[2],
            y: y - 9,
            size: 7.5,
            font,
            color: BigInt(inst.opening_outstanding_paise) > 0n ? redInk : mutedInk,
          });
          page.drawText(safePdfText(pdfInr(inst.total_due_paise), 12), { x: colX[3], y: y - 9, size: 7.5, font: bold, color: darkInk });
          page.drawText(safePdfText(pdfInr(inst.amount_paid_cache_paise), 12), { x: colX[4], y: y - 9, size: 7.5, font: bold, color: olive });
          page.drawText(safePdfText(paidDateStr, 12), { x: colX[5], y: y - 9, size: 7.5, font, color: mutedInk });
          page.drawText(statusLabel, {
            x: colX[6],
            y: y - 9,
            size: 7.2,
            font: bold,
            color: inst.status === "PAID" ? olive : inst.status === "OVERDUE" ? redInk : darkInk,
          });
          y -= 15;
        });
      }

      y -= 14;
    }

    // Footer on all pages
    const totalPages = pages.length;
    pages.forEach((p, i) => {
      p.drawLine({
        start: { x: MARGIN, y: 36 },
        end: { x: PAGE_W - MARGIN, y: 36 },
        thickness: 0.5,
        color: borderGray,
      });
      p.drawText(
        "SURE SAVINGS Money to Collect PDF Statement — Recurring schedules continue until deleted.",
        { x: MARGIN, y: 22, size: 7.2, font, color: mutedInk },
      );
      p.drawText(`Page ${i + 1} of ${totalPages}`, {
        x: PAGE_W - MARGIN - 54,
        y: 22,
        size: 7.5,
        font: bold,
        color: mutedInk,
      });
    });

    const pdfBytes = await pdfDoc.save();
    const todayIso = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
    return new NextResponse(new Uint8Array(pdfBytes), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="sure-savings-receivables-${todayIso}.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return handleRouteError(err);
  }
}
