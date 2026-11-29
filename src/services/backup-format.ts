/**
 * The JSON backup file: its shape, and strict validation of files being restored
 * (pure, unit-tested). Nothing from a backup file reaches the database unless it
 * passes parseBackup().
 *
 * FORMAT RULES
 *  - `formatVersion` describes this file layout, not the database schema. Bump it only
 *    when the layout changes, and keep parseBackup() able to read every older version.
 *  - Amounts are integer cents, dates are local 'YYYY-MM-DD', months 'YYYY-MM'
 *    (the same conventions as the database).
 *  - Soft-deleted expenses are included (with `deletedAt`), so a restore is exact.
 */
import { MAX_NOTE_LENGTH } from '@/db/repos/expenses';
import { isValidISODate, isValidYearMonth } from '@/utils/dates';
import { MAX_AMOUNT_CENTS } from '@/utils/money';

export const BACKUP_FORMAT = 'expense-tracker-backup';
export const BACKUP_FORMAT_VERSION = 1;

/** Refuse anything bigger before parsing. ~100k expenses is roughly 25 MB. */
export const MAX_BACKUP_BYTES = 50 * 1024 * 1024;

export type BackupCategory = {
  id: string;
  name: string;
  icon: string;
  color: string;
  sortOrder: number;
  isArchived: boolean;
  createdAt: string;
  updatedAt: string;
};

export type BackupExpense = {
  id: string;
  amountCents: number;
  currency: string;
  categoryId: string;
  spentOn: string;
  note: string | null;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
};

export type BackupMonthClosure = {
  month: string;
  closedAt: string;
  totalCents: number;
  isLocked: boolean;
};

export type BackupData = {
  categories: BackupCategory[];
  expenses: BackupExpense[];
  monthClosures: BackupMonthClosure[];
  settings: Record<string, string>;
};

export type BackupFile = {
  format: typeof BACKUP_FORMAT;
  formatVersion: number;
  /** Database schema version of the app that wrote the file (informational). */
  schemaVersion: number;
  exportedAt: string;
  data: BackupData;
};

export type BackupSummary = {
  exportedAt: string;
  expenseCount: number; // not deleted
  categoryCount: number;
  closedMonthCount: number;
  firstDay: string | null;
  lastDay: string | null;
};

/** A problem with a backup file, phrased for the user. */
export class BackupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BackupError';
  }
}

export function buildBackup(data: BackupData, schemaVersion: number, now = new Date()): BackupFile {
  return {
    format: BACKUP_FORMAT,
    formatVersion: BACKUP_FORMAT_VERSION,
    schemaVersion,
    exportedAt: now.toISOString(),
    data,
  };
}

export function summarizeBackup(backup: BackupFile): BackupSummary {
  const days = backup.data.expenses
    .filter((e) => e.deletedAt === null)
    .map((e) => e.spentOn)
    .sort();
  return {
    exportedAt: backup.exportedAt,
    expenseCount: days.length,
    categoryCount: backup.data.categories.filter((c) => !c.isArchived).length,
    closedMonthCount: backup.data.monthClosures.length,
    firstDay: days[0] ?? null,
    lastDay: days[days.length - 1] ?? null,
  };
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

type Obj = Record<string, unknown>;

const isObject = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isTimestamp = (v: unknown): v is string =>
  typeof v === 'string' && v.length <= 40 && !Number.isNaN(Date.parse(v));
const isId = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(v);
const isShortText = (v: unknown, max: number): v is string =>
  typeof v === 'string' && v.trim().length > 0 && v.length <= max;

function fail(what: string, index: number, problem: string): never {
  throw new BackupError(`This backup is damaged: ${what} ${index + 1} ${problem}.`);
}

function readCategory(raw: unknown, i: number): BackupCategory {
  if (!isObject(raw)) fail('category', i, 'is not an object');
  const { id, name, icon, color, sortOrder, isArchived, createdAt, updatedAt } = raw;
  if (!isId(id)) fail('category', i, 'has an invalid id');
  if (!isShortText(name, 50)) fail('category', i, 'has an invalid name');
  if (typeof icon !== 'string' || !/^[a-z0-9-]{1,60}$/.test(icon)) fail('category', i, 'has an invalid icon');
  if (typeof color !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(color)) fail('category', i, 'has an invalid colour');
  if (!Number.isInteger(sortOrder)) fail('category', i, 'has an invalid sort order');
  if (typeof isArchived !== 'boolean') fail('category', i, 'has an invalid archived flag');
  if (!isTimestamp(createdAt) || !isTimestamp(updatedAt)) fail('category', i, 'has an invalid timestamp');
  return { id, name, icon, color, sortOrder: sortOrder as number, isArchived, createdAt, updatedAt };
}

function readExpense(raw: unknown, i: number): BackupExpense {
  if (!isObject(raw)) fail('expense', i, 'is not an object');
  const { id, amountCents, currency, categoryId, spentOn, note, createdAt, updatedAt, deletedAt } = raw;
  if (!isId(id)) fail('expense', i, 'has an invalid id');
  if (!Number.isInteger(amountCents) || (amountCents as number) <= 0 || (amountCents as number) > MAX_AMOUNT_CENTS) {
    fail('expense', i, 'has an invalid amount');
  }
  if (typeof currency !== 'string' || !/^[A-Z]{3}$/.test(currency)) fail('expense', i, 'has an invalid currency');
  if (!isId(categoryId)) fail('expense', i, 'has an invalid category');
  if (typeof spentOn !== 'string' || !isValidISODate(spentOn)) fail('expense', i, 'has an invalid date');
  if (note !== null && (typeof note !== 'string' || note.length > MAX_NOTE_LENGTH)) {
    fail('expense', i, 'has an invalid note');
  }
  if (!isTimestamp(createdAt) || !isTimestamp(updatedAt)) fail('expense', i, 'has an invalid timestamp');
  if (deletedAt !== null && !isTimestamp(deletedAt)) fail('expense', i, 'has an invalid deleted date');
  return {
    id,
    amountCents: amountCents as number,
    currency,
    categoryId,
    spentOn,
    note: note === '' ? null : (note as string | null),
    createdAt,
    updatedAt,
    deletedAt: deletedAt as string | null,
  };
}

function readClosure(raw: unknown, i: number): BackupMonthClosure {
  if (!isObject(raw)) fail('closed month', i, 'is not an object');
  const { month, closedAt, totalCents, isLocked } = raw;
  if (typeof month !== 'string' || !isValidYearMonth(month)) fail('closed month', i, 'has an invalid month');
  if (!isTimestamp(closedAt)) fail('closed month', i, 'has an invalid date');
  if (!Number.isInteger(totalCents) || (totalCents as number) < 0) fail('closed month', i, 'has an invalid total');
  if (typeof isLocked !== 'boolean') fail('closed month', i, 'has an invalid locked flag');
  return { month, closedAt, totalCents: totalCents as number, isLocked };
}

function readSettings(raw: unknown): Record<string, string> {
  if (!isObject(raw)) throw new BackupError('This backup is damaged: settings are missing.');
  const settings: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (!/^[a-z_]{1,40}$/.test(key) || typeof value !== 'string' || value.length > 200) {
      throw new BackupError(`This backup is damaged: the setting "${key.slice(0, 40)}" is invalid.`);
    }
    settings[key] = value;
  }
  return settings;
}

function readArray<T>(raw: unknown, name: string, read: (item: unknown, i: number) => T): T[] {
  if (!Array.isArray(raw)) throw new BackupError(`This backup is damaged: ${name} are missing.`);
  return raw.map(read);
}

function assertUnique(ids: string[], what: string) {
  const seen = new Set<string>();
  for (const id of ids) {
    if (seen.has(id)) throw new BackupError(`This backup is damaged: two ${what} have the same id.`);
    seen.add(id);
  }
}

/** Parse and fully validate a backup file. Throws BackupError with a user-facing message. */
export function parseBackup(text: string): BackupFile {
  let json: unknown;
  try {
    json = JSON.parse(text.replace(/^﻿/, ''));
  } catch {
    throw new BackupError("This file isn't a backup from Expense Tracker (it isn't valid JSON).");
  }
  if (!isObject(json) || json.format !== BACKUP_FORMAT) {
    throw new BackupError("This file isn't a backup from Expense Tracker.");
  }
  const { formatVersion, schemaVersion, exportedAt, data } = json;
  if (!Number.isInteger(formatVersion) || (formatVersion as number) < 1) {
    throw new BackupError('This backup is damaged: its version is missing.');
  }
  if ((formatVersion as number) > BACKUP_FORMAT_VERSION) {
    throw new BackupError('This backup was made by a newer version of the app. Update the app, then try again.');
  }
  if (!isTimestamp(exportedAt)) throw new BackupError('This backup is damaged: its date is missing.');
  if (!isObject(data)) throw new BackupError('This backup is damaged: it has no data.');

  const categories = readArray(data.categories, 'categories', readCategory);
  const expenses = readArray(data.expenses, 'expenses', readExpense);
  const monthClosures = readArray(data.monthClosures, 'closed months', readClosure);
  const settings = readSettings(data.settings);

  if (categories.length === 0) throw new BackupError('This backup is damaged: it has no categories.');
  assertUnique(categories.map((c) => c.id), 'categories');
  assertUnique(expenses.map((e) => e.id), 'expenses');
  assertUnique(monthClosures.map((c) => c.month), 'closed months');

  const categoryIds = new Set(categories.map((c) => c.id));
  const orphan = expenses.findIndex((e) => !categoryIds.has(e.categoryId));
  if (orphan !== -1) fail('expense', orphan, 'points to a category that is not in the backup');

  return {
    format: BACKUP_FORMAT,
    formatVersion: formatVersion as number,
    schemaVersion: Number.isInteger(schemaVersion) ? (schemaVersion as number) : 0,
    exportedAt,
    data: { categories, expenses, monthClosures, settings },
  };
}
