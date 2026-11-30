import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { SQLiteProvider } from 'expo-sqlite';
import { useEffect } from 'react';
import { useColorScheme } from 'react-native';

import { AppLockProvider } from '@/components/app-lock';
import { WelcomeGate } from '@/components/welcome';
import { migrateDbIfNeeded } from '@/db/migrations';
import { useNotificationObserver } from '@/hooks/use-notification-observer';
import { configureNotifications } from '@/services/notifications';
import { Colors } from '@/constants/theme';

export const DATABASE_NAME = 'expenses.db';

// Keep the native splash screen up until the database is open and migrated,
// instead of flashing a blank screen. Must be called at module scope.
SplashScreen.preventAutoHideAsync();
SplashScreen.setOptions({ duration: 300, fade: true });

/**
 * Rendered next to the navigator inside the provider, so it only mounts once the DB
 * is ready and the navigator exists (needed before opening a screen from a notification).
 */
function AppReady() {
  useEffect(() => {
    SplashScreen.hide();
    configureNotifications().catch((e) => console.warn('Notification setup failed', e));
  }, []);
  useNotificationObserver();
  return null;
}

/** Never leave the user stuck on the splash screen if the DB fails to open. */
function handleDatabaseError(error: Error): never {
  SplashScreen.hide();
  throw error;
}

export default function RootLayout() {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const colors = Colors[scheme];
  const navigationTheme = scheme === 'dark' ? DarkTheme : DefaultTheme;

  return (
    <ThemeProvider value={navigationTheme}>
      {/* Opens the DB and runs migrations before any screen renders. */}
      <SQLiteProvider
        databaseName={DATABASE_NAME}
        onInit={migrateDbIfNeeded}
        onError={handleDatabaseError}>
        {/* Covers the app with the lock screen when the app lock is on (off by default). */}
        <AppLockProvider>
          {/* First launch: "your data stays on this phone" until the user taps Got it. */}
          <WelcomeGate>
            <AppReady />
            <Stack
              screenOptions={{
                headerStyle: { backgroundColor: colors.background },
                headerTintColor: colors.text,
                headerShadowVisible: false,
                contentStyle: { backgroundColor: colors.background },
              }}>
              <Stack.Screen name="index" options={{ title: 'Expenses' }} />
              <Stack.Screen name="expense/new" options={{ title: 'Add expense' }} />
              <Stack.Screen name="expense/[id]" options={{ title: 'Edit expense' }} />
              <Stack.Screen name="summary" options={{ title: 'Summary' }} />
              <Stack.Screen name="review/[month]" options={{ title: 'Review month' }} />
              <Stack.Screen name="backup" options={{ title: 'Backup & export' }} />
              <Stack.Screen name="settings" options={{ title: 'Settings' }} />
              <Stack.Screen name="categories/index" options={{ title: 'Categories' }} />
              <Stack.Screen name="categories/new" options={{ title: 'New category' }} />
              <Stack.Screen name="categories/[id]" options={{ title: 'Edit category' }} />
              <Stack.Screen name="about" options={{ title: 'About & privacy' }} />
            </Stack>
          </WelcomeGate>
        </AppLockProvider>
      </SQLiteProvider>
    </ThemeProvider>
  );
}
