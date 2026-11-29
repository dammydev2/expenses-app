import { buildExpensesCsv } from '@/services/expense-csv';
import { escapeCsvField, toCsv } from '@/utils/csv';

describe('escapeCsvField', () => {
  it('leaves plain text and numbers alone', () => {
    expect(escapeCsvField('Groceries')).toBe('Groceries');
    expect(escapeCsvField(42)).toBe('42');
    expect(escapeCsvField(-5)).toBe('-5');
  });

  it('writes null and undefined as empty', () => {
    expect(escapeCsvField(null)).toBe('');
    expect(escapeCsvField(undefined)).toBe('');
  });

  it('quotes commas, quotes and line breaks, doubling quotes', () => {
    expect(escapeCsvField('Fuel, car')).toBe('"Fuel, car"');
    expect(escapeCsvField('the "good" one')).toBe('"the ""good"" one"');
    expect(escapeCsvField('line 1\nline 2')).toBe('"line 1\nline 2"');
  });

  it('neutralises text a spreadsheet would run as a formula', () => {
    expect(escapeCsvField('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(escapeCsvField('+1')).toBe("'+1");
    expect(escapeCsvField('-refund')).toBe("'-refund");
    expect(escapeCsvField('@SUM(A1)')).toBe("'@SUM(A1)");
  });
});

describe('toCsv', () => {
  it('joins rows with CRLF and ends with one', () => {
    expect(toCsv(['a', 'b'], [[1, 'x'], [2, null]])).toBe('a,b\r\n1,x\r\n2,\r\n');
  });
});

describe('buildExpensesCsv', () => {
  it('starts with a BOM and writes amounts as plain decimals', () => {
    const csv = buildExpensesCsv([
      { spentOn: '2026-10-03', amountCents: 6550, currency: 'EUR', categoryName: 'Groceries', note: null },
      { spentOn: '2026-10-04', amountCents: 5, currency: 'EUR', categoryName: 'Fuel / Car', note: 'Shell, A9' },
    ]);
    expect(csv.startsWith('﻿')).toBe(true);
    expect(csv.slice(1).split('\r\n')).toEqual([
      'Date,Month,Category,Amount,Currency,Note',
      '2026-10-03,2026-10,Groceries,65.50,EUR,',
      '2026-10-04,2026-10,Fuel / Car,0.05,EUR,"Shell, A9"',
      '',
    ]);
  });
});
