import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Switch, View } from 'react-native';

import { useAppLock } from '@/components/app-lock';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { APP_LOCK_TIMEOUTS, formatAppLockTimeout } from '@/services/app-lock';
import { isDeviceSecure } from '@/services/device-auth';

/** Settings → Security: app lock on/off, when to ask again, and (Android) hide in recents. */
export function AppLockSettings() {
  const theme = useTheme();
  const { settings, update, authenticate } = useAppLock();
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function toggle(enabled: boolean) {
    if (busy) return;
    setNotice(null);
    setBusy(true);
    try {
      if (enabled && !(await isDeviceSecure())) {
        setNotice(
          "Your phone has no screen lock. Set up a PIN, pattern, fingerprint or face unlock in your phone's settings first.",
        );
        return;
      }
      // Confirm it works before relying on it (on), and that it's really you (off).
      const outcome = await authenticate(enabled ? 'Turn on app lock' : 'Turn off app lock');
      if (outcome === 'success') {
        await update({ enabled });
      } else if (outcome === 'failed') {
        setNotice("Couldn't confirm it's you, so nothing changed.");
      }
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'Could not change the app lock');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <ThemedText type="smallBold" themeColor="textSecondary" style={styles.sectionLabel}>
        SECURITY
      </ThemedText>
      <View style={[styles.card, { backgroundColor: theme.backgroundElement }]}>
        <View style={styles.row}>
          <MaterialCommunityIcons name="lock-outline" size={24} color={theme.text} />
          <View style={styles.flex}>
            <ThemedText type="smallBold" style={styles.rowTitle}>
              App lock
            </ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {settings.enabled
                ? "Asks for your phone's fingerprint, face or screen lock when you open the app."
                : "Off. Turn on to ask for your phone's fingerprint, face or screen lock."}
            </ThemedText>
          </View>
          <Switch
            accessibilityLabel="App lock"
            value={settings.enabled}
            disabled={busy}
            onValueChange={toggle}
            trackColor={{ true: theme.tint, false: theme.border }}
            thumbColor={Platform.OS === 'android' ? theme.background : undefined}
          />
        </View>

        {settings.enabled ? (
          <>
            <View style={[styles.divider, { backgroundColor: theme.border }]} />
            <ThemedText type="smallBold" style={styles.rowTitle}>
              Lock again when away
            </ThemedText>
            <View accessibilityRole="radiogroup" style={styles.options}>
              {APP_LOCK_TIMEOUTS.map((seconds) => {
                const selected = settings.timeoutSeconds === seconds;
                return (
                  <Pressable
                    key={seconds}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: selected }}
                    onPress={() => update({ timeoutSeconds: seconds })}
                    style={({ pressed }) => [styles.option, { opacity: pressed ? 0.6 : 1 }]}>
                    <MaterialCommunityIcons
                      name={selected ? 'radiobox-marked' : 'radiobox-blank'}
                      size={22}
                      color={selected ? theme.tint : theme.textSecondary}
                    />
                    <ThemedText>{formatAppLockTimeout(seconds)}</ThemedText>
                  </Pressable>
                );
              })}
            </View>
            <ThemedText type="small" themeColor="textSecondary">
              How long the app can stay in the background before it asks again. It always asks when
              the app is started.
            </ThemedText>
          </>
        ) : null}

        {Platform.OS === 'android' ? (
          <>
            <View style={[styles.divider, { backgroundColor: theme.border }]} />
            <View style={styles.row}>
              <MaterialCommunityIcons name="eye-off-outline" size={24} color={theme.text} />
              <View style={styles.flex}>
                <ThemedText type="smallBold" style={styles.rowTitle}>
                  Hide in recent apps
                </ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  Shows a blank preview in the app switcher. Android also blocks screenshots of the
                  app while this is on.
                </ThemedText>
              </View>
              <Switch
                accessibilityLabel="Hide in recent apps"
                value={settings.hideInRecents}
                onValueChange={(hideInRecents) => update({ hideInRecents })}
                trackColor={{ true: theme.tint, false: theme.border }}
                thumbColor={theme.background}
              />
            </View>
          </>
        ) : null}
      </View>

      {notice ? (
        <ThemedText type="small" accessibilityLiveRegion="polite" style={{ color: theme.danger }}>
          {notice}
        </ThemedText>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  sectionLabel: {
    marginTop: Spacing.three,
    marginLeft: Spacing.one,
  },
  card: {
    padding: Spacing.three,
    borderRadius: Spacing.three,
    gap: Spacing.three,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  rowTitle: {
    fontSize: 16,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
  },
  options: {
    gap: Spacing.one,
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    minHeight: 40,
  },
});
