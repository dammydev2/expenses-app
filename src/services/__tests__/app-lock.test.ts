import {
  APP_LOCK_ENABLED_KEY,
  APP_LOCK_TIMEOUT_KEY,
  DEFAULT_APP_LOCK_TIMEOUT,
  HIDE_IN_RECENTS_KEY,
  formatAppLockTimeout,
  readAppLockSettings,
  shouldLockOnReturn,
  type AppLockSettings,
} from '@/services/app-lock';

describe('readAppLockSettings', () => {
  it('is off by default, asking again after 3 minutes', () => {
    expect(readAppLockSettings({})).toEqual({
      enabled: false,
      timeoutSeconds: 180,
      hideInRecents: false,
    });
    expect(DEFAULT_APP_LOCK_TIMEOUT).toBe(180);
  });

  it('reads stored values and falls back on a broken timeout', () => {
    expect(
      readAppLockSettings({
        [APP_LOCK_ENABLED_KEY]: '1',
        [APP_LOCK_TIMEOUT_KEY]: '0',
        [HIDE_IN_RECENTS_KEY]: '1',
      }),
    ).toEqual({ enabled: true, timeoutSeconds: 0, hideInRecents: true });
    expect(readAppLockSettings({ [APP_LOCK_TIMEOUT_KEY]: '42' }).timeoutSeconds).toBe(180);
    expect(readAppLockSettings({ [APP_LOCK_TIMEOUT_KEY]: 'abc' }).timeoutSeconds).toBe(180);
  });
});

describe('shouldLockOnReturn', () => {
  const on = (timeoutSeconds: AppLockSettings['timeoutSeconds']): AppLockSettings => ({
    enabled: true,
    timeoutSeconds,
    hideInRecents: false,
  });
  const now = 1_000_000_000;

  it('never locks when the lock is off or the app never left', () => {
    expect(
      shouldLockOnReturn({ settings: { ...on(0), enabled: false }, backgroundedAt: now - 999_999, now }),
    ).toBe(false);
    expect(shouldLockOnReturn({ settings: on(0), backgroundedAt: null, now })).toBe(false);
  });

  it('locks once the time away reaches the timeout', () => {
    expect(shouldLockOnReturn({ settings: on(180), backgroundedAt: now - 179_999, now })).toBe(false);
    expect(shouldLockOnReturn({ settings: on(180), backgroundedAt: now - 180_000, now })).toBe(true);
    expect(shouldLockOnReturn({ settings: on(0), backgroundedAt: now, now })).toBe(true);
  });

  it('locks when the clock went backwards', () => {
    expect(shouldLockOnReturn({ settings: on(300), backgroundedAt: now + 60_000, now })).toBe(true);
  });
});

it('formats the timeout choices', () => {
  expect(formatAppLockTimeout(0)).toBe('Immediately');
  expect(formatAppLockTimeout(60)).toBe('After 1 minute');
  expect(formatAppLockTimeout(300)).toBe('After 5 minutes');
});
