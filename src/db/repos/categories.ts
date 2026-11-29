import { randomUUID } from 'expo-crypto';
import type { SQLiteDatabase } from 'expo-sqlite';

import type { Category } from '@/db/types';
import { nowTimestamp } from '@/utils/dates';

export const MAX_CATEGORY_NAME_LENGTH = 30;

type CategoryRow = Omit<Category, 'isArchived'> & { isArchived: number };

/** Fields the user can set on a category. */
export type CategoryInput = { name: string; icon: string; color: string };

const SELECT_CATEGORY = `
  SELECT id, name, icon, color, sort_order AS sortOrder, is_archived AS isArchived
  FROM categories`;

const toCategory = (row: CategoryRow): Category => ({ ...row, isArchived: row.isArchived === 1 });

/** Categories the user can pick when adding an expense. */
export async function listActiveCategories(db: SQLiteDatabase): Promise<Category[]> {
  const rows = await db.getAllAsync<CategoryRow>(
    `${SELECT_CATEGORY} WHERE is_archived = 0 ORDER BY sort_order, name`,
  );
  return rows.map(toCategory);
}

/** Every category, including archived ones (old expenses may still use them). */
export async function listAllCategories(db: SQLiteDatabase): Promise<Category[]> {
  const rows = await db.getAllAsync<CategoryRow>(`${SELECT_CATEGORY} ORDER BY sort_order, name`);
  return rows.map(toCategory);
}

export async function getCategory(db: SQLiteDatabase, id: string): Promise<Category | null> {
  const row = await db.getFirstAsync<CategoryRow>(`${SELECT_CATEGORY} WHERE id = ?`, id);
  return row ? toCategory(row) : null;
}

/** Trims and collapses spaces: "  Water   bill " → "Water bill". */
export const normalizeCategoryName = (name: string) => name.trim().replace(/\s+/g, ' ');

/** Validates input and checks the name isn't taken (case-insensitive) by another category. */
async function validate(
  db: SQLiteDatabase,
  input: CategoryInput,
  exceptId: string | null,
): Promise<CategoryInput> {
  const name = normalizeCategoryName(input.name);
  if (!name) throw new Error('Enter a name for the category.');
  if (name.length > MAX_CATEGORY_NAME_LENGTH) {
    throw new Error(`Keep the name to ${MAX_CATEGORY_NAME_LENGTH} characters or fewer.`);
  }
  if (!input.icon) throw new Error('Choose an icon.');
  if (!/^#[0-9a-f]{6}$/i.test(input.color)) throw new Error('Choose a colour.');

  const clash = await db.getFirstAsync<{ name: string; isArchived: number }>(
    `SELECT name, is_archived AS isArchived FROM categories
     WHERE name = ? COLLATE NOCASE AND id IS NOT ?`,
    name,
    exceptId,
  );
  if (clash) {
    throw new Error(
      clash.isArchived
        ? `"${clash.name}" already exists as a hidden category. Restore it from Hidden categories instead.`
        : `You already have a category called "${clash.name}".`,
    );
  }
  return { name, icon: input.icon, color: input.color.toLowerCase() };
}

/** Adds a category at the end of the list. Returns its id. */
export async function createCategory(db: SQLiteDatabase, input: CategoryInput): Promise<string> {
  const data = await validate(db, input, null);
  const id = randomUUID();
  const now = nowTimestamp();
  const row = await db.getFirstAsync<{ next: number }>(
    'SELECT COALESCE(MAX(sort_order), -1) + 1 AS next FROM categories',
  );
  await db.runAsync(
    `INSERT INTO categories (id, name, icon, color, sort_order, is_archived, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 0, ?, ?)`,
    id,
    data.name,
    data.icon,
    data.color,
    row?.next ?? 0,
    now,
    now,
  );
  return id;
}

/**
 * Renames / re-icons / recolours a category. Past expenses follow, including those in
 * closed months: only the label changes, never an amount or a total.
 */
export async function updateCategory(
  db: SQLiteDatabase,
  id: string,
  input: CategoryInput,
): Promise<void> {
  const data = await validate(db, input, id);
  const result = await db.runAsync(
    'UPDATE categories SET name = ?, icon = ?, color = ?, updated_at = ? WHERE id = ?',
    data.name,
    data.icon,
    data.color,
    nowTimestamp(),
    id,
  );
  if (result.changes === 0) throw new Error('This category no longer exists.');
}

/** How many expenses use the category, including deleted ones that can still be undone. */
export async function countExpensesInCategory(db: SQLiteDatabase, id: string): Promise<number> {
  const row = await db.getFirstAsync<{ count: number }>(
    'SELECT COUNT(*) AS count FROM expenses WHERE category_id = ?',
    id,
  );
  return row?.count ?? 0;
}

export type RemoveResult = 'deleted' | 'hidden';

/**
 * Removes a category from the add-expense screen. A category no expense has ever used is
 * deleted; one with expenses is hidden (archived), so those expenses keep their category
 * and stay in every total. At least one category must stay available.
 */
export async function removeCategory(db: SQLiteDatabase, id: string): Promise<RemoveResult> {
  const category = await getCategory(db, id);
  if (!category) throw new Error('This category no longer exists.');
  if (!category.isArchived) {
    const active = await db.getFirstAsync<{ count: number }>(
      'SELECT COUNT(*) AS count FROM categories WHERE is_archived = 0',
    );
    if ((active?.count ?? 0) <= 1) {
      throw new Error('You need at least one category. Add another before removing this one.');
    }
  }

  if ((await countExpensesInCategory(db, id)) === 0) {
    await db.runAsync('DELETE FROM categories WHERE id = ?', id);
    return 'deleted';
  }
  await db.runAsync(
    'UPDATE categories SET is_archived = 1, updated_at = ? WHERE id = ?',
    nowTimestamp(),
    id,
  );
  return 'hidden';
}

/** Brings a hidden category back, at the end of the list. */
export async function restoreCategory(db: SQLiteDatabase, id: string): Promise<void> {
  const row = await db.getFirstAsync<{ next: number }>(
    'SELECT COALESCE(MAX(sort_order), -1) + 1 AS next FROM categories WHERE is_archived = 0',
  );
  await db.runAsync(
    'UPDATE categories SET is_archived = 0, sort_order = ?, updated_at = ? WHERE id = ?',
    row?.next ?? 0,
    nowTimestamp(),
    id,
  );
}

/** Moves an active category one place up or down. Renumbers the active list 0..n-1. */
export async function moveCategory(
  db: SQLiteDatabase,
  id: string,
  direction: 'up' | 'down',
): Promise<void> {
  const ids = (await listActiveCategories(db)).map((c) => c.id);
  const from = ids.indexOf(id);
  const to = direction === 'up' ? from - 1 : from + 1;
  if (from === -1 || to < 0 || to >= ids.length) return;
  [ids[from], ids[to]] = [ids[to], ids[from]];

  const now = nowTimestamp();
  await db.withTransactionAsync(async () => {
    for (const [index, categoryId] of ids.entries()) {
      await db.runAsync(
        'UPDATE categories SET sort_order = ?, updated_at = ? WHERE id = ? AND sort_order IS NOT ?',
        index,
        now,
        categoryId,
        index,
      );
    }
  });
}
