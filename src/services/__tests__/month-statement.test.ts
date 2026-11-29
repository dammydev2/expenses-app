import type { MonthClosure } from '@/db/repos/months';
import type { CategoryTotal } from '@/db/repos/reports';
import type { ExpenseWithCategory } from '@/db/types';
import {
  buildMonthHtml,
  buildMonthStatement,
  buildMonthWorkbook,
  escapeHtml,
  statementFileName,
} from '@/services/month-statement';

const NOW = new Date(2026, 10, 29, 10, 0); // 29 Nov 2026

function expense(over: Partial<ExpenseWithCategory>): ExpenseWithCategory {
  return {
    id: 'x',
    amountCents: 1000,
    currency: 'EUR',
    categoryId: 'g',
    spentOn: '2026-10-01',
    note: null,
    createdAt: '2026-10-01T10:00:00.000Z',
    updatedAt: '2026-10-01T10:00:00.000Z',
    categoryName: 'Groceries',
    categoryIcon: 'cart',
    categoryColor: '#2a78d6',
    ...over,
  };
}

// Newest first, as listExpensesForMonth returns them.
const EXPENSES = [
  expense({ id: 'c', spentOn: '2026-10-20', amountCents: 4000, categoryId: 'f', categoryName: 'Fuel / Car', categoryColor: '#eb6834' }),
  expense({ id: 'b', spentOn: '2026-10-03', amountCents: 550, note: 'bread', createdAt: '2026-10-03T18:00:00.000Z' }),
  expense({ id: 'a', spentOn: '2026-10-03', amountCents: 6000, note: '<script>alert(1)</script>', createdAt: '2026-10-03T09:00:00.000Z' }),
];

const TOTALS: CategoryTotal[] = [
  { categoryId: 'g', name: 'Groceries', icon: 'cart', color: '#2a78d6', totalCents: 6550, count: 2 },
  { categoryId: 'f', name: 'Fuel / Car', icon: 'car', color: '#eb6834', totalCents: 4000, count: 1 },
];

const CLOSED: MonthClosure = { month: '2026-10', closedAt: '2026-11-02T09:00:00.000Z', totalCents: 10550, isLocked: true };

describe('buildMonthStatement', () => {
  const s = buildMonthStatement('2026-10', EXPENSES, TOTALS, CLOSED, NOW);

  it('totals the month and averages over its 31 days', () => {
    expect(s.totalCents).toBe(10550);
    expect(s.count).toBe(3);
    expect(s.dailyAverageCents).toBe(Math.round(10550 / 31));
    expect(s.label).toBe('October 2026');
  });

  it('lists expenses oldest first, same-day ones in the order they were added', () => {
    expect(s.expenses.map((e) => e.amountCents)).toEqual([6000, 550, 4000]);
  });

  it('computes category shares', () => {
    expect(s.categories.map((c) => [c.name, Math.round(c.share * 1000) / 10])).toEqual([
      ['Groceries', 62.1],
      ['Fuel / Car', 37.9],
    ]);
  });

  it('describes the month status', () => {
    expect(s.status).toMatch(/^Closed on /);
    expect(buildMonthStatement('2026-10', EXPENSES, TOTALS, null, NOW).status).toBe('Not closed yet');
    expect(buildMonthStatement('2026-10', EXPENSES, TOTALS, { ...CLOSED, isLocked: false }, NOW).status).toMatch(/^Reopened/);
    expect(buildMonthStatement('2026-11', EXPENSES, TOTALS, null, NOW).status).toMatch(/^Month in progress/);
  });

  it('averages a month in progress over the days so far', () => {
    expect(buildMonthStatement('2026-11', EXPENSES, TOTALS, null, NOW).dailyAverageCents).toBe(Math.round(10550 / 29));
  });
});

describe('buildMonthWorkbook', () => {
  const wb = buildMonthWorkbook(buildMonthStatement('2026-10', EXPENSES, TOTALS, CLOSED, NOW));
  const [expensesSheet, categorySheet] = wb.sheets;

  it('has an expenses sheet with a header on row 4 and a SUM total under the data', () => {
    expect(expensesSheet.name).toBe('Expenses');
    expect(expensesSheet.rows[3].map((c) => (c as { value: string }).value)).toEqual(['Date', 'Category', 'Note', 'Amount']);
    expect(expensesSheet.rows).toHaveLength(4 + 3 + 1);
    expect(expensesSheet.rows[7][3]).toEqual({ value: 105.5, style: 'moneyBold', formula: 'SUM(D5:D7)' });
    expect(expensesSheet.autoFilter).toBe('A4:D7');
    expect(expensesSheet.freezeRows).toBe(4);
  });

  it('stores amounts as numbers and dates as date serials', () => {
    expect(expensesSheet.rows[4][0]).toEqual({ value: 46298, style: 'date' });
    expect(expensesSheet.rows[4][3]).toEqual({ value: 60, style: 'money' });
  });

  it('has a category sheet whose shares and totals are formulas', () => {
    expect(categorySheet.rows[4][3]).toMatchObject({ style: 'percent', formula: 'IF($C$7=0,0,C5/$C$7)' });
    expect(categorySheet.rows[6][2]).toEqual({ value: 105.5, style: 'moneyBold', formula: 'SUM(C5:C6)' });
    expect(categorySheet.rows[6][1]).toMatchObject({ value: 3, formula: 'SUM(B5:B6)' });
  });

  it('uses the currency symbol in the money format', () => {
    expect(wb.moneyFormat).toBe('"€"#,##0.00;-"€"#,##0.00');
  });
});

describe('buildMonthHtml', () => {
  const html = buildMonthHtml(buildMonthStatement('2026-10', EXPENSES, TOTALS, CLOSED, NOW));

  it('escapes user text', () => {
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(escapeHtml(`"a" & 'b'`)).toBe('&quot;a&quot; &amp; &#39;b&#39;');
  });

  it('only puts valid hex colours into CSS', () => {
    const evil = buildMonthHtml(
      buildMonthStatement('2026-10', [expense({ categoryColor: 'red;background:url(x)' })], [
        { ...TOTALS[0], color: '#fff;}' },
      ], null, NOW),
    );
    expect(evil).not.toContain('url(x)');
    expect(evil).not.toContain('#fff;}');
    expect(evil).toContain('background:#898781');
  });

  it('is an A4 page with the totals and every expense', () => {
    expect(html).toContain('size: A4');
    expect(html).toContain('Expenses · October 2026');
    expect(html.match(/<td class="note">/g)).toHaveLength(3);
    expect(html).toContain('€105.50');
  });
});

it('names files by month', () => {
  expect(statementFileName('2026-10', 'xlsx')).toBe('expenses-2026-10.xlsx');
  expect(statementFileName('2026-10', 'pdf')).toBe('expenses-2026-10.pdf');
});
