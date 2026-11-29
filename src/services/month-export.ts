/**
 * Export one month as an Excel workbook or a PDF, through the share sheet.
 * Content and layout are built in month-statement.ts (pure, tested).
 */
import { File } from 'expo-file-system';
import * as Print from 'expo-print';
import type { SQLiteDatabase } from 'expo-sqlite';

import { listExpensesForMonth } from '@/db/repos/expenses';
import { getMonthClosure } from '@/db/repos/months';
import { categoryTotalsForMonth } from '@/db/repos/reports';
import {
  buildMonthHtml,
  buildMonthStatement,
  buildMonthWorkbook,
  statementFileName,
  type MonthStatement,
} from '@/services/month-statement';
import { writeAndShare } from '@/services/share-file';
import { formatMonthLabel, type YearMonth } from '@/utils/dates';
import { buildXlsx } from '@/utils/xlsx';

export type MonthExportFormat = 'xlsx' | 'pdf';

// A4 at 72 points per inch.
const A4 = { width: 595, height: 842 };

async function loadStatement(db: SQLiteDatabase, month: YearMonth): Promise<MonthStatement> {
  const [expenses, categoryTotals, closure] = await Promise.all([
    listExpensesForMonth(db, month),
    categoryTotalsForMonth(db, month),
    getMonthClosure(db, month),
  ]);
  if (expenses.length === 0) {
    throw new Error(`There are no expenses in ${formatMonthLabel(month)} to export.`);
  }
  return buildMonthStatement(month, expenses, categoryTotals, closure);
}

/** Build the file and open the share sheet. Resolves when the share sheet closes. */
export async function shareMonthExport(
  db: SQLiteDatabase,
  month: YearMonth,
  format: MonthExportFormat,
): Promise<void> {
  const statement = await loadStatement(db, month);
  const name = statementFileName(month, format);
  const title = `Expenses ${statement.label}`;

  if (format === 'xlsx') {
    await writeAndShare(name, buildXlsx(buildMonthWorkbook(statement)), 'xlsx', title);
    return;
  }

  // expo-print saves the PDF under a random name in its own cache folder. We may not have
  // write access there (move() is rejected in Expo Go), so take the bytes as base64 and
  // write our own, readable-named copy instead of moving its file.
  const { uri, base64 } = await Print.printToFileAsync({
    html: buildMonthHtml(statement),
    ...A4,
    base64: true,
  });
  if (!base64) throw new Error('Could not create the PDF.');
  await writeAndShare(name, base64, 'pdf', title, 'base64');
  try {
    new File(uri).delete();
  } catch {
    // Not ours to delete; the system clears its cache folder.
  }
}
