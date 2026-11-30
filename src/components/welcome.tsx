import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState, type ComponentProps, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PrivacyNotice } from '@/components/privacy-notice';
import { ThemedText } from '@/components/themed-text';
import { PRIVACY_NOTICE_VERSION, WELCOME_POINTS } from '@/constants/privacy-notice';
import { Spacing } from '@/constants/theme';
import { getSettings, setSettings } from '@/db/repos/settings';
import { useTheme } from '@/hooks/use-theme';

/** Holds the version of the notice the user last tapped "Got it" on. */
export const WELCOME_SEEN_KEY = 'welcome_seen_version';

type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];

/**
 * First launch (and after a notice change that bumps PRIVACY_NOTICE_VERSION): covers the
 * app with "your data stays on this phone" until the user taps Got it. Not a legal
 * acceptance: just making sure nobody is surprised that losing the phone loses the data.
 */
export function WelcomeGate({ children }: { children: ReactNode }) {
  const db = useSQLiteContext();
  // null while reading: keep the app covered, so it doesn't flash before the welcome.
  const [show, setShow] = useState<boolean | null>(null);

  useEffect(() => {
    getSettings(db)
      .then((settings) => setShow(Number(settings[WELCOME_SEEN_KEY] ?? 0) < PRIVACY_NOTICE_VERSION))
      .catch((e) => {
        console.warn('Could not read welcome state', e);
        setShow(false);
      });
  }, [db]);

  // Only "Got it" records the welcome as seen: closing the app (or reading the full
  // notice) without tapping it shows the welcome again on the next launch.
  async function dismiss() {
    setShow(false);
    await setSettings(db, { [WELCOME_SEEN_KEY]: String(PRIVACY_NOTICE_VERSION) }).catch((e) =>
      console.warn('Could not save welcome state', e),
    );
  }

  return (
    <View style={styles.flex}>
      <View
        style={styles.flex}
        importantForAccessibility={show !== false ? 'no-hide-descendants' : 'auto'}
        accessibilityElementsHidden={show !== false}>
        {children}
      </View>
      {show === null ? <BlankCover /> : null}
      {show ? <Welcome onDone={dismiss} /> : null}
    </View>
  );
}

function BlankCover() {
  const theme = useTheme();
  return (
    <View style={[StyleSheet.absoluteFill, styles.cover, { backgroundColor: theme.background }]} />
  );
}

function Welcome({ onDone }: { onDone: () => void }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [showFullNotice, setShowFullNotice] = useState(false);

  return (
    <View style={[StyleSheet.absoluteFill, styles.cover, { backgroundColor: theme.background }]}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + Spacing.five, paddingBottom: Spacing.four },
        ]}>
        <View style={[styles.badge, { backgroundColor: theme.backgroundElement }]}>
          <MaterialCommunityIcons name="shield-lock-outline" size={40} color={theme.tint} />
        </View>
        <ThemedText type="subtitle" accessibilityRole="header" style={styles.center}>
          Welcome to Expense Tracker
        </ThemedText>
        <ThemedText themeColor="textSecondary" style={styles.center}>
          Before you start, how your data is kept:
        </ThemedText>

        {WELCOME_POINTS.map((point) => (
          <View key={point.title} style={styles.point}>
            <MaterialCommunityIcons name={point.icon as IconName} size={28} color={theme.tint} />
            <View style={styles.flex}>
              <ThemedText type="smallBold" style={styles.pointTitle}>
                {point.title}
              </ThemedText>
              <ThemedText themeColor="textSecondary" style={styles.pointText}>
                {point.text}
              </ThemedText>
            </View>
          </View>
        ))}
        {showFullNotice ? (
          <View style={[styles.fullNotice, { borderTopColor: theme.border }]}>
            <PrivacyNotice />
          </View>
        ) : null}
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + Spacing.three }]}>
        <Pressable
          accessibilityRole="button"
          onPress={onDone}
          style={({ pressed }) => [
            styles.button,
            { backgroundColor: theme.tint, opacity: pressed ? 0.7 : 1 },
          ]}>
          <ThemedText type="smallBold" style={{ color: theme.onTint, fontSize: 16 }}>
            Got it
          </ThemedText>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: showFullNotice }}
          onPress={() => setShowFullNotice((shown) => !shown)}
          style={styles.readMore}>
          <ThemedText type="smallBold" style={{ color: theme.tint }}>
            {showFullNotice ? 'Hide the full privacy notice' : 'Read the full privacy notice'}
          </ThemedText>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  cover: {
    zIndex: 900,
    elevation: 900,
  },
  content: {
    paddingHorizontal: Spacing.four,
    gap: Spacing.four,
  },
  badge: {
    alignSelf: 'center',
    width: 80,
    height: 80,
    borderRadius: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  center: {
    textAlign: 'center',
  },
  point: {
    flexDirection: 'row',
    gap: Spacing.three,
    alignItems: 'flex-start',
  },
  pointTitle: {
    fontSize: 16,
    marginBottom: Spacing.half,
  },
  pointText: {
    fontSize: 15,
    lineHeight: 21,
  },
  footer: {
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.two,
    gap: Spacing.one,
  },
  button: {
    minHeight: 52,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Spacing.two,
  },
  fullNotice: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: Spacing.four,
  },
  readMore: {
    alignItems: 'center',
    paddingVertical: Spacing.three,
  },
});
