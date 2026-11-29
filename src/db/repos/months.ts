import type { SQLiteDatabase } from 'expo-sqlite';

import {
  addMonths,
  currentMonth,
  formatMonthLabel,
  monthRange,
  nowTimestamp,
  type YearMonth,
} from '@/utils/dates';

export type MonthClosure = {
  month: YearMonth;
  closedAt: string;
  totalCents: number;
  isLocked: boolean;
};

/** Thrown when trying to change expenses in a closed (locked) month. */
export class MonthLockedError extends Error {
  constructor(public readonly month: YearMonth) {
    super(`${formatMonthLabel(month)} is closed. Reopen it to make changes.`);
    this.name = 'MonthLockedError';
  }
}

export async function getMonthClosure(
  db: SQLiteDatabase,
  month: YearMonth,
): Promise<MonthClosure | null> {
  const row = await db.getFirstAsync<{
    month: string;
    closedAt: string;
    totalCents: number;
    isLocked: number;
  }>(
    `SELECT month, closed_at AS closedAt, total_cents AS totalCents, is_locked AS isLocked
     FROM month_closures WHERE month = ?`,
    month,
  );
  return row ? { ...row, isLocked: row.isLocked === 1 } : null;
}

export async function isMonthLocked(db: SQLiteDatabase, month: YearMonth): Promise<boolean> {
  return (await getMonthClosure(db, month))?.isLocked ?? false;
}

/** Throws MonthLockedError if the month is closed. Called by the expenses repository. */
export async function assertMonthOpen(db: SQLiteDatabase, month: YearMonth): Promise<void> {
  if (await isMonthLocked(db, month)) throw new MonthLockedError(month);
}

/** Total spent in a month (non-deleted expenses). */
export async function monthTotalCents(db: SQLiteDatabase, month: YearMonth): Promise<number> {
  const { start, end } = monthRange(month);
  const row = await db.getFirstAsync<{ total: number | null }>(
    `SELECT SUM(amount_cents) AS total FROM expenses
     WHERE deleted_at IS NULL AND spent_on >= ? AND spent_on < ?`,
    start,
    end,
  );
  return row?.total ?? 0;
}

/**
 * Close (and lock) a month that has ended. Re-closing a reopened month locks it
 * again and refreshes the total snapshot.
 */
export async function closeMonth(
  db: SQLiteDatabase,
  month: YearMonth,
  now = new Date(),
): Promise<MonthClosure> {
  if (month >= currentMonth(now)) {
    throw new Error(`${formatMonthLabel(month)} hasn't ended yet. You can close it from the 1st of next month.`);
  }
  const totalCents = await monthTotalCents(db, month);
  const closedAt = nowTimestamp();
  await db.runAsync(
    `INSERT INTO month_closures (month, closed_at, total_cents, is_locked)
     VALUES (?, ?, ?, 1)
     ON CONFLICT(month) DO UPDATE SET
       closed_at = excluded.closed_at, total_cents = excluded.total_cents, is_locked = 1`,
    month,
    closedAt,
    totalCents,
  );
  return { month, closedAt, totalCents, isLocked: true };
}

/** Unlock a closed month so expenses can be edited. It stays marked as reviewed. */
export async function reopenMonth(db: SQLiteDatabase, month: YearMonth): Promise<void> {
  await db.runAsync('UPDATE month_closures SET is_locked = 0 WHERE month = ?', month);
}

/**
 * Last month, if it has spending and hasn't been reviewed yet; null otherwise.
 * Drives the "October isn't closed yet" banner on the home screen.
 */
export async function getUnreviewedPreviousMonth(
  db: SQLiteDatabase,
  now = new Date(),
): Promise<{ month: YearMonth; totalCents: number } | null> {
  const month = addMonths(currentMonth(now), -1);
  if (await getMonthClosure(db, month)) return null;
  const totalCents = await monthTotalCents(db, month);
  return totalCents > 0 ? { month, totalCents } : null;
}
