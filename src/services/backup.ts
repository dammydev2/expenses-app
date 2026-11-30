/**
 * Export (CSV / JSON backup) and restore, on the device.
 *
 * - Exports go through the share sheet (share-file.ts), so the user picks the
 *   destination: Google Drive, email, Files, etc.
 * - Restore replaces everything. Just before, the current data is saved to a private
 *   "before restore" file, so the last restore can be undone.
 * - A backup can be protected with a password (backup-crypto.ts). The password is never
 *   stored; restoring a protected file asks for it.
 * - File I/O and the share sheet aren't available on web; the screen hides them there.
 */
import { getRandomBytes } from 'expo-crypto';
import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import type { SQLiteDatabase } from 'expo-sqlite';

import { DATABASE_VERSION } from '@/db/migrations';
import { listExpensesForCsv, readBackupData, replaceAllData, setLastBackupAt } from '@/db/repos/backup';
import {
  BackupError,
  buildBackup,
  MAX_BACKUP_BYTES,
  parseBackup,
  summarizeBackup,
  type BackupFile,
  type BackupSummary,
} from '@/services/backup-format';
import {
  decryptBackupText,
  encryptBackupText,
  isEncryptedBackupText,
  NONCE_BYTES,
  SALT_BYTES,
} from '@/services/backup-crypto';
import { buildExpensesCsv } from '@/services/expense-csv';
import { refreshReminders } from '@/services/notifications';
import { writeAndShare } from '@/services/share-file';
import { undoDeleteStore } from '@/stores/undo-delete';
import { toISODate } from '@/utils/dates';

const SNAPSHOT_NAME = 'before-restore.json';

export const backupFileName = (now = new Date(), isProtected = false) =>
  `expense-tracker-backup-${toISODate(now)}${isProtected ? '-protected' : ''}.json`;
export const csvFileName = (now = new Date()) => `expenses-${toISODate(now)}.csv`;

/**
 * Full JSON backup → share sheet, encrypted with `password` if one is given.
 * Resolves when the share sheet closes.
 */
export async function shareBackup(
  db: SQLiteDatabase,
  { password, now = new Date() }: { password?: string; now?: Date } = {},
): Promise<BackupSummary> {
  const backup = buildBackup(await readBackupData(db), DATABASE_VERSION, now);
  const json = JSON.stringify(backup);
  const contents = password
    ? await encryptBackupText(json, password, {
        salt: getRandomBytes(SALT_BYTES),
        nonce: getRandomBytes(NONCE_BYTES),
      })
    : json;
  await writeAndShare(backupFileName(now, !!password), contents, 'json', 'Save your backup');
  await setLastBackupAt(db, backup.exportedAt);
  return summarizeBackup(backup);
}

/** All (non-deleted) expenses as CSV → share sheet. Returns how many rows were exported. */
export async function shareExpensesCsv(db: SQLiteDatabase, now = new Date()): Promise<number> {
  const rows = await listExpensesForCsv(db);
  if (rows.length === 0) throw new Error('There are no expenses to export yet.');
  await writeAndShare(csvFileName(now), buildExpensesCsv(rows), 'csv', 'Export expenses');
  return rows.length;
}

export type PickedBackup = { backup: BackupFile; summary: BackupSummary; fileName: string };
/** A password-protected backup, read but not opened yet: see openProtectedBackup(). */
export type ProtectedBackup = { protectedText: string; fileName: string };

const readBackup = (text: string, fileName: string): PickedBackup => {
  const backup = parseBackup(text);
  return { backup, summary: summarizeBackup(backup), fileName };
};

/**
 * Let the user choose a backup file and validate it. Nothing is changed yet.
 * Returns null if they cancel, or a ProtectedBackup that needs its password;
 * throws BackupError if the file isn't a valid backup.
 */
export async function pickBackupFile(): Promise<PickedBackup | ProtectedBackup | null> {
  // '*/*': Google Drive and some file managers report .json files as octet-stream or
  // text/plain, so filtering on application/json would hide real backups.
  const result = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true });
  if (result.canceled || !result.assets?.length) return null;

  const asset = result.assets[0];
  const file = new File(asset.uri);
  try {
    const size = asset.size ?? file.size;
    if (size > MAX_BACKUP_BYTES) throw new BackupError('This file is too large to be a backup.');
    const text = await file.text();
    if (isEncryptedBackupText(text)) return { protectedText: text, fileName: asset.name };
    return readBackup(text, asset.name);
  } finally {
    // The picker made a private copy; don't leave it lying around.
    try {
      if (file.exists) file.delete();
    } catch {
      // Not ours to delete (e.g. a content:// URI) — ignore.
    }
  }
}

/** Unlock a protected backup. Throws BackupError for a wrong password or a damaged file. */
export async function openProtectedBackup(
  picked: ProtectedBackup,
  password: string,
): Promise<PickedBackup> {
  return readBackup(await decryptBackupText(picked.protectedText, password), picked.fileName);
}

function snapshotFile(): File {
  return new File(Paths.document, SNAPSHOT_NAME);
}

/** Things that hold data from before the restore and must be reset afterwards. */
async function afterDataReplaced(db: SQLiteDatabase) {
  undoDeleteStore.set(null);
  await refreshReminders(db).catch((e) => console.warn('Could not reschedule reminders', e));
}

/** Replace all data with `backup`, keeping the current data so the restore can be undone. */
export async function restoreBackup(db: SQLiteDatabase, backup: BackupFile): Promise<void> {
  const snapshot = snapshotFile();
  snapshot.create({ overwrite: true });
  await snapshot.write(JSON.stringify(buildBackup(await readBackupData(db), DATABASE_VERSION)));

  await replaceAllData(db, backup.data);
  await afterDataReplaced(db);
}

/** When the data replaced by the last restore was saved, or null if there is nothing to undo. */
export async function getUndoableRestore(): Promise<BackupSummary | null> {
  const snapshot = snapshotFile();
  if (!snapshot.exists) return null;
  try {
    return summarizeBackup(parseBackup(await snapshot.text()));
  } catch {
    return null;
  }
}

/** Put back the data from before the last restore, then forget the snapshot. */
export async function undoLastRestore(db: SQLiteDatabase): Promise<void> {
  const snapshot = snapshotFile();
  if (!snapshot.exists) throw new Error('There is no restore to undo.');
  const previous = parseBackup(await snapshot.text());
  await replaceAllData(db, previous.data);
  snapshot.delete();
  await afterDataReplaced(db);
}

/** The user no longer needs to undo: delete the snapshot (it holds a full copy of old data). */
export function discardUndoableRestore(): void {
  const snapshot = snapshotFile();
  if (snapshot.exists) snapshot.delete();
}
