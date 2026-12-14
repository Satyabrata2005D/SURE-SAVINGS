import { NextRequest } from "next/server";
import { z } from "zod";
import ExcelJS from "exceljs";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { apiSuccess } from "@/contracts/api";
import { withUserContext } from "@/infrastructure/db/client";
import { handleRouteError, requireCustomer } from "@/infrastructure/http/routeHelpers";
import { computeAndSnapshotSixBalances } from "@/infrastructure/ledger/ledgerService";
import { formatInrPaise } from "@/domain/money/money";
import { getCurrentEnvironmentMode } from "@/integrations/financial-provider";

const ExportRequestSchema = z.object({
  format: z.enum(["CSV", "XLSX", "PDF"]),
  section: z.enum(["FULL_SUMMARY", "LEDGER_TRANSACTIONS", "RECEIVABLES"]),
});

export async function GET() {
  const auth = await requireCustomer();
  if (!auth.ok) return auth.response;

  const exportsList = await withUserContext(auth.customer.userId, async (tx) => {
    const res = await tx.query<Record<string, unknown>>(
      `SELECT id, format, section, status, file_name, mime_type, created_at::TEXT, expires_at::TEXT
       FROM report_exports
       WHERE user_id = $1
       ORDER BY created_at DESC LIMIT 20`,
      [auth.customer.userId],
    );
    return res.rows;
  });
  return apiSuccess({ exports: exportsList });
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireCustomer();
    if (!auth.ok) return auth.response;
    const input = ExportRequestSchema.parse(await req.json());

    const generated = await withUserContext(auth.customer.userId, async (tx) => {
      const sixBalances = await computeAndSnapshotSixBalances(tx, auth.customer.userId, false);
      const journals = await tx.query<{
        journal_reference: string;
        journal_type: string;
        source_type: string;
        description: string | null;
        transaction_at: string;
        book_type: string;
      }>(
        `SELECT lje.journal_reference, lje.journal_type, lje.source_type, lje.description,
                lje.transaction_at::TEXT, lb.book_type::TEXT
         FROM ledger_journal_entries lje
         JOIN ledger_books lb ON lb.id = lje.ledger_book_id
         WHERE lje.owner_user_id = $1 AND lje.status = 'POSTED'
         ORDER BY lje.transaction_at DESC LIMIT 100`,
        [auth.customer.userId],
      );
      const receivables = await tx.query<{
        receivable_code: string;
        payer_name: string;
        payment_purpose: string;
        due_date: string;
        total_due_paise: string;
        amount_paid_cache_paise: string;
        outstanding_amount_paise: string;
        status: string;
      }>(
        `SELECT ra.receivable_code, ra.payer_name, ra.payment_purpose,
                ri.due_date::TEXT, ri.total_due_paise::TEXT,
                ri.amount_paid_cache_paise::TEXT, ri.outstanding_amount_paise::TEXT, ri.status::TEXT
         FROM receivable_installments ri
         JOIN receivable_accounts ra ON ra.id = ri.receivable_account_id
         WHERE ra.user_id = $1
         ORDER BY ri.due_date DESC LIMIT 100`,
        [auth.customer.userId],
      );

      const generatedAt = new Date().toISOString();
      const env = getCurrentEnvironmentMode();
      let fileName = `sure-savings-${input.section.toLowerCase()}-${generatedAt.slice(0, 10)}`;
      let mimeType = "text/csv; charset=utf-8";
      let buffer: Buffer;

      if (input.format === "CSV") {
        fileName += ".csv";
        const lines: string[] = [
          `"SURE SAVINGS Report","${input.section}","Customer ${auth.customer.customerCode}","Env: ${env}","Generated: ${generatedAt}"`,
          `"Provenance Disclosure","Self-reported entries, simulated events, and partner-verified balances are explicitly segregated."`,
          "",
          `"Six Balance Taxonomy","Amount (INR)","Amount (Paise)","Provenance"`,
          `"Planned Allocation","${formatInrPaise(sixBalances.plannedAllocationPaise)}","${sixBalances.plannedAllocationPaise}","PLANNING_ONLY"`,
          `"Self-Reported Savings","${formatInrPaise(sixBalances.selfReportedSavingsPaise)}","${sixBalances.selfReportedSavingsPaise}","SELF_REPORTED"`,
          `"Pending Deposit","${formatInrPaise(sixBalances.pendingDepositPaise)}","${sixBalances.pendingDepositPaise}","PENDING"`,
          `"Verified Deposited Balance","${formatInrPaise(sixBalances.verifiedDepositedBalancePaise)}","${sixBalances.verifiedDepositedBalancePaise}","${env === "PRODUCTION" ? "PARTNER_VERIFIED" : "SIMULATED"}"`,
          `"Available Emergency Balance","${formatInrPaise(sixBalances.availableEmergencyBalancePaise)}","${sixBalances.availableEmergencyBalancePaise}","${env === "PRODUCTION" ? "PARTNER_VERIFIED" : "SIMULATED"}"`,
          `"Locked Commitment Balance","${formatInrPaise(sixBalances.lockedCommitmentBalancePaise)}","${sixBalances.lockedCommitmentBalancePaise}","${env === "PRODUCTION" ? "PARTNER_VERIFIED" : "SIMULATED"}"`,
          "",
          `"Receivables Ledger","Payer","Purpose","Due Date","Total Due","Paid","Outstanding","Status"`,
          ...receivables.rows.map(
            (r) =>
              `"${r.receivable_code}","${r.payer_name.replace(/"/g, '""')}","${r.payment_purpose.replace(/"/g, '""')}","${r.due_date}","${formatInrPaise(r.total_due_paise)}","${formatInrPaise(r.amount_paid_cache_paise)}","${formatInrPaise(r.outstanding_amount_paise)}","${r.status}"`,
          ),
        ];
        buffer = Buffer.from(lines.join("\n"), "utf8");
      } else if (input.format === "XLSX") {
        fileName += ".xlsx";
        mimeType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
        const wb = new ExcelJS.Workbook();
        wb.creator = "SURE SAVINGS";
        const ws1 = wb.addWorksheet("Six Balance Summary");
        ws1.addRow(["SURE SAVINGS — Structured Financial Summary", auth.customer.customerCode, env, generatedAt]);
        ws1.addRow(["Balance Category", "Display (INR)", "Exact Paise", "Provenance"]);
        ws1.addRow(["Planned Allocation", formatInrPaise(sixBalances.plannedAllocationPaise), sixBalances.plannedAllocationPaise, "PLANNING_ONLY"]);
        ws1.addRow(["Self-Reported Savings", formatInrPaise(sixBalances.selfReportedSavingsPaise), sixBalances.selfReportedSavingsPaise, "SELF_REPORTED"]);
        ws1.addRow(["Pending Deposit", formatInrPaise(sixBalances.pendingDepositPaise), sixBalances.pendingDepositPaise, "PENDING"]);
        ws1.addRow(["Verified Deposited Balance", formatInrPaise(sixBalances.verifiedDepositedBalancePaise), sixBalances.verifiedDepositedBalancePaise, env === "PRODUCTION" ? "PARTNER_VERIFIED" : "SIMULATED"]);
        ws1.addRow(["Available Emergency Balance", formatInrPaise(sixBalances.availableEmergencyBalancePaise), sixBalances.availableEmergencyBalancePaise, env === "PRODUCTION" ? "PARTNER_VERIFIED" : "SIMULATED"]);
        ws1.addRow(["Locked Commitment Balance", formatInrPaise(sixBalances.lockedCommitmentBalancePaise), sixBalances.lockedCommitmentBalancePaise, env === "PRODUCTION" ? "PARTNER_VERIFIED" : "SIMULATED"]);

        const ws2 = wb.addWorksheet("Ledger Journals");
        ws2.addRow(["Journal Ref", "Book Type", "Journal Type", "Source Type", "Timestamp", "Description"]);
        for (const j of journals.rows) {
          ws2.addRow([j.journal_reference, j.book_type, j.journal_type, j.source_type, j.transaction_at, j.description ?? ""]);
        }

        const ws3 = wb.addWorksheet("Money to Collect");
        ws3.addRow(["Serial ID", "Payer Name", "Payment Purpose", "Due / Payment Date", "Total Due (INR)", "Paid (INR)", "Outstanding (INR)", "Status"]);
        for (const r of receivables.rows) {
          ws3.addRow([
            r.receivable_code,
            r.payer_name,
            r.payment_purpose,
            r.due_date,
            formatInrPaise(r.total_due_paise),
            formatInrPaise(r.amount_paid_cache_paise),
            formatInrPaise(r.outstanding_amount_paise),
            r.status,
          ]);
        }

        const arrayBuffer = await wb.xlsx.writeBuffer();
        buffer = Buffer.from(arrayBuffer);
      } else {
        fileName += ".pdf";
        mimeType = "application/pdf";
        const pdfDoc = await PDFDocument.create();
        const page = pdfDoc.addPage([595.28, 841.89]);
        const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
        const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

        let y = 790;
        page.drawText("SURE SAVINGS — Official Financial Statement", { x: 48, y, size: 16, font: bold, color: rgb(0.12, 0.14, 0.11) });
        y -= 20;
        page.drawText(`Customer ID: ${auth.customer.customerCode}  |  Environment: ${env}  |  Generated: ${generatedAt}`, {
          x: 48,
          y,
          size: 9,
          font,
          color: rgb(0.35, 0.37, 0.35),
        });
        y -= 18;
        page.drawText("Notice: Self-reported savings and simulated sandbox entries are distinct from regulated bank custody.", {
          x: 48,
          y,
          size: 8.5,
          font,
          color: rgb(0.28, 0.34, 0.2),
        });
        y -= 28;

        const rows = [
          ["Planned Allocation (Planning Only)", formatInrPaise(sixBalances.plannedAllocationPaise)],
          ["Self-Reported Savings (Non-Custodial)", formatInrPaise(sixBalances.selfReportedSavingsPaise)],
          ["Pending Deposit (Awaiting Confirmation)", formatInrPaise(sixBalances.pendingDepositPaise)],
          ["Verified Deposited Balance", formatInrPaise(sixBalances.verifiedDepositedBalancePaise)],
          ["Available Emergency Balance", formatInrPaise(sixBalances.availableEmergencyBalancePaise)],
          ["Locked Commitment Balance", formatInrPaise(sixBalances.lockedCommitmentBalancePaise)],
        ];
        page.drawText("Six-Balance Taxonomy", { x: 48, y, size: 12, font: bold });
        y -= 18;
        for (const [label, amt] of rows) {
          page.drawText(label, { x: 52, y, size: 10, font });
          page.drawText(amt.replace("₹", "INR "), { x: 380, y, size: 10, font: bold });
          y -= 16;
        }
        y -= 18;
        page.drawText("Recent Ledger Journals & Receivables", { x: 48, y, size: 12, font: bold });
        y -= 16;
        for (const j of journals.rows.slice(0, 10)) {
          page.drawText(`${j.journal_reference} | ${j.book_type} | ${j.journal_type}`, { x: 52, y, size: 9, font });
          y -= 14;
        }
        const pdfBytes = await pdfDoc.save();
        buffer = Buffer.from(pdfBytes);
      }

      const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
      const ins = await tx.query<Record<string, unknown>>(
        `INSERT INTO report_exports (user_id, format, section, status, file_name, mime_type, content_base64, expires_at)
         VALUES ($1,$2,$3,'READY',$4,$5,$6,$7)
         RETURNING id, format, section, status, file_name, mime_type, created_at::TEXT`,
        [
          auth.customer.userId,
          input.format,
          input.section,
          fileName,
          mimeType,
          buffer.toString("base64"),
          expiresAt,
        ],
      );

      return {
        ...ins.rows[0],
        downloadUrl: `/api/v1/reports/exports/${ins.rows[0].id}/download`,
      };
    });

    return apiSuccess(generated, 201);
  } catch (err) {
    return handleRouteError(err);
  }
}
