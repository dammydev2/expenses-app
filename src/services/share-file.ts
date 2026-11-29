/**
 * Hand a generated file to the system share sheet (Drive, email, Files, WhatsApp…).
 *
 * Files are written to a private cache folder that is emptied before every export,
 * so old copies of the user's data don't pile up on the phone.
 */
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

export type ShareKind = 'json' | 'csv' | 'xlsx' | 'pdf';

const TYPES: Record<ShareKind, { mimeType: string; UTI: string }> = {
  json: { mimeType: 'application/json', UTI: 'public.json' },
  csv: { mimeType: 'text/csv', UTI: 'public.comma-separated-values-text' },
  xlsx: {
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    UTI: 'org.openxmlformats.spreadsheetml.sheet',
  },
  pdf: { mimeType: 'application/pdf', UTI: 'com.adobe.pdf' },
};

/** An empty private folder for the file about to be shared. */
export function freshExportDir(): Directory {
  const dir = new Directory(Paths.cache, 'exports');
  if (dir.exists) dir.delete();
  dir.create({ intermediates: true });
  return dir;
}

async function assertCanShare() {
  if (!(await Sharing.isAvailableAsync())) {
    throw new Error('Sharing files is not available on this device.');
  }
}

/** Open the share sheet for a file that already exists. Resolves when the sheet closes. */
export async function shareExistingFile(file: File, kind: ShareKind, dialogTitle: string): Promise<void> {
  await assertCanShare();
  await Sharing.shareAsync(file.uri, { ...TYPES[kind], dialogTitle });
}

/**
 * Write `content` to `name` in the export folder, then open the share sheet.
 * Pass `encoding: 'base64'` when `content` is a base64 string of binary data.
 */
export async function writeAndShare(
  name: string,
  content: string | Uint8Array,
  kind: ShareKind,
  dialogTitle: string,
  encoding: 'utf8' | 'base64' = 'utf8',
): Promise<void> {
  await assertCanShare();
  const file = new File(freshExportDir(), name);
  file.create({ overwrite: true });
  await file.write(content, typeof content === 'string' ? { encoding } : undefined);
  await shareExistingFile(file, kind, dialogTitle);
}
