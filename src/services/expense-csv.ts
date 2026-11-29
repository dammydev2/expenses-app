/** CSV export of expenses, for Excel / Google Sheets (pure, unit-tested). */
import { toCsv } from '@/utils/csv';
import { centsToInputString } from '@/utils/money';

export type CsvExpenseRow = {
  spentOn: string;
  amountCents: number;
  currency: string;
  categoryName: string;
  note: string | null;
};

export const EXPENSE_CSV_HEADER = ['Date', 'Month', 'Category', 'Amount', 'Currency', 'Note'] as const;

/**
 * One row per expense. The amount is a plain decimal ("65.50", always a dot, no symbol)
 * so spreadsheets read it as a number in any locale's import dialog.
 * A UTF-8 byte-order mark is prepended so Excel shows "€" and accents correctly.
 */
export function buildExpensesCsv(rows: readonly CsvExpenseRow[]): string {
  return (
    '﻿' +
    toCsv(
      EXPENSE_CSV_HEADER,
      rows.map((r) => [
        r.spentOn,
        r.spentOn.slice(0, 7),
        r.categoryName,
        centsToInputString(r.amountCents),
        r.currency,
        r.note,
      ]),
    )
  );
}
