import { NextRequest, NextResponse } from "next/server";
import { PDFDocument, StandardFonts, rgb, type PDFPage } from "pdf-lib";
import { apiError } from "@/contracts/api";
import { withUserContext } from "@/infrastructure/db/client";
import { handleRouteError, requireCustomer } from "@/infrastructure/http/routeHelpers";
import { formatInrPaise } from "@/domain/money/money";

function safePdfText(value: string | null | undefined, maxLen = 84): string {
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

function wrapText(text: string, maxChars: number): string[] {
  const safe = safePdfText(text, 400);
  if (!safe) return ["-"];
  const words = safe.split(" ");
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxChars) {
      current += ` ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function formatIst(iso: string | null | undefined): string {
  if (!iso) return "-";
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

export async function GET(req: NextRequest) {
  try {
    const auth = await requireCustomer();
    if (!auth.ok) return auth.response;

    const withdrawalId = req.nextUrl.searchParams.get("withdrawalId")?.trim() || null;
    const pocketId = req.nextUrl.searchParams.get("pocketId")?.trim() || null;

    const uuidRx = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (withdrawalId && !uuidRx.test(withdrawalId)) {
      return apiError("INVALID_REQUEST", "Invalid withdrawalId parameter.");
    }
    if (pocketId && !uuidRx.test(pocketId)) {
      return apiError("INVALID_REQUEST", "Invalid pocketId parameter.");
    }

    const dbData = await withUserContext(auth.customer.userId, async (tx) => {
      const profRes = await tx.query<{ full_legal_name: string }>(
        `SELECT full_legal_name FROM user_profiles WHERE user_id = $1 LIMIT 1`,
        [auth.customer.userId],
      );
      const holderName = profRes.rows[0]?.full_legal_name ?? auth.customer.customerCode;

      if (withdrawalId) {
        const wRes = await tx.query<{
          id: string;
          request_reference: string;
          emergency_pocket_id: string | null;
          requested_amount_paise: string;
          reason: string;
          status: string;
          is_early_emergency_request: boolean;
          rejection_reason: string | null;
          provider_release_reference: string | null;
          submitted_at: string;
          completed_at: string | null;
          pocket_name: string | null;
          lock_period_days: number | null;
          maturity_date: string | null;
          locked_at: string | null;
          pocket_description: string | null;
          withdrawn_amount_paise: string | null;
          funded_paise: string | null;
        }>(
          `SELECT wr.id, wr.request_reference, wr.emergency_pocket_id,
                  wr.requested_amount_paise::TEXT, wr.reason, wr.status::TEXT,
                  COALESCE(wr.is_early_emergency_request, FALSE) AS is_early_emergency_request,
                  wr.rejection_reason, wr.provider_release_reference,
                  wr.submitted_at::TEXT, wr.completed_at::TEXT,
                  ep.pocket_name, ep.lock_period_days, ep.maturity_date::TEXT,
                  ep.locked_at::TEXT, ep.description AS pocket_description,
                  ep.withdrawn_amount_paise::TEXT,
                  COALESCE((
                    SELECT SUM(lp.amount_paise)
                    FROM ledger_journal_entries lje
                    JOIN ledger_postings lp ON lp.journal_entry_id = lje.id
                    JOIN ledger_accounts la ON la.id = lp.account_id
                    WHERE lje.owner_user_id = wr.user_id
                      AND lje.source_type = 'EMERGENCY_POCKET'
                      AND lje.source_reference = ep.id::TEXT
                      AND lje.status = 'POSTED'
                      AND la.account_code = '2002-EMERGENCY-RESERVE'
                      AND lp.side = 'CREDIT'
                  ), 0)::TEXT AS funded_paise
           FROM withdrawal_requests wr
           LEFT JOIN emergency_pockets ep ON ep.id = wr.emergency_pocket_id
           WHERE wr.id = $1 AND wr.user_id = $2 AND wr.emergency_pocket_id IS NOT NULL`,
          [withdrawalId, auth.customer.userId],
        );
        if (wRes.rows.length === 0) return null;

        const approvalsRes = await tx.query<{
          approval_stage: number;
          decision: string;
          review_notes: string | null;
          decided_at: string;
          admin_code: string;
        }>(
          `SELECT wa.approval_stage, wa.decision::TEXT, wa.review_notes,
                  wa.decided_at::TEXT,
                  COALESCE(aa.admin_code, wa.admin_code_snapshot, 'ADMIN') AS admin_code
           FROM withdrawal_approvals wa
           LEFT JOIN admin_accounts aa ON aa.id = wa.admin_account_id
           WHERE wa.withdrawal_request_id = $1
           ORDER BY wa.decided_at ASC`,
          [withdrawalId],
        );

        return {
          mode: "WITHDRAWAL" as const,
          holderName,
          withdrawal: wRes.rows[0],
          approvals: approvalsRes.rows,
        };
      }

      const pocketsRes = await tx.query<{
        id: string;
        pocket_name: string;
        description: string | null;
        lock_period_days: number;
        maturity_date: string | null;
        locked_at: string | null;
        created_at: string;
        withdrawn_amount_paise: string;
        funded_paise: string;
      }>(
        `SELECT ep.id, ep.pocket_name, ep.description,
                COALESCE(ep.lock_period_days, 0) AS lock_period_days,
                ep.maturity_date::TEXT, ep.locked_at::TEXT, ep.created_at::TEXT,
                COALESCE(ep.withdrawn_amount_paise, 0)::TEXT AS withdrawn_amount_paise,
                COALESCE((
                  SELECT SUM(lp.amount_paise)
                  FROM ledger_journal_entries lje
                  JOIN ledger_postings lp ON lp.journal_entry_id = lje.id
                  JOIN ledger_accounts la ON la.id = lp.account_id
                  WHERE lje.owner_user_id = ep.user_id
                    AND lje.source_type = 'EMERGENCY_POCKET'
                    AND lje.source_reference = ep.id::TEXT
                    AND lje.status = 'POSTED'
                    AND la.account_code = '2002-EMERGENCY-RESERVE'
                    AND lp.side = 'CREDIT'
                ), 0)::TEXT AS funded_paise
         FROM emergency_pockets ep
         WHERE ep.user_id = $1
           ${pocketId ? "AND ep.id = $2" : ""}
         ORDER BY ep.created_at DESC`,
        pocketId ? [auth.customer.userId, pocketId] : [auth.customer.userId],
      );
      if (pocketId && pocketsRes.rows.length === 0) return null;

      const wRes = await tx.query<{
        id: string;
        request_reference: string;
        emergency_pocket_id: string | null;
        pocket_name: string | null;
        requested_amount_paise: string;
        reason: string;
        status: string;
        is_early_emergency_request: boolean;
        rejection_reason: string | null;
        submitted_at: string;
        completed_at: string | null;
        approvals_json: Array<{
          adminCode: string;
          decision: string;
          notes: string | null;
          decidedAt: string;
        }> | null;
      }>(
        `SELECT wr.id, wr.request_reference, wr.emergency_pocket_id,
                ep.pocket_name, wr.requested_amount_paise::TEXT, wr.reason, wr.status::TEXT,
                COALESCE(wr.is_early_emergency_request, FALSE) AS is_early_emergency_request,
                wr.rejection_reason, wr.submitted_at::TEXT, wr.completed_at::TEXT,
                (SELECT json_agg(json_build_object(
                   'adminCode', COALESCE(aa.admin_code, wa.admin_code_snapshot, 'ADMIN'),
                   'decision', wa.decision,
                   'notes', wa.review_notes,
                   'decidedAt', wa.decided_at
                 ) ORDER BY wa.decided_at ASC)
                 FROM withdrawal_approvals wa
                 LEFT JOIN admin_accounts aa ON aa.id = wa.admin_account_id
                 WHERE wa.withdrawal_request_id = wr.id) AS approvals_json
         FROM withdrawal_requests wr
         LEFT JOIN emergency_pockets ep ON ep.id = wr.emergency_pocket_id
         WHERE wr.user_id = $1 AND wr.emergency_pocket_id IS NOT NULL
           ${pocketId ? "AND wr.emergency_pocket_id = $2" : ""}
         ORDER BY wr.submitted_at DESC`,
        pocketId ? [auth.customer.userId, pocketId] : [auth.customer.userId],
      );

      return {
        mode: pocketId ? ("DEPOSIT" as const) : ("SUMMARY" as const),
        holderName,
        pockets: pocketsRes.rows,
        withdrawals: wRes.rows,
      };
    });

    if (!dbData) {
      return apiError("RESOURCE_NOT_FOUND", "Emergency payslip record not found.");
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
    const redInk = rgb(0.55, 0.16, 0.16);
    const redLight = rgb(0.99, 0.94, 0.94);

    const pages: PDFPage[] = [];
    let page = pdfDoc.addPage([PAGE_W, PAGE_H]);
    pages.push(page);
    let y = PAGE_H - 44;

    const ensureSpace = (needed: number, title: string) => {
      if (y - needed < BOTTOM_LIMIT) {
        page = pdfDoc.addPage([PAGE_W, PAGE_H]);
        pages.push(page);
        y = PAGE_H - 48;
        page.drawText(safePdfText(title), { x: MARGIN, y, size: 10, font: bold, color: olive });
        y -= 22;
      }
    };

    const drawBanner = (subtitle: string, badge: string, badgeWarn = false) => {
      page.drawRectangle({
        x: 0,
        y: PAGE_H - 76,
        width: PAGE_W,
        height: 76,
        color: rgb(0.16, 0.19, 0.13),
      });
      page.drawText("SURE SAVINGS", {
        x: MARGIN,
        y: PAGE_H - 34,
        size: 18,
        font: bold,
        color: rgb(0.93, 0.93, 0.82),
      });
      page.drawText(safePdfText(subtitle, 64), {
        x: MARGIN,
        y: PAGE_H - 54,
        size: 10,
        font,
        color: rgb(0.82, 0.87, 0.72),
      });
      page.drawRectangle({
        x: PAGE_W - MARGIN - 160,
        y: PAGE_H - 52,
        width: 160,
        height: 24,
        color: badgeWarn ? rgb(0.75, 0.27, 0.27) : rgb(0.6, 0.68, 0.42),
      });
      page.drawText(safePdfText(badge, 24), {
        x: PAGE_W - MARGIN - 150,
        y: PAGE_H - 43,
        size: 8.5,
        font: bold,
        color: badgeWarn ? rgb(1, 1, 1) : rgb(0.08, 0.1, 0.06),
      });
      y = PAGE_H - 102;
    };

    const drawRow = (label: string, value: string, highlight = false) => {
      const lines = wrapText(value, 56);
      const rowH = Math.max(20, lines.length * 13 + 8);
      ensureSpace(rowH + 6, "Emergency Fund Payslip (cont.)");
      if (highlight) {
        page.drawRectangle({
          x: MARGIN,
          y: y - rowH + 8,
          width: CONTENT_W,
          height: rowH,
          color: oliveLight,
        });
      }
      page.drawText(safePdfText(label, 30), {
        x: MARGIN + 10,
        y: y - 4,
        size: 8.5,
        font: bold,
        color: mutedInk,
      });
      lines.forEach((ln, i) => {
        page.drawText(ln, {
          x: MARGIN + 185,
          y: y - 4 - i * 13,
          size: 9,
          font: highlight ? bold : font,
          color: highlight ? olive : darkInk,
        });
      });
      page.drawLine({
        start: { x: MARGIN, y: y - rowH + 8 },
        end: { x: MARGIN + CONTENT_W, y: y - rowH + 8 },
        thickness: 0.4,
        color: borderGray,
      });
      y -= rowH;
    };

    const generatedIst = formatIst(new Date().toISOString());
    let fileName = `sure-savings-emergency-payslip-${new Date().toISOString().slice(0, 10)}.pdf`;

    if (dbData.mode === "WITHDRAWAL") {
      const w = dbData.withdrawal;
      const isRejected = w.status === "REJECTED";
      const badgeLabel =
        w.status === "UNDER_REVIEW"
          ? "PENDING ADMIN"
          : w.status === "APPROVED"
            ? "ADMIN APPROVED"
            : w.status;

      fileName = `sure-savings-payslip-${safePdfText(w.request_reference, 30).replace(/[^a-zA-Z0-9-]/g, "")}.pdf`;
      drawBanner(
        w.is_early_emergency_request
          ? "Emergency Fund Early Withdrawal Payslip"
          : "Emergency Fund Matured Withdrawal Payslip",
        badgeLabel,
        isRejected,
      );

      // Payslip Details Box
      page.drawText("1. Account & Withdrawal Details", {
        x: MARGIN,
        y,
        size: 11,
        font: bold,
        color: darkInk,
      });
      y -= 18;

      drawRow("Payslip Reference", w.request_reference, true);
      drawRow("Account Holder", `${dbData.holderName} (${auth.customer.customerCode})`);
      drawRow("Generated (IST)", generatedIst);
      drawRow(
        "Withdrawal Type",
        w.is_early_emergency_request
          ? "Before Maturity (Admin Approval Required)"
          : "After Maturity (Direct Withdrawal)",
      );
      drawRow("Deposit Purpose", w.pocket_name ?? "Emergency Deposit");
      drawRow("Original Deposit Amount", pdfInr(w.funded_paise ?? "0"));
      drawRow(
        "Deposit Date / Lock Period",
        `${formatIst(w.locked_at)}  |  ${w.lock_period_days ?? 0} days (Maturity: ${w.maturity_date ?? "None"})`,
      );
      drawRow("Withdrawal Amount", pdfInr(w.requested_amount_paise), true);
      drawRow("Why User Withdrew", w.reason);
      drawRow("Submitted Date (IST)", formatIst(w.submitted_at));
      drawRow("Current Status", w.status);
      if (w.completed_at) drawRow("Completed Date (IST)", formatIst(w.completed_at));
      if (w.provider_release_reference) drawRow("Release Reference", w.provider_release_reference);

      y -= 20;
      ensureSpace(90, "2. Admin Verification & Decision");
      page.drawText("2. Admin Verification & Approval Decision", {
        x: MARGIN,
        y,
        size: 11,
        font: bold,
        color: darkInk,
      });
      y -= 18;

      if (!w.is_early_emergency_request) {
        page.drawRectangle({
          x: MARGIN,
          y: y - 34,
          width: CONTENT_W,
          height: 40,
          color: oliveLight,
          borderColor: borderGray,
          borderWidth: 0.75,
        });
        page.drawText("No admin approval required: deposit had already reached its maturity date.", {
          x: MARGIN + 12,
          y: y - 16,
          size: 9,
          font: bold,
          color: olive,
        });
        y -= 50;
      } else if (dbData.approvals.length === 0) {
        page.drawRectangle({
          x: MARGIN,
          y: y - 38,
          width: CONTENT_W,
          height: 44,
          color: rgb(0.98, 0.97, 0.91),
          borderColor: borderGray,
          borderWidth: 0.75,
        });
        page.drawText("Pending review in Admin Portal. No administrator decision recorded yet.", {
          x: MARGIN + 12,
          y: y - 14,
          size: 9,
          font: bold,
          color: darkInk,
        });
        page.drawText("Once an admin verifies and approves or rejects, re-download this payslip for the updated record.", {
          x: MARGIN + 12,
          y: y - 28,
          size: 8,
          font,
          color: mutedInk,
        });
        y -= 56;
      } else {
        for (const app of dbData.approvals) {
          const isAppRej = app.decision === "REJECTED";
          const noteLines = wrapText(app.review_notes || w.rejection_reason || "No note provided.", 70);
          const boxH = 38 + noteLines.length * 13;
          ensureSpace(boxH + 10, "2. Admin Verification & Approval Decision (cont.)");
          page.drawRectangle({
            x: MARGIN,
            y: y - boxH + 10,
            width: CONTENT_W,
            height: boxH,
            color: isAppRej ? redLight : oliveLight,
            borderColor: isAppRej ? redInk : olive,
            borderWidth: 0.75,
          });
          page.drawText(
            `Decision: ${app.decision}   |   Admin: ${safePdfText(app.admin_code, 20)}   |   Date: ${formatIst(app.decided_at)}`,
            {
              x: MARGIN + 12,
              y: y - 8,
              size: 8.5,
              font: bold,
              color: isAppRej ? redInk : olive,
            },
          );
          page.drawText(
            isAppRej ? "Why Admin Rejected:" : "Why Admin Approved:",
            { x: MARGIN + 12, y: y - 24, size: 8, font: bold, color: darkInk },
          );
          noteLines.forEach((ln, idx) => {
            page.drawText(ln, {
              x: MARGIN + 12,
              y: y - 37 - idx * 13,
              size: 8.5,
              font,
              color: darkInk,
            });
          });
          y -= boxH + 12;
        }
      }
    } else {
      const istToday = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
      const title =
        dbData.mode === "DEPOSIT"
          ? "Emergency Fund Deposit Payslip"
          : "Emergency Fund Consolidated Payslip Statement";
      const singlePocket = dbData.mode === "DEPOSIT" ? dbData.pockets[0] : null;
      if (singlePocket) {
        const slug = safePdfText(singlePocket.pocket_name, 28)
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-");
        fileName = `sure-savings-deposit-${slug || "emergency"}.pdf`;
      }

      drawBanner(title, dbData.mode === "DEPOSIT" ? "DEPOSIT RECEIPT" : "FULL STATEMENT");

      drawRow("Account Holder", `${dbData.holderName} (${auth.customer.customerCode})`, true);
      drawRow("Generated (IST)", generatedIst);

      y -= 16;
      page.drawText("1. Emergency Deposits (Purpose, Amount & Lock Period)", {
        x: MARGIN,
        y,
        size: 11,
        font: bold,
        color: darkInk,
      });
      y -= 18;

      if (dbData.pockets.length === 0) {
        drawRow("Deposits", "No emergency deposits recorded yet.");
      } else {
        for (const p of dbData.pockets) {
          const funded = BigInt(p.funded_paise || "0");
          const withdrawn = BigInt(p.withdrawn_amount_paise || "0");
          const rem = funded > withdrawn ? funded - withdrawn : 0n;
          const isMatured = !p.maturity_date || p.lock_period_days <= 0 || istToday >= p.maturity_date;
          const status = rem === 0n && funded > 0n ? "WITHDRAWN" : isMatured ? "MATURED" : "LOCKED";

          ensureSpace(110, "1. Emergency Deposits (cont.)");
          drawRow("Purpose", `${p.pocket_name}  [${status}]`, true);
          drawRow("Deposited Amount", pdfInr(funded));
          drawRow("Withdrawn / Remaining", `${pdfInr(withdrawn)}  /  ${pdfInr(rem)}`);
          drawRow(
            "Deposit Date / Maturity",
            `${formatIst(p.locked_at || p.created_at)}  |  ${p.lock_period_days}d lock (Maturity: ${p.maturity_date ?? "None"})`,
          );
          if (p.description) drawRow("Deposit Note", p.description);
          y -= 10;
        }
      }

      y -= 10;
      ensureSpace(64, "2. Withdrawals & Admin Approval Decisions");
      page.drawText("2. Withdrawals & Admin Approval Decisions", {
        x: MARGIN,
        y,
        size: 11,
        font: bold,
        color: darkInk,
      });
      y -= 18;

      if (dbData.withdrawals.length === 0) {
        drawRow("Withdrawals", "No withdrawal requests recorded for this deposit.");
      } else {
        for (const w of dbData.withdrawals) {
          ensureSpace(115, "2. Withdrawals & Admin Approval Decisions (cont.)");
          const adminDecisionText = !w.is_early_emergency_request
            ? "Direct withdrawal after maturity (no admin approval required)."
            : w.approvals_json && w.approvals_json.length > 0
              ? w.approvals_json
                  .map(
                    (a) =>
                      `${a.decision} by ${a.adminCode} (${formatIst(a.decidedAt)}): ${a.notes || w.rejection_reason || "-"}`,
                  )
                  .join(" | ")
              : "Pending Admin Portal review.";

          drawRow(
            `${w.request_reference} [${w.status}]`,
            `${pdfInr(w.requested_amount_paise)}  |  ${w.pocket_name ?? "Emergency Deposit"}`,
            true,
          );
          drawRow("Type / Date", `${w.is_early_emergency_request ? "Before Maturity" : "After Maturity"}  |  ${formatIst(w.submitted_at)}`);
          drawRow("Why Withdrawn", w.reason);
          drawRow("Admin Decision & Reason", adminDecisionText);
          y -= 8;
        }
      }
    }

    // Footer on every page
    const totalPages = pages.length;
    pages.forEach((p, idx) => {
      p.drawLine({
        start: { x: MARGIN, y: 38 },
        end: { x: PAGE_W - MARGIN, y: 38 },
        thickness: 0.5,
        color: borderGray,
      });
      p.drawText(
        "Keep this PDF payslip for future reference. Self-reported / sandbox entries differ from regulated bank custody.",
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
