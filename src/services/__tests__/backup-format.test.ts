import {
  BACKUP_FORMAT_VERSION,
  BackupError,
  buildBackup,
  parseBackup,
  summarizeBackup,
  type BackupData,
} from '@/services/backup-format';

jest.mock('expo-crypto', () => ({ randomUUID: () => globalThis.crypto.randomUUID() }));

const TS = '2026-11-02T10:00:00.000Z';

function sampleData(): BackupData {
  return {
    categories: [
      { id: 'cat-1', name: 'Groceries', icon: 'cart', color: '#2a78d6', sortOrder: 0, isArchived: false, createdAt: TS, updatedAt: TS },
      { id: 'cat-2', name: 'Old', icon: 'dots-horizontal', color: '#898781', sortOrder: 1, isArchived: true, createdAt: TS, updatedAt: TS },
    ],
    expenses: [
      { id: 'e-1', amountCents: 6550, currency: 'EUR', categoryId: 'cat-1', spentOn: '2026-10-03', note: 'Lidl', createdAt: TS, updatedAt: TS, deletedAt: null },
      { id: 'e-2', amountCents: 1200, currency: 'EUR', categoryId: 'cat-2', spentOn: '2026-09-15', note: null, createdAt: TS, updatedAt: TS, deletedAt: null },
      { id: 'e-3', amountCents: 900, currency: 'EUR', categoryId: 'cat-1', spentOn: '2026-11-01', note: null, createdAt: TS, updatedAt: TS, deletedAt: TS },
    ],
    monthClosures: [{ month: '2026-10', closedAt: TS, totalCents: 6550, isLocked: true }],
    settings: { currency: 'EUR' },
  };
}

const serialize = (data = sampleData()) => JSON.stringify(buildBackup(data, 3, new Date(TS)));

/** Serialize, let the test break the JSON, and parse it again. */
function withChange(change: (json: any) => void): string {
  const json = JSON.parse(serialize());
  change(json);
  return JSON.stringify(json);
}

describe('buildBackup + parseBackup', () => {
  it('round-trips exactly', () => {
    const backup = parseBackup(serialize());
    expect(backup.formatVersion).toBe(BACKUP_FORMAT_VERSION);
    expect(backup.schemaVersion).toBe(3);
    expect(backup.exportedAt).toBe(TS);
    expect(backup.data).toEqual(sampleData());
  });

  it('accepts a UTF-8 byte-order mark', () => {
    expect(() => parseBackup('﻿' + serialize())).not.toThrow();
  });
});

describe('parseBackup rejects bad files with a readable message', () => {
  const cases: [string, string, RegExp][] = [
    ['not JSON', 'hello', /isn't valid JSON/],
    ['another app’s JSON', '{"foo": 1}', /isn't a backup from Expense Tracker/],
    ['a JSON array', '[]', /isn't a backup/],
    ['a newer format', withChange((j) => (j.formatVersion = 99)), /newer version of the app/],
    ['no categories', withChange((j) => (j.data.categories = [])), /no categories/],
    ['float amount', withChange((j) => (j.data.expenses[0].amountCents = 65.5)), /expense 1 has an invalid amount/],
    ['zero amount', withChange((j) => (j.data.expenses[1].amountCents = 0)), /expense 2 has an invalid amount/],
    ['impossible date', withChange((j) => (j.data.expenses[0].spentOn = '2026-02-30')), /invalid date/],
    ['bad currency', withChange((j) => (j.data.expenses[0].currency = 'euro')), /invalid currency/],
    ['huge note', withChange((j) => (j.data.expenses[0].note = 'x'.repeat(201))), /invalid note/],
    ['bad colour', withChange((j) => (j.data.categories[0].color = 'red')), /category 1 has an invalid colour/],
    ['bad month', withChange((j) => (j.data.monthClosures[0].month = '2026-13')), /invalid month/],
    ['orphan expense', withChange((j) => (j.data.expenses[0].categoryId = 'nope')), /category that is not in the backup/],
    ['duplicate expense ids', withChange((j) => (j.data.expenses[1].id = 'e-1')), /same id/],
    ['missing expenses', withChange((j) => delete j.data.expenses), /expenses are missing/],
    ['non-string setting', withChange((j) => (j.data.settings.currency = 1)), /setting "currency"/],
  ];

  it.each(cases)('%s', (_name, text, message) => {
    expect(() => parseBackup(text)).toThrow(BackupError);
    expect(() => parseBackup(text)).toThrow(message);
  });
});

describe('summarizeBackup', () => {
  it('counts live expenses and active categories, and finds the date range', () => {
    expect(summarizeBackup(parseBackup(serialize()))).toEqual({
      exportedAt: TS,
      expenseCount: 2,
      categoryCount: 1,
      closedMonthCount: 1,
      firstDay: '2026-09-15',
      lastDay: '2026-10-03',
    });
  });
});
