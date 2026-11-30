import {
  backupPasswordProblem,
  decryptBackupText,
  encryptBackupText,
  isEncryptedBackupText,
  NONCE_BYTES,
  SALT_BYTES,
  type ScryptParams,
} from '@/services/backup-crypto';
import { BackupError } from '@/services/backup-format';

// Cheap settings keep the tests fast; the format stores them, so decrypting reads them back.
const FAST: ScryptParams = { N: 2 ** 10, r: 8, p: 1 };
const random = () => ({
  salt: Uint8Array.from({ length: SALT_BYTES }, (_, i) => i + 1),
  nonce: Uint8Array.from({ length: NONCE_BYTES }, (_, i) => 100 + i),
});
const PLAIN = JSON.stringify({ format: 'expense-tracker-backup', note: 'Café €12,50 ✓' });

describe('password-protected backups', () => {
  it('round-trips with the right password, on any device', async () => {
    const sealed = await encryptBackupText(PLAIN, 'correct horse', random(), FAST);
    expect(isEncryptedBackupText(sealed)).toBe(true);
    expect(sealed).not.toContain('Café');
    await expect(decryptBackupText(sealed, 'correct horse')).resolves.toBe(PLAIN);
  });

  it('treats differently encoded but identical passwords the same', async () => {
    const composed = 'passéword'; // é as one character
    const decomposed = 'passéword'; // e + combining accent
    const sealed = await encryptBackupText(PLAIN, composed, random(), FAST);
    await expect(decryptBackupText(sealed, decomposed)).resolves.toBe(PLAIN);
  });

  it('rejects a wrong password with a message for the user', async () => {
    const sealed = await encryptBackupText(PLAIN, 'correct horse', random(), FAST);
    await expect(decryptBackupText(sealed, 'wrong horse')).rejects.toThrow(BackupError);
    await expect(decryptBackupText(sealed, 'wrong horse')).rejects.toThrow(/password isn't right/);
  });

  it('detects a changed file or changed settings', async () => {
    const sealed = JSON.parse(await encryptBackupText(PLAIN, 'correct horse', random(), FAST));
    const flipped = {
      ...sealed,
      data: (sealed.data[0] === 'A' ? 'B' : 'A') + sealed.data.slice(1),
    };
    await expect(decryptBackupText(JSON.stringify(flipped), 'correct horse')).rejects.toThrow(
      BackupError,
    );
    const weaker = { ...sealed, kdf: { ...sealed.kdf, r: 1 } };
    await expect(decryptBackupText(JSON.stringify(weaker), 'correct horse')).rejects.toThrow(
      BackupError,
    );
  });

  it('refuses damaged or unknown envelopes', async () => {
    await expect(decryptBackupText('not json', 'x')).rejects.toThrow(/damaged/);
    const sealed = JSON.parse(await encryptBackupText(PLAIN, 'correct horse', random(), FAST));
    const huge = { ...sealed, kdf: { ...sealed.kdf, N: 2 ** 24 } };
    await expect(decryptBackupText(JSON.stringify(huge), 'correct horse')).rejects.toThrow(
      /damaged/,
    );
    const future = { ...sealed, formatVersion: 99 };
    await expect(decryptBackupText(JSON.stringify(future), 'correct horse')).rejects.toThrow(
      /newer version/,
    );
  });

  it('tells normal backups apart', () => {
    expect(isEncryptedBackupText(PLAIN)).toBe(false);
    expect(isEncryptedBackupText('garbage')).toBe(false);
  });

  it('checks new passwords', () => {
    expect(backupPasswordProblem('short', 'short')).toMatch(/at least 8/);
    expect(backupPasswordProblem('long enough', 'long enougj')).toMatch(/don't match/);
    expect(backupPasswordProblem('long enough', 'long enough')).toBeNull();
  });
});
