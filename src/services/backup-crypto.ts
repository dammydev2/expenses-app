/**
 * Password-protected backups (pure, unit-tested).
 *
 * A protected backup is a small JSON "envelope" around the normal backup file
 * (backup-format.ts), encrypted with a password the user chooses:
 *  - scrypt turns the password and a random salt into a 256-bit key. The cost settings
 *    are stored in the file, so they can be raised later without breaking old backups.
 *  - AES-256-GCM encrypts the backup. GCM also detects a wrong password or a changed file.
 *  - The envelope's header (format, version, scrypt settings) is authenticated too, so it
 *    can't be swapped for weaker settings without the decryption failing.
 *
 * The key comes only from the password, never from the phone, so the backup opens on any
 * phone. Nothing about the password is stored: a forgotten password can't be recovered.
 *
 * Pure JavaScript (@noble/ciphers, @noble/hashes): no native module, works the same on
 * Android, iOS and in tests. The random salt and nonce are passed in by the caller.
 */
import { gcm } from '@noble/ciphers/aes.js';
import { bytesToUtf8, utf8ToBytes } from '@noble/ciphers/utils.js';
import { scryptAsync } from '@noble/hashes/scrypt.js';

import { BackupError } from '@/services/backup-format';

export const ENCRYPTED_BACKUP_FORMAT = 'expense-tracker-backup-encrypted';
export const ENCRYPTED_BACKUP_FORMAT_VERSION = 1;
export const MIN_BACKUP_PASSWORD_LENGTH = 8;
export const SALT_BYTES = 16;
export const NONCE_BYTES = 12;

export type ScryptParams = { N: number; r: number; p: number };

/**
 * 2^15 × 8: about 32 MB of memory and a second or two on a phone. Phones run this in
 * JavaScript, so higher costs would make saving and restoring painfully slow.
 */
export const DEFAULT_SCRYPT: ScryptParams = { N: 2 ** 15, r: 8, p: 1 };

export type EncryptedBackup = {
  format: typeof ENCRYPTED_BACKUP_FORMAT;
  formatVersion: number;
  kdf: { name: 'scrypt'; salt: string } & ScryptParams;
  cipher: 'aes-256-gcm';
  nonce: string;
  /** Base64 of the encrypted backup JSON followed by the 16-byte GCM tag. */
  data: string;
};

/** Whether a password is acceptable for a new backup; the problem, phrased for the user. */
export function backupPasswordProblem(password: string, confirmation: string): string | null {
  if (password.length < MIN_BACKUP_PASSWORD_LENGTH) {
    return `Use at least ${MIN_BACKUP_PASSWORD_LENGTH} characters.`;
  }
  if (password !== confirmation) return "The passwords don't match.";
  return null;
}

/** True for a protected backup; cheap check before parsing the whole file. */
export function isEncryptedBackupText(text: string): boolean {
  if (!text.trimStart().startsWith('{')) return false;
  try {
    return (JSON.parse(text) as { format?: unknown })?.format === ENCRYPTED_BACKUP_FORMAT;
  } catch {
    return false;
  }
}

export async function encryptBackupText(
  plaintext: string,
  password: string,
  random: { salt: Uint8Array; nonce: Uint8Array },
  params: ScryptParams = DEFAULT_SCRYPT,
): Promise<string> {
  if (random.salt.length !== SALT_BYTES || random.nonce.length !== NONCE_BYTES) {
    throw new Error('Invalid salt or nonce length');
  }
  const header: Omit<EncryptedBackup, 'data'> = {
    format: ENCRYPTED_BACKUP_FORMAT,
    formatVersion: ENCRYPTED_BACKUP_FORMAT_VERSION,
    kdf: { name: 'scrypt', salt: toBase64(random.salt), ...params },
    cipher: 'aes-256-gcm',
    nonce: toBase64(random.nonce),
  };
  const key = await deriveKey(password, random.salt, params);
  const sealed = gcm(key, random.nonce, headerBytes(header)).encrypt(utf8ToBytes(plaintext));
  const envelope: EncryptedBackup = { ...header, data: toBase64(sealed) };
  return JSON.stringify(envelope);
}

/** The backup JSON inside a protected backup. Throws BackupError for a wrong password. */
export async function decryptBackupText(text: string, password: string): Promise<string> {
  const envelope = parseEnvelope(text);
  const { salt, name: _name, ...params } = envelope.kdf;
  const saltBytes = fromBase64(salt);
  const key = await deriveKey(password, saltBytes, params);
  const { data: _data, ...header } = envelope;
  let plain: Uint8Array;
  try {
    plain = gcm(key, fromBase64(envelope.nonce), headerBytes(header)).decrypt(
      fromBase64(envelope.data),
    );
  } catch {
    throw new BackupError("That password isn't right, or the file was changed after it was saved.");
  }
  return bytesToUtf8(plain);
}

function parseEnvelope(text: string): EncryptedBackup {
  const damaged = () => new BackupError('This protected backup is damaged and can’t be opened.');
  let json: Partial<EncryptedBackup>;
  try {
    json = JSON.parse(text);
  } catch {
    throw damaged();
  }
  if (json?.format !== ENCRYPTED_BACKUP_FORMAT) throw damaged();
  if (json.formatVersion !== ENCRYPTED_BACKUP_FORMAT_VERSION) {
    throw new BackupError(
      'This backup was made by a newer version of the app. Update the app first.',
    );
  }
  const kdf = json.kdf;
  const validParams =
    kdf?.name === 'scrypt' &&
    typeof kdf.salt === 'string' &&
    isInt(kdf.N) &&
    kdf.N >= 2 ** 10 &&
    kdf.N <= 2 ** 20 &&
    (kdf.N & (kdf.N - 1)) === 0 &&
    isInt(kdf.r) &&
    kdf.r >= 1 &&
    kdf.r <= 32 &&
    isInt(kdf.p) &&
    kdf.p >= 1 &&
    kdf.p <= 4;
  if (
    !validParams ||
    json.cipher !== 'aes-256-gcm' ||
    typeof json.nonce !== 'string' ||
    typeof json.data !== 'string'
  ) {
    throw damaged();
  }
  return json as EncryptedBackup;
}

const isInt = (n: unknown): n is number => Number.isInteger(n);

function deriveKey(password: string, salt: Uint8Array, params: ScryptParams): Promise<Uint8Array> {
  // NFKC: the same password typed on different keyboards gives the same key.
  return scryptAsync(password.normalize('NFKC'), salt, { ...params, dkLen: 32 });
}

/** The authenticated header: fixed key order, so it's identical when decrypting. */
function headerBytes(header: Omit<EncryptedBackup, 'data'>): Uint8Array {
  const { format, formatVersion, kdf, cipher, nonce } = header;
  return utf8ToBytes(
    JSON.stringify([format, formatVersion, kdf.name, kdf.salt, kdf.N, kdf.r, kdf.p, cipher, nonce]),
  );
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function fromBase64(text: string): Uint8Array {
  let binary: string;
  try {
    binary = atob(text);
  } catch {
    throw new BackupError('This protected backup is damaged and can’t be opened.');
  }
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}
