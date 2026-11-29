import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import * as ScreenCapture from 'expo-screen-capture';
import { useSQLiteContext } from 'expo-sqlite';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Alert, AppState, Platform, Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { countActiveExpenses } from '@/db/repos/backup';
import { getSettings, setSettings } from '@/db/repos/settings';
import { useTheme } from '@/hooks/use-theme';
import {
  APP_LOCK_ENABLED_KEY,
  APP_LOCK_OFFERED_KEY,
  APP_LOCK_TIMEOUT_KEY,
  HIDE_IN_RECENTS_KEY,
  OFFER_APP_LOCK_AFTER_EXPENSES,
  readAppLockSettings,
  shouldLockOnReturn,
  type AppLockSettings,
} from '@/services/app-lock';
import {
  authenticate,
  isDeviceSecure,
  unlockMethodLabel,
  type AuthOutcome,
} from '@/services/device-auth';

type AppLockContextValue = {
  settings: AppLockSettings;
  /** Saves and applies new lock settings. */
  update: (changes: Partial<AppLockSettings>) => Promise<void>;
  /** Shows the phone's unlock prompt without the app locking itself meanwhile. */
  authenticate: (promptMessage: string) => Promise<AuthOutcome>;
  /** After enough expenses, offers the lock once (if off and the phone has a screen lock). */
  offerOnce: () => Promise<void>;
};

const AppLockContext = createContext<AppLockContextValue | null>(null);

export function useAppLock(): AppLockContextValue {
  const value = useContext(AppLockContext);
  if (!value) throw new Error('useAppLock must be used inside <AppLockProvider>');
  return value;
}

const SCREEN_CAPTURE_KEY = 'app-lock';

/**
 * Wraps the app. When the lock is on, covers everything on launch and when the app comes
 * back after the chosen time away. Screens keep running underneath, so a notification tap
 * opens its screen behind the lock and it's there once unlocked.
 */
export function AppLockProvider({ children }: { children: ReactNode }) {
  const db = useSQLiteContext();
  const [settings, setLockSettings] = useState<AppLockSettings | null>(null);
  const [locked, setLocked] = useState(false);
  const settingsRef = useRef<AppLockSettings | null>(null);
  const backgroundedAt = useRef<number | null>(null);
  // The prompt itself can send the app to the background (Android PIN screen, iOS passcode):
  // ignore those, or unlocking would lock again.
  const authenticating = useRef(false);

  useEffect(() => {
    getSettings(db)
      .catch((e) => {
        console.warn('Could not read app lock settings', e);
        return {};
      })
      .then((rows) => {
        const initial = readAppLockSettings(rows);
        settingsRef.current = initial;
        setLockSettings(initial);
        setLocked(initial.enabled);
      });
  }, [db]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      const current = settingsRef.current;
      if (!current || authenticating.current) return;
      if (state === 'background') {
        backgroundedAt.current = Date.now();
        // Cover the screen now, so the app-switcher snapshot doesn't show the data.
        if (current.enabled && current.timeoutSeconds === 0) setLocked(true);
      } else if (state === 'active') {
        if (
          shouldLockOnReturn({
            settings: current,
            backgroundedAt: backgroundedAt.current,
            now: Date.now(),
          })
        ) {
          setLocked(true);
        }
        backgroundedAt.current = null;
      }
    });
    return () => subscription.remove();
  }, []);

  // Hide the app's content in the app switcher. iOS: blur while the lock is on.
  // Android: only through FLAG_SECURE, which also blocks screenshots, so it's its own switch.
  useEffect(() => {
    if (!settings || Platform.OS === 'web') return;
    const apply =
      Platform.OS === 'ios'
        ? settings.enabled
          ? ScreenCapture.enableAppSwitcherProtectionAsync(0.9)
          : ScreenCapture.disableAppSwitcherProtectionAsync()
        : settings.hideInRecents
          ? ScreenCapture.preventScreenCaptureAsync(SCREEN_CAPTURE_KEY)
          : ScreenCapture.allowScreenCaptureAsync(SCREEN_CAPTURE_KEY);
    apply.catch((e) => console.warn('Could not update app switcher protection', e));
  }, [settings]);

  const runAuth = useCallback(async (promptMessage: string) => {
    authenticating.current = true;
    try {
      return await authenticate(promptMessage);
    } finally {
      authenticating.current = false;
      backgroundedAt.current = null;
    }
  }, []);

  const update = useCallback(
    async (changes: Partial<AppLockSettings>) => {
      const next = { ...settingsRef.current!, ...changes };
      await setSettings(db, {
        [APP_LOCK_ENABLED_KEY]: next.enabled ? '1' : '0',
        [APP_LOCK_TIMEOUT_KEY]: String(next.timeoutSeconds),
        [HIDE_IN_RECENTS_KEY]: next.hideInRecents ? '1' : '0',
      });
      settingsRef.current = next;
      setLockSettings(next);
    },
    [db],
  );

  // Render nothing (the splash screen stays up, since AppReady hides it) until the settings
  // are read: the data must never flash before the lock screen.
  const offerOnce = useCallback(async () => {
    if (settingsRef.current?.enabled) return;
    if ((await getSettings(db))[APP_LOCK_OFFERED_KEY] === '1') return;
    if ((await countActiveExpenses(db)) < OFFER_APP_LOCK_AFTER_EXPENSES) return;
    if (!(await isDeviceSecure())) return;
    await setSettings(db, { [APP_LOCK_OFFERED_KEY]: '1' });
    Alert.alert(
      'Keep your spending private?',
      "Turn on the app lock to ask for your phone's fingerprint, face or screen lock when the app opens. You can change this any time in Settings → Security.",
      [
        { text: 'Not now', style: 'cancel' },
        {
          text: 'Turn on',
          onPress: async () => {
            if ((await runAuth('Turn on app lock')) === 'success') await update({ enabled: true });
          },
        },
      ],
    );
  }, [db, runAuth, update]);

  if (!settings) return null;
  // The React Compiler memoises this (reactCompiler is on in app.json).
  const value: AppLockContextValue = { settings, update, authenticate: runAuth, offerOnce };

  return (
    <AppLockContext.Provider value={value}>
      <View style={styles.flex}>
        <View
          style={styles.flex}
          importantForAccessibility={locked ? 'no-hide-descendants' : 'auto'}
          accessibilityElementsHidden={locked}>
          {children}
        </View>
        {locked ? (
          <LockScreen
            onAuthenticate={runAuth}
            onUnlocked={() => setLocked(false)}
            onDeviceLockRemoved={async () => {
              await update({ enabled: false });
              setLocked(false);
              Alert.alert(
                'App lock turned off',
                "Your phone no longer has a screen lock, so the app can't ask for it. Set one up in your phone's settings, then turn the app lock back on in Settings.",
              );
            }}
          />
        ) : null}
      </View>
    </AppLockContext.Provider>
  );
}

function LockScreen({
  onAuthenticate,
  onUnlocked,
  onDeviceLockRemoved,
}: {
  onAuthenticate: (promptMessage: string) => Promise<AuthOutcome>;
  onUnlocked: () => void;
  onDeviceLockRemoved: () => Promise<void>;
}) {
  const theme = useTheme();
  const [label, setLabel] = useState('Unlock');
  const [message, setMessage] = useState<string | null>(null);
  const busy = useRef(false);
  // Latest callbacks, so re-renders of the provider don't re-run the auto-prompt effect.
  const callbacks = useRef({ onAuthenticate, onUnlocked, onDeviceLockRemoved });
  useEffect(() => {
    callbacks.current = { onAuthenticate, onUnlocked, onDeviceLockRemoved };
  });

  const unlock = useCallback(async () => {
    if (busy.current || AppState.currentState !== 'active') return;
    busy.current = true;
    try {
      const outcome = await callbacks.current.onAuthenticate('Unlock Expense Tracker');
      setMessage(null);
      if (outcome === 'success') {
        callbacks.current.onUnlocked();
      } else if (outcome === 'no-device-lock' && !(await isDeviceSecure())) {
        await callbacks.current.onDeviceLockRemoved();
      } else if (outcome === 'failed') {
        setMessage("Couldn't confirm it's you. Try again.");
      }
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Couldn't open the unlock prompt.");
    } finally {
      busy.current = false;
    }
  }, []);

  // Ask straight away when the lock screen appears, and again each time the app comes back
  // from the background. Not after 'inactive': the iOS prompt itself makes the app
  // inactive, so cancelling it would show it again in a loop.
  useEffect(() => {
    unlockMethodLabel()
      .then(setLabel)
      .catch(() => {});
    let wentBackground = AppState.currentState !== 'active';
    const first = setTimeout(unlock, 0); // after mount, not inside the effect body

    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'background') {
        wentBackground = true;
      } else if (state === 'active') {
        if (wentBackground && !busy.current) unlock();
        wentBackground = false;
      }
    });
    return () => {
      clearTimeout(first);
      subscription.remove();
    };
  }, [unlock]);

  return (
    <View style={[StyleSheet.absoluteFill, styles.cover, { backgroundColor: theme.background }]}>
      <View style={[styles.badge, { backgroundColor: theme.backgroundElement }]}>
        <MaterialCommunityIcons name="lock" size={40} color={theme.tint} />
      </View>
      <ThemedText type="subtitle" style={styles.center}>
        Expense Tracker is locked
      </ThemedText>
      <ThemedText themeColor="textSecondary" style={styles.center}>
        Your spending is private. Unlock with your phone&apos;s fingerprint, face or screen lock.
      </ThemedText>
      <Pressable
        accessibilityRole="button"
        onPress={unlock}
        style={({ pressed }) => [
          styles.button,
          { backgroundColor: theme.tint, opacity: pressed ? 0.7 : 1 },
        ]}>
        <ThemedText type="smallBold" style={{ color: theme.onTint, fontSize: 16 }}>
          {label}
        </ThemedText>
      </Pressable>
      {message ? (
        <ThemedText accessibilityRole="alert" style={[styles.center, { color: theme.danger }]}>
          {message}
        </ThemedText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  cover: {
    zIndex: 1000,
    elevation: 1000,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.four,
    gap: Spacing.three,
  },
  badge: {
    width: 80,
    height: 80,
    borderRadius: 40,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.two,
  },
  center: {
    textAlign: 'center',
  },
  button: {
    marginTop: Spacing.three,
    minHeight: 52,
    alignSelf: 'stretch',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Spacing.two,
  },
});
