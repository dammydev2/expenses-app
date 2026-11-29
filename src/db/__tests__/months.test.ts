import type { SQLiteDatabase } from 'expo-sqlite';

import { migrateDbIfNeeded } from '@/db/migrations';
import { listActiveCategories } from '@/db/repos/categories';
import {
  createExpense,
  deleteExpense,
  getExpense,
  restoreExpense,
  updateExpense,
} from '@/db/repos/expenses';
import {
  closeMonth,
  getMonthClosure,
  getUnreviewedPreviousMonth,
  isMonthLocked,
  MonthLockedError,
  monthTotalCents,
  reopenMonth,
} from '@/db/repos/months';
import { createTestDb } from '@/test-utils/test-db';

jest.mock('expo-crypto', () => ({
  randomUUID: () => globalThis.crypto.randomUUID(),
}));

const NOW = new Date(2026, 11, 1, 9, 0); // 1 Dec 2026: November has just ended

let db: SQLiteDatabase;
let cat: string;

beforeEach(async () => {
  db = createTestDb();
  await migrateDbIfNeeded(db);
  cat = (await listActiveCategories(db))[0].id;
});

const add = (spentOn: string, amountCents = 1000) =>
  createExpense(db, { amountCents, categoryId: cat, spentOn });

describe('closing a month', () => {
  it('closes a finished month with a total snapshot', async () => {
    await add('2026-11-03', 4000);
    await add('2026-11-30', 2500);
    await add('2026-12-01', 9999); // next month: not included

    const closure = await closeMonth(db, '2026-11', NOW);
    expect(closure).toMatchObject({ month: '2026-11', totalCents: 6500, isLocked: true });
    expect(await getMonthClosure(db, '2026-11')).toMatchObject({ totalCents: 6500, isLocked: true });
    expect(await isMonthLocked(db, '2026-11')).toBe(true);
  });

  it('refuses to close the current or a future month', async () => {
    await expect(closeMonth(db, '2026-12', NOW)).rejects.toThrow(/hasn't ended yet/);
    await expect(closeMonth(db, '2027-01', NOW)).rejects.toThrow(/hasn't ended yet/);
  });

  it('reopens (unlocks) and re-closes with a fresh total', async () => {
    const id = await add('2026-11-03', 4000);
    await closeMonth(db, '2026-11', NOW);

    await reopenMonth(db, '2026-11');
    expect(await isMonthLocked(db, '2026-11')).toBe(false);
    expect(await getMonthClosure(db, '2026-11')).not.toBeNull(); // still reviewed

    await updateExpense(db, id, { amountCents: 4500, categoryId: cat, spentOn: '2026-11-03' });
    const again = await closeMonth(db, '2026-11', NOW);
    expect(again.totalCents).toBe(4500);
    expect(await isMonthLocked(db, '2026-11')).toBe(true);
  });
});

describe('locked months reject changes (enforced in the repository)', () => {
  let id: string;

  beforeEach(async () => {
    id = await add('2026-11-03', 4000);
    await closeMonth(db, '2026-11', NOW);
  });

  it('blocks adding an expense to a closed month', async () => {
    await expect(add('2026-11-15')).rejects.toBeInstanceOf(MonthLockedError);
    await expect(add('2026-11-15')).rejects.toThrow(/November 2026 is closed/);
  });

  it('blocks editing, including moving an expense into or out of a closed month', async () => {
    const input = { amountCents: 1, categoryId: cat, spentOn: '2026-11-03' };
    await expect(updateExpense(db, id, input)).rejects.toBeInstanceOf(MonthLockedError);
    await expect(updateExpense(db, id, { ...input, spentOn: '2026-12-01' })).rejects.toBeInstanceOf(
      MonthLockedError,
    );

    const december = await add('2026-12-01');
    await expect(
      updateExpense(db, december, { ...input, spentOn: '2026-11-20' }),
    ).rejects.toBeInstanceOf(MonthLockedError);
  });

  it('blocks deleting and restoring', async () => {
    await expect(deleteExpense(db, id)).rejects.toBeInstanceOf(MonthLockedError);
    expect(await getExpense(db, id)).not.toBeNull();

    await reopenMonth(db, '2026-11');
    await deleteExpense(db, id);
    await closeMonth(db, '2026-11', NOW);
    await expect(restoreExpense(db, id)).rejects.toBeInstanceOf(MonthLockedError);
  });

  it('leaves other months editable', async () => {
    await expect(add('2026-10-31')).resolves.toEqual(expect.any(String));
    await expect(add('2026-12-01')).resolves.toEqual(expect.any(String));
  });
});

describe('getUnreviewedPreviousMonth', () => {
  it('returns last month when it has spending and is not closed', async () => {
    await add('2026-11-10', 1234);
    expect(await getUnreviewedPreviousMonth(db, NOW)).toEqual({ month: '2026-11', totalCents: 1234 });
  });

  it('returns null once closed, even if reopened', async () => {
    await add('2026-11-10');
    await closeMonth(db, '2026-11', NOW);
    expect(await getUnreviewedPreviousMonth(db, NOW)).toBeNull();
    await reopenMonth(db, '2026-11');
    expect(await getUnreviewedPreviousMonth(db, NOW)).toBeNull();
  });

  it('returns null when last month had no spending', async () => {
    await add('2026-12-01');
    expect(await getUnreviewedPreviousMonth(db, NOW)).toBeNull();
  });

  it('ignores deleted expenses in totals', async () => {
    const id = await add('2026-11-10', 500);
    await deleteExpense(db, id);
    expect(await monthTotalCents(db, '2026-11')).toBe(0);
    expect(await getUnreviewedPreviousMonth(db, NOW)).toBeNull();
  });
});
