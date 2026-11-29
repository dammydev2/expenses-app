/**
 * App lock: settings and the "should we lock now?" rule (pure, unit-tested).
 * The device prompt lives in device-auth.ts, the lock screen in components/app-lock.tsx.
 *
 * Uses the phone's own unlock (fingerprint / face, falling back to the phone's PIN or
 * pattern): the app never sees or stores a secret. Off by default.
 */

export const APP_LOCK_ENABLED_KEY = 'app_lock_enabled';
export const APP_LOCK_TIMEOUT_KEY = 'app_lock_timeout_seconds';
/** Android only: FLAG_SECURE (blank in recent apps, but also blocks screenshots). */
export const HIDE_IN_RECENTS_KEY = 'hide_in_recents';

/** Set once the "Keep your spending private?" offer has been shown, so it's shown only once. */
export const APP_LOCK_OFFERED_KEY = 'app_lock_offered';
/** The offer appears after this many saved expenses (not on first launch: nothing to hide yet). */
export const OFFER_APP_LOCK_AFTER_EXPENSES = 5;

/** How long the app may stay in the background before it asks again. */
export const APP_LOCK_TIMEOUTS = [0, 60, 180, 300] as const;
export type AppLockTimeout = (typeof APP_LOCK_TIMEOUTS)[number];
export const DEFAULT_APP_LOCK_TIMEOUT: AppLockTimeout = 180;

export type AppLockSettings = {
  enabled: boolean;
  timeoutSeconds: AppLockTimeout;
  hideInRecents: boolean;
};

/** Settings rows → settings. Off by default; a broken timeout falls back to 3 minutes. */
export function readAppLockSettings(settings: Record<string, string | undefined>): AppLockSettings {
  const timeout = Number(settings[APP_LOCK_TIMEOUT_KEY]);
  return {
    enabled: settings[APP_LOCK_ENABLED_KEY] === '1',
    timeoutSeconds: (APP_LOCK_TIMEOUTS as readonly number[]).includes(timeout)
      ? (timeout as AppLockTimeout)
      : DEFAULT_APP_LOCK_TIMEOUT,
    hideInRecents: settings[HIDE_IN_RECENTS_KEY] === '1',
  };
}

/** "Immediately", "After 1 minute", "After 3 minutes"… */
export function formatAppLockTimeout(seconds: AppLockTimeout): string {
  if (seconds === 0) return 'Immediately';
  const minutes = seconds / 60;
  return `After ${minutes} minute${minutes === 1 ? '' : 's'}`;
}

/**
 * Whether coming back to the foreground should show the lock screen.
 * `backgroundedAt` is when the app last left the foreground (ms), or null if it hasn't.
 * A clock that went backwards (time zone / manual change) locks, to be safe.
 */
export function shouldLockOnReturn({
  settings,
  backgroundedAt,
  now,
}: {
  settings: AppLockSettings;
  backgroundedAt: number | null;
  now: number;
}): boolean {
  if (!settings.enabled || backgroundedAt === null) return false;
  const away = now - backgroundedAt;
  return away < 0 || away >= settings.timeoutSeconds * 1000;
}
