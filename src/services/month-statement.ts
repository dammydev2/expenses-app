/**
 * A month's expenses as a printable statement: the data model, the Excel workbook and
 * the PDF's HTML (pure, unit-tested). Loading from the database and sharing the files
 * live in month-export.ts.
 */
import type { MonthClosure } from '@/db/repos/months';
import type { CategoryTotal } from '@/db/repos/reports';
import type { ExpenseWithCategory } from '@/db/types';
import { daysElapsed, formatShare } from '@/utils/chart-math';
import { currentMonth, formatLongDate, formatMonthLabel, toISODate, type YearMonth } from '@/utils/dates';
import { currencySymbol, DEFAULT_CURRENCY, formatCents } from '@/utils/money';
import { excelDate, type Cell, type Workbook } from '@/utils/xlsx';

export type StatementExpense = {
  spentOn: string;
  categoryName: string;
  categoryColor: string;
  note: string | null;
  amountCents: number;
};

export type StatementCategory = {
  name: string;
  color: string;
  count: number;
  totalCents: number;
  share: number; // 0..1
};

export type MonthStatement = {
  month: YearMonth;
  label: string; // "October 2026"
  currency: string;
  status: string; // "Closed on Mon, 2 Nov 2026"
  generatedOn: string; // "Sun, 29 Nov 2026"
  totalCents: number;
  count: number;
  dailyAverageCents: number;
  expenses: StatementExpense[]; // oldest first
  categories: StatementCategory[]; // largest first
};

function statusText(month: YearMonth, closure: MonthClosure | null, now: Date): string {
  const closedOn = closure ? formatLongDate(toISODate(new Date(closure.closedAt))) : '';
  if (closure?.isLocked) return `Closed on ${closedOn}`;
  if (closure) return `Reopened after closing on ${closedOn}`;
  if (month >= currentMonth(now)) return `Month in progress, figures up to ${formatLongDate(toISODate(now))}`;
  return 'Not closed yet';
}

export function buildMonthStatement(
  month: YearMonth,
  expenses: readonly ExpenseWithCategory[],
  categoryTotals: readonly CategoryTotal[],
  closure: MonthClosure | null,
  now = new Date(),
): MonthStatement {
  const totalCents = categoryTotals.reduce((sum, c) => sum + c.totalCents, 0);
  const elapsed = Math.max(1, daysElapsed(month, now));
  return {
    month,
    label: formatMonthLabel(month),
    currency: expenses[0]?.currency ?? DEFAULT_CURRENCY,
    status: statusText(month, closure, now),
    generatedOn: formatLongDate(toISODate(now)),
    totalCents,
    count: expenses.length,
    dailyAverageCents: Math.round(totalCents / elapsed),
    expenses: [...expenses]
      .sort((a, b) => a.spentOn.localeCompare(b.spentOn) || a.createdAt.localeCompare(b.createdAt))
      .map((e) => ({
        spentOn: e.spentOn,
        categoryName: e.categoryName,
        categoryColor: e.categoryColor,
        note: e.note,
        amountCents: e.amountCents,
      })),
    categories: categoryTotals.map((c) => ({
      name: c.name,
      color: c.color,
      count: c.count,
      totalCents: c.totalCents,
      share: totalCents > 0 ? c.totalCents / totalCents : 0,
    })),
  };
}

export const statementFileName = (month: YearMonth, extension: 'xlsx' | 'pdf') =>
  `expenses-${month}.${extension}`;

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

function summaryLine(s: MonthStatement): string {
  return `Total ${formatCents(s.totalCents, s.currency)} · ${plural(s.count, 'expense')} · ${s.status}`;
}

// ---------------------------------------------------------------------------
// Excel
// ---------------------------------------------------------------------------

const money = (cents: number): Cell => ({ value: cents / 100, style: 'money' });

/** Two sheets: every expense (filterable), and totals by category. Totals are formulas. */
export function buildMonthWorkbook(s: MonthStatement): Workbook {
  const HEADER_ROW = 4;
  const first = HEADER_ROW + 1;
  const last = HEADER_ROW + s.expenses.length;

  const expenseRows: Cell[][] = [
    [{ value: `Expenses · ${s.label}`, style: 'title' }],
    [{ value: summaryLine(s), style: 'subtitle' }],
    [],
    [
      { value: 'Date', style: 'header' },
      { value: 'Category', style: 'header' },
      { value: 'Note', style: 'header' },
      { value: 'Amount', style: 'headerRight' },
    ],
    ...s.expenses.map((e): Cell[] => [
      { value: excelDate(e.spentOn), style: 'date' },
      e.categoryName,
      { value: e.note ?? '', style: 'wrap' },
      money(e.amountCents),
    ]),
    [
      { value: 'Total', style: 'bold' },
      { value: '', style: 'bold' },
      { value: '', style: 'bold' },
      { value: s.totalCents / 100, style: 'moneyBold', formula: `SUM(D${first}:D${last})` },
    ],
  ];

  const catFirst = HEADER_ROW + 1;
  const catLast = HEADER_ROW + s.categories.length;
  const catTotalRow = catLast + 1;
  const categoryRows: Cell[][] = [
    [{ value: `By category · ${s.label}`, style: 'title' }],
    [{ value: summaryLine(s), style: 'subtitle' }],
    [],
    [
      { value: 'Category', style: 'header' },
      { value: 'Expenses', style: 'headerRight' },
      { value: 'Amount', style: 'headerRight' },
      { value: 'Share', style: 'headerRight' },
    ],
    ...s.categories.map((c, i): Cell[] => [
      c.name,
      { value: c.count, style: 'integer' },
      money(c.totalCents),
      { value: c.share, style: 'percent', formula: `IF($C$${catTotalRow}=0,0,C${catFirst + i}/$C$${catTotalRow})` },
    ]),
    [
      { value: 'Total', style: 'bold' },
      { value: s.count, style: 'integerBold', formula: `SUM(B${catFirst}:B${catLast})` },
      { value: s.totalCents / 100, style: 'moneyBold', formula: `SUM(C${catFirst}:C${catLast})` },
      { value: s.totalCents > 0 ? 1 : 0, style: 'percentBold', formula: `SUM(D${catFirst}:D${catLast})` },
    ],
  ];

  const symbol = currencySymbol(s.currency).replace(/"/g, '');
  return {
    moneyFormat: `"${symbol}"#,##0.00;-"${symbol}"#,##0.00`,
    sheets: [
      {
        name: 'Expenses',
        columns: [18, 18, 44, 14],
        rows: expenseRows,
        freezeRows: HEADER_ROW,
        autoFilter: `A${HEADER_ROW}:D${last}`,
      },
      { name: 'By category', columns: [24, 12, 14, 10], rows: categoryRows, freezeRows: HEADER_ROW },
    ],
  };
}

// ---------------------------------------------------------------------------
// PDF (HTML rendered by expo-print)
// ---------------------------------------------------------------------------

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Only ever put a validated hex colour into the page's CSS. */
const safeColor = (color: string) => (/^#[0-9a-fA-F]{6}$/.test(color) ? color : '#898781');

const shortDate = (iso: string) =>
  new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short' }).format(
    new Date(`${iso}T12:00:00`),
  );

/** A4 page: header, KPIs, category table with share bars, then every expense. */
export function buildMonthHtml(s: MonthStatement): string {
  const fmt = (cents: number) => escapeHtml(formatCents(cents, s.currency));
  const top = s.categories[0];
  // Bars are scaled to the largest category, so the biggest one fills the column.
  const maxShare = Math.max(...s.categories.map((c) => c.share), 0);
  const barWidth = (share: number) => (maxShare > 0 ? ((share / maxShare) * 100).toFixed(1) : '0');

  const categoryRows = s.categories
    .map(
      (c) => `
      <tr>
        <td><span class="dot" style="background:${safeColor(c.color)}"></span>${escapeHtml(c.name)}</td>
        <td class="num">${c.count}</td>
        <td class="bar"><span style="width:${barWidth(c.share)}%;background:${safeColor(c.color)}"></span></td>
        <td class="num">${escapeHtml(formatShare(c.share))}</td>
        <td class="num">${fmt(c.totalCents)}</td>
      </tr>`,
    )
    .join('');

  const expenseRows = s.expenses
    .map(
      (e) => `
      <tr>
        <td class="date">${escapeHtml(shortDate(e.spentOn))}</td>
        <td><span class="dot" style="background:${safeColor(e.categoryColor)}"></span>${escapeHtml(e.categoryName)}</td>
        <td class="note">${escapeHtml(e.note ?? '')}</td>
        <td class="num">${fmt(e.amountCents)}</td>
      </tr>`,
    )
    .join('');

  return `<!doctype html>
<html><head><meta charset="utf-8">
<title>Expenses ${escapeHtml(s.label)}</title>
<style>
  @page { size: A4; margin: 16mm 14mm; }
  * { box-sizing: border-box; }
  body { font-family: -apple-system, Roboto, "Helvetica Neue", Arial, sans-serif; color: #1c1d21; font-size: 10.5pt; margin: 0; }
  h1 { font-size: 20pt; margin: 0 0 2pt; }
  h2 { font-size: 12pt; margin: 18pt 0 6pt; }
  .muted { color: #60646c; }
  .kpis { display: flex; gap: 8pt; margin-top: 12pt; }
  .kpi { flex: 1; background: #f0f0f3; border-radius: 6pt; padding: 8pt 10pt; }
  .kpi .label { font-size: 8.5pt; color: #60646c; text-transform: uppercase; letter-spacing: .04em; }
  .kpi .value { font-size: 14pt; font-weight: 700; margin-top: 2pt; }
  table { width: 100%; border-collapse: collapse; }
  thead { display: table-header-group; }
  tr { page-break-inside: avoid; }
  th { text-align: left; font-size: 8.5pt; color: #60646c; text-transform: uppercase; letter-spacing: .04em;
       border-bottom: 1.5pt solid #1c1d21; padding: 4pt 6pt; }
  td { padding: 5pt 6pt; border-bottom: .5pt solid #e0e1e6; vertical-align: top; }
  tbody tr:nth-child(even) td { background: #f8f8fa; }
  .num { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
  th.num { text-align: right; }
  .date { white-space: nowrap; }
  .note { color: #3a3c42; word-break: break-word; white-space: pre-line; }
  .dot { display: inline-block; width: 7pt; height: 7pt; border-radius: 50%; margin-right: 5pt; vertical-align: baseline; }
  .bar { width: 30%; }
  .bar span { display: block; height: 6pt; border-radius: 3pt; min-width: 1pt; }
  /* A plain last row, not <tfoot>: Chrome repeats tfoot on every page, which would print
     the month's total at the bottom of page 1 while the list continues. */
  tr.total td { font-weight: 700; border-top: 1.5pt solid #1c1d21; border-bottom: none; background: none !important; }
  footer { margin-top: 18pt; font-size: 8.5pt; color: #8b8d98; }
</style></head>
<body>
  <h1>Expenses · ${escapeHtml(s.label)}</h1>
  <div class="muted">${escapeHtml(s.status)}</div>

  <div class="kpis">
    <div class="kpi"><div class="label">Total spent</div><div class="value">${fmt(s.totalCents)}</div></div>
    <div class="kpi"><div class="label">Expenses</div><div class="value">${s.count}</div></div>
    <div class="kpi"><div class="label">Per day</div><div class="value">${fmt(s.dailyAverageCents)}</div></div>
    <div class="kpi"><div class="label">Top category</div><div class="value">${top ? escapeHtml(top.name) : '–'}</div></div>
  </div>

  <h2>By category</h2>
  <table>
    <thead><tr><th>Category</th><th class="num">Items</th><th></th><th class="num">Share</th><th class="num">Amount</th></tr></thead>
    <tbody>${categoryRows}
      <tr class="total"><td>Total</td><td class="num">${s.count}</td><td></td><td class="num">100%</td><td class="num">${fmt(s.totalCents)}</td></tr>
    </tbody>
  </table>

  <h2>All expenses</h2>
  <table>
    <thead><tr><th>Date</th><th>Category</th><th>Note</th><th class="num">Amount</th></tr></thead>
    <tbody>${expenseRows}
      <tr class="total"><td colspan="3">Total</td><td class="num">${fmt(s.totalCents)}</td></tr>
    </tbody>
  </table>

  <footer>Exported from Expense Tracker on ${escapeHtml(s.generatedOn)}.</footer>
</body></html>`;
}
