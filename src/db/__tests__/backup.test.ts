import type { SQLiteDatabase } from 'expo-sqlite';

import { DATABASE_VERSION, migrateDbIfNeeded } from '@/db/migrations';
import {
  countActiveExpenses,
  getLastBackupAt,
  listExpensesForCsv,
  readBackupData,
  replaceAllData,
  setLastBackupAt,
} from '@/db/repos/backup';
import { listActiveCategories } from '@/db/repos/categories';
import { createExpense, deleteExpense, hasExpenseOn, listExpensesForMonth } from '@/db/repos/expenses';
import { closeMonth, getMonthClosure, isMonthLocked } from '@/db/repos/months';
import { getSettings, setSettings } from '@/db/repos/settings';
import { buildBackup, parseBackup } from '@/services/backup-format';
import { createTestDb } from '@/test-utils/test-db';

jest.mock('expo-crypto', () => ({ randomUUID: () => globalThis.crypto.randomUUID() }));

const NOW = new Date(2026, 10, 28, 12, 0); // 28 Nov 2026

async function freshDb(): Promise<SQLiteDatabase> {
  const db = createTestDb();
  await migrateDbIfNeeded(db);
  return db;
}

/** A phone with some history: two months, a deleted expense and a closed month. */
async function populatedDb() {
  const db = await freshDb();
  const [groceries, fuel] = await listActiveCategories(db);
  await createExpense(db, { amountCents: 6550, categoryId: groceries.id, spentOn: '2026-10-03', note: 'Lidl, "big" shop' });
  await createExpense(db, { amountCents: 4000, categoryId: fuel.id, spentOn: '2026-10-20' });
  const gone = await createExpense(db, { amountCents: 999, categoryId: fuel.id, spentOn: '2026-11-02' });
  await deleteExpense(db, gone);
  await createExpense(db, { amountCents: 1250, categoryId: groceries.id, spentOn: '2026-11-05' });
  await closeMonth(db, '2026-10', NOW);
  await setLastBackupAt(db, '2026-11-01T08:00:00.000Z');
  return db;
}

/** Export → JSON text → validate, exactly as the app does. */
async function exportText(db: SQLiteDatabase): Promise<string> {
  return JSON.stringify(buildBackup(await readBackupData(db), DATABASE_VERSION, NOW));
}

describe('backup round trip', () => {
  it('restores everything into a wiped phone exactly as it was', async () => {
    const source = await populatedDb();
    const text = await exportText(source);

    const target = await freshDb(); // a new install: default categories, no expenses
    await replaceAllData(target, parseBackup(text).data);

    expect(await readBackupData(target)).toEqual(await readBackupData(source));
    expect(await countActiveExpenses(target)).toBe(3);
    expect(await listExpensesForMonth(target, '2026-10')).toHaveLength(2);
    expect(await isMonthLocked(target, '2026-10')).toBe(true);
    expect((await getMonthClosure(target, '2026-10'))?.totalCents).toBe(10550);
    expect(await getLastBackupAt(target)).toBe('2026-11-01T08:00:00.000Z');
  });

  it('replaces data rather than merging it', async () => {
    const source = await populatedDb();
    const target = await populatedDb(); // same shape, different ids
    await replaceAllData(target, parseBackup(await exportText(source)).data);
    expect(await countActiveExpenses(target)).toBe(3);
    expect(await readBackupData(target)).toEqual(await readBackupData(source));
  });

  it('keeps soft-deleted expenses deleted', async () => {
    const source = await populatedDb();
    const target = await freshDb();
    await replaceAllData(target, parseBackup(await exportText(source)).data);
    expect(await listExpensesForMonth(target, '2026-11')).toHaveLength(1);
    expect((await readBackupData(target)).expenses.filter((e) => e.deletedAt)).toHaveLength(1);
  });

  it('fills in default settings missing from the backup', async () => {
    const source = await populatedDb();
    const backup = parseBackup(await exportText(source));
    backup.data.settings = {};
    const target = await freshDb();
    await replaceAllData(target, backup.data);
    expect((await readBackupData(target)).settings).toEqual({ currency: 'EUR' });
  });
});

describe('replaceAllData is all or nothing', () => {
  it('leaves the existing data untouched when an insert fails', async () => {
    const db = await populatedDb();
    const before = await readBackupData(db);

    const broken = parseBackup(await exportText(db)).data;
    broken.expenses.push({ ...broken.expenses[0] }); // duplicate primary key → fails mid-way

    await expect(replaceAllData(db, broken)).rejects.toThrow();
    expect(await readBackupData(db)).toEqual(before);
  });
});

describe('listExpensesForCsv', () => {
  it('lists live expenses oldest first, with the category name', async () => {
    const db = await populatedDb();
    const rows = await listExpensesForCsv(db);
    expect(rows.map((r) => [r.spentOn, r.amountCents, r.categoryName])).toEqual([
      ['2026-10-03', 6550, 'Groceries'],
      ['2026-10-20', 4000, 'Fuel / Car'],
      ['2026-11-05', 1250, 'Groceries'],
    ]);
  });
});

describe('settings and daily-reminder queries', () => {
  it('stores and overwrites settings, and they travel with a backup', async () => {
    const db = await freshDb();
    await setSettings(db, { daily_reminder_enabled: '0', daily_reminder_time: '20:30' });
    await setSettings(db, { daily_reminder_time: '21:15' });
    expect(await getSettings(db)).toMatchObject({ daily_reminder_enabled: '0', daily_reminder_time: '21:15' });

    const target = await freshDb();
    await replaceAllData(target, parseBackup(await exportText(db)).data);
    expect(await getSettings(target)).toMatchObject({ daily_reminder_time: '21:15' });
  });

  it('knows whether a day has a live expense', async () => {
    const db = await populatedDb();
    expect(await hasExpenseOn(db, '2026-11-05')).toBe(true);
    expect(await hasExpenseOn(db, '2026-11-02')).toBe(false); // only a deleted one
    expect(await hasExpenseOn(db, '2026-11-06')).toBe(false);
  });
});
