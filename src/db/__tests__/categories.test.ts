import type { SQLiteDatabase } from 'expo-sqlite';

import { CATEGORICAL } from '@/constants/chart-palette';
import { CATEGORY_ICONS, suggestCategoryColor } from '@/constants/category-options';
import { migrateDbIfNeeded } from '@/db/migrations';
import {
  countExpensesInCategory,
  createCategory,
  getCategory,
  listActiveCategories,
  listAllCategories,
  moveCategory,
  normalizeCategoryName,
  removeCategory,
  restoreCategory,
  updateCategory,
} from '@/db/repos/categories';
import { createExpense, deleteExpense, listExpensesForMonth } from '@/db/repos/expenses';
import { closeMonth } from '@/db/repos/months';
import { DEFAULT_CATEGORIES } from '@/db/seed';
import { createTestDb } from '@/test-utils/test-db';

jest.mock('expo-crypto', () => ({ randomUUID: () => globalThis.crypto.randomUUID() }));

let db: SQLiteDatabase;

beforeEach(async () => {
  db = createTestDb();
  await migrateDbIfNeeded(db);
});

const byName = async (name: string) => (await listAllCategories(db)).find((c) => c.name === name)!;
const activeNames = async () => (await listActiveCategories(db)).map((c) => c.name);

describe('createCategory', () => {
  it('adds a category at the end of the list, trimmed', async () => {
    const id = await createCategory(db, { name: '  Water   bill ', icon: 'water', color: '#2A78D6' });
    const names = await activeNames();
    expect(names.at(-1)).toBe('Water bill');
    expect(await getCategory(db, id)).toMatchObject({ icon: 'water', color: '#2a78d6', isArchived: false });
  });

  it('rejects an empty, too long or duplicate name (case-insensitive)', async () => {
    const valid = { icon: 'tag', color: '#2a78d6' };
    await expect(createCategory(db, { ...valid, name: '   ' })).rejects.toThrow('Enter a name');
    await expect(createCategory(db, { ...valid, name: 'x'.repeat(31) })).rejects.toThrow('30 characters');
    await expect(createCategory(db, { ...valid, name: 'groceries' })).rejects.toThrow('already have');
    await expect(createCategory(db, { ...valid, name: 'Pets', color: 'blue' })).rejects.toThrow('colour');
  });

  it('points to Restore when the name belongs to a hidden category', async () => {
    const rent = await byName('Rent');
    await createExpense(db, { amountCents: 80000, categoryId: rent.id, spentOn: '2026-11-01' });
    await removeCategory(db, rent.id);
    await expect(createCategory(db, { name: 'RENT', icon: 'home', color: '#6250d6' })).rejects.toThrow(
      'hidden category',
    );
  });
});

describe('updateCategory', () => {
  it('renames a category and its expenses follow, even in a closed month', async () => {
    const utilities = await byName('Utilities');
    await createExpense(db, { amountCents: 4500, categoryId: utilities.id, spentOn: '2026-10-10' });
    await closeMonth(db, '2026-10', new Date(2026, 10, 1));

    await updateCategory(db, utilities.id, { name: 'Electricity', icon: 'lightning-bolt', color: '#eda100' });

    const [expense] = await listExpensesForMonth(db, '2026-10');
    expect(expense).toMatchObject({ categoryName: 'Electricity', amountCents: 4500 });
  });

  it('allows keeping its own name and changing case, but not taking another', async () => {
    const health = await byName('Health');
    await updateCategory(db, health.id, { name: 'HEALTH', icon: health.icon, color: health.color });
    expect((await getCategory(db, health.id))!.name).toBe('HEALTH');
    await expect(
      updateCategory(db, health.id, { name: 'Rent', icon: health.icon, color: health.color }),
    ).rejects.toThrow('already have');
  });
});

describe('removeCategory / restoreCategory', () => {
  it('deletes a category no expense has used', async () => {
    const id = await createCategory(db, { name: 'Pets', icon: 'paw', color: '#008300' });
    expect(await removeCategory(db, id)).toBe('deleted');
    expect(await getCategory(db, id)).toBeNull();
  });

  it('hides a used category, keeping its expenses, including deleted ones that can be undone', async () => {
    const transport = await byName('Transport');
    const gone = await createExpense(db, { amountCents: 300, categoryId: transport.id, spentOn: '2026-11-03' });
    await deleteExpense(db, gone);
    expect(await countExpensesInCategory(db, transport.id)).toBe(1);

    expect(await removeCategory(db, transport.id)).toBe('hidden');
    expect(await activeNames()).not.toContain('Transport');
    expect((await getCategory(db, transport.id))!.isArchived).toBe(true);

    await restoreCategory(db, transport.id);
    expect((await activeNames()).at(-1)).toBe('Transport');
  });

  it('keeps at least one category available', async () => {
    const all = await listActiveCategories(db);
    for (const c of all.slice(1)) await removeCategory(db, c.id);
    await expect(removeCategory(db, all[0].id)).rejects.toThrow('at least one category');
  });
});

describe('moveCategory', () => {
  it('swaps a category with its neighbour and ignores moves past the ends', async () => {
    const first = DEFAULT_CATEGORIES[0].name;
    const second = DEFAULT_CATEGORIES[1].name;
    await moveCategory(db, (await byName(second)).id, 'up');
    expect((await activeNames()).slice(0, 2)).toEqual([second, first]);

    const before = await activeNames();
    await moveCategory(db, (await byName(second)).id, 'up');
    await moveCategory(db, (await byName(before.at(-1)!)).id, 'down');
    expect(await activeNames()).toEqual(before);
  });
});

describe('category options', () => {
  it('suggests the least-used palette colour, never grey', () => {
    expect(suggestCategoryColor([])).toBe(CATEGORICAL[0].light);
    const defaults = DEFAULT_CATEGORIES.map((c) => c.color);
    // Every hue is used once by the defaults except magenta and violet (twice): first once-used wins.
    expect(suggestCategoryColor(defaults)).toBe(CATEGORICAL[0].light);
    expect(suggestCategoryColor(CATEGORICAL.slice(0, 3).map((c) => c.light.toUpperCase()))).toBe(
      CATEGORICAL[3].light,
    );
  });

  it('offers every default icon', () => {
    for (const c of DEFAULT_CATEGORIES) expect(CATEGORY_ICONS).toContain(c.icon);
  });

  it('normalizes names', () => {
    expect(normalizeCategoryName('  Car \t insurance ')).toBe('Car insurance');
  });
});
