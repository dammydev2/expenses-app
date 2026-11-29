import type { SQLiteDatabase } from 'expo-sqlite';

import { DEFAULT_SETTINGS } from '@/db/seed';
import type { BackupData } from '@/services/backup-format';

/** Settings key holding the time of the last successful backup export (ISO timestamp). */
export const LAST_BACKUP_KEY = 'last_backup_at';

/** Every row the app owns, for a full backup. Includes soft-deleted expenses and archived categories. */
export async function readBackupData(db: SQLiteDatabase): Promise<BackupData> {
  const [categories, expenses, closures, settings] = await Promise.all([
    db.getAllAsync<Omit<BackupData['categories'][number], 'isArchived'> & { isArchived: number }>(
      `SELECT id, name, icon, color, sort_order AS sortOrder, is_archived AS isArchived,
              created_at AS createdAt, updated_at AS updatedAt
       FROM categories ORDER BY sort_order, name`,
    ),
    db.getAllAsync<BackupData['expenses'][number]>(
      `SELECT id, amount_cents AS amountCents, currency, category_id AS categoryId,
              spent_on AS spentOn, note, created_at AS createdAt, updated_at AS updatedAt,
              deleted_at AS deletedAt
       FROM expenses ORDER BY spent_on, created_at`,
    ),
    db.getAllAsync<Omit<BackupData['monthClosures'][number], 'isLocked'> & { isLocked: number }>(
      `SELECT month, closed_at AS closedAt, total_cents AS totalCents, is_locked AS isLocked
       FROM month_closures ORDER BY month`,
    ),
    db.getAllAsync<{ key: string; value: string }>('SELECT key, value FROM settings ORDER BY key'),
  ]);

  return {
    categories: categories.map((c) => ({ ...c, isArchived: c.isArchived === 1 })),
    expenses,
    monthClosures: closures.map((c) => ({ ...c, isLocked: c.isLocked === 1 })),
    settings: Object.fromEntries(settings.map((s) => [s.key, s.value])),
  };
}

/** Run one prepared INSERT for every row (much faster than a runAsync per row). */
async function insertAll<T>(
  db: SQLiteDatabase,
  sql: string,
  rows: readonly T[],
  toParams: (row: T) => (string | number | null)[],
): Promise<void> {
  if (rows.length === 0) return;
  const statement = await db.prepareAsync(sql);
  try {
    for (const row of rows) await statement.executeAsync(toParams(row));
  } finally {
    await statement.finalizeAsync();
  }
}

/**
 * Replace ALL data with a (validated) backup, in one exclusive transaction: if anything
 * fails, the database is left exactly as it was, and no other query can run in between.
 * Writes rows directly, so closed months in the backup are restored as closed (the month
 * lock does not apply to a restore).
 */
export async function replaceAllData(db: SQLiteDatabase, data: BackupData): Promise<void> {
  await db.withExclusiveTransactionAsync(async (txn) => {
    // Children before parents (expenses reference categories; foreign keys are on).
    await txn.execAsync(
      'DELETE FROM expenses; DELETE FROM month_closures; DELETE FROM categories; DELETE FROM settings;',
    );
    await insertAll(
      txn,
      `INSERT INTO categories (id, name, icon, color, sort_order, is_archived, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      data.categories,
      (c) => [c.id, c.name, c.icon, c.color, c.sortOrder, c.isArchived ? 1 : 0, c.createdAt, c.updatedAt],
    );
    await insertAll(
      txn,
      `INSERT INTO expenses (id, amount_cents, currency, category_id, spent_on, note, created_at, updated_at, deleted_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      data.expenses,
      (e) => [e.id, e.amountCents, e.currency, e.categoryId, e.spentOn, e.note, e.createdAt, e.updatedAt, e.deletedAt],
    );
    await insertAll(
      txn,
      'INSERT INTO month_closures (month, closed_at, total_cents, is_locked) VALUES (?, ?, ?, ?)',
      data.monthClosures,
      (m) => [m.month, m.closedAt, m.totalCents, m.isLocked ? 1 : 0],
    );
    await insertAll(
      txn,
      'INSERT INTO settings (key, value) VALUES (?, ?)',
      Object.entries({ ...DEFAULT_SETTINGS, ...data.settings }),
      ([key, value]) => [key, value],
    );
  });
}

/** Non-deleted expenses with their category name, oldest first, for the CSV export. */
export async function listExpensesForCsv(db: SQLiteDatabase) {
  return db.getAllAsync<{
    spentOn: string;
    amountCents: number;
    currency: string;
    categoryName: string;
    note: string | null;
  }>(
    `SELECT e.spent_on AS spentOn, e.amount_cents AS amountCents, e.currency,
            c.name AS categoryName, e.note
     FROM expenses e
     JOIN categories c ON c.id = e.category_id
     WHERE e.deleted_at IS NULL
     ORDER BY e.spent_on, e.created_at`,
  );
}

export async function countActiveExpenses(db: SQLiteDatabase): Promise<number> {
  const row = await db.getFirstAsync<{ n: number }>(
    'SELECT COUNT(*) AS n FROM expenses WHERE deleted_at IS NULL',
  );
  return row?.n ?? 0;
}

export async function getLastBackupAt(db: SQLiteDatabase): Promise<string | null> {
  const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM settings WHERE key = ?', LAST_BACKUP_KEY);
  return row?.value ?? null;
}

export async function setLastBackupAt(db: SQLiteDatabase, at: string): Promise<void> {
  await db.runAsync(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    LAST_BACKUP_KEY,
    at,
  );
}
