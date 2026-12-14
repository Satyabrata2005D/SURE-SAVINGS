import { apiSuccess } from "@/contracts/api";
import { withUserContext } from "@/infrastructure/db/client";
import { requireCustomer } from "@/infrastructure/http/routeHelpers";
import { computeAndSnapshotSixBalances } from "@/infrastructure/ledger/ledgerService";
import { getCurrentEnvironmentMode } from "@/integrations/financial-provider";

export async function GET() {
  const auth = await requireCustomer();
  if (!auth.ok) return auth.response;

  const data = await withUserContext(auth.customer.userId, async (tx) => {
    const sixBalances = await computeAndSnapshotSixBalances(tx, auth.customer.userId, false);

    const journals = await tx.query<{
      id: string;
      journal_reference: string;
      journal_type: string;
      source_type: string;
      source_reference: string;
      status: string;
      description: string | null;
      transaction_at: string;
      posted_at: string | null;
      book_type: string;
      environment: string;
    }>(
      `SELECT lje.id, lje.journal_reference, lje.journal_type, lje.source_type,
              lje.source_reference, lje.status::TEXT, lje.description,
              lje.transaction_at::TEXT, lje.posted_at::TEXT, lb.book_type::TEXT, lb.environment::TEXT
       FROM ledger_journal_entries lje
       JOIN ledger_books lb ON lb.id = lje.ledger_book_id
       WHERE lje.owner_user_id = $1
       ORDER BY lje.transaction_at DESC
       LIMIT 60`,
      [auth.customer.userId],
    );

    const postings = await tx.query<{
      journal_entry_id: string;
      line_number: number;
      side: string;
      amount_paise: string;
      account_code: string;
      account_name: string;
    }>(
      `SELECT lp.journal_entry_id, lp.line_number, lp.side::TEXT, lp.amount_paise::TEXT,
              la.account_code, la.account_name
       FROM ledger_postings lp
       JOIN ledger_journal_entries lje ON lje.id = lp.journal_entry_id
       JOIN ledger_accounts la ON la.id = lp.account_id
       WHERE lje.owner_user_id = $1
       ORDER BY lp.line_number ASC`,
      [auth.customer.userId],
    );

    const postingsByJournal = new Map<string, typeof postings.rows>();
    for (const p of postings.rows) {
      const arr = postingsByJournal.get(p.journal_entry_id) ?? [];
      arr.push(p);
      postingsByJournal.set(p.journal_entry_id, arr);
    }

    return {
      environment: getCurrentEnvironmentMode(),
      sixBalances,
      journals: journals.rows.map((j) => ({
        ...j,
        postings: postingsByJournal.get(j.id) ?? [],
      })),
    };
  });

  return apiSuccess(data);
}
