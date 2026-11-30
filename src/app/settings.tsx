import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppLockSettings } from '@/components/app-lock-settings';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { getSettings, setSettings } from '@/db/repos/settings';
import { useTheme } from '@/hooks/use-theme';
import {
  DAILY_REMINDER_ENABLED_KEY,
  DAILY_REMINDER_TIME_KEY,
  formatReminderTime,
  readDailyReminderSettings,
  serializeReminderTime,
  type DailyReminderSettings,
  type ReminderTime,
} from '@/services/daily-reminder';
import {
  hasNotificationPermission,
  refreshDailyReminders,
  requestNotificationPermissionIfUndecided,
  sendTestDailyReminder,
} from '@/services/notifications';

const timeAsDate = (t: ReminderTime) => new Date(2000, 0, 1, t.hour, t.minute);

export default function SettingsScreen() {
  const db = useSQLiteContext();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [reminder, setReminder] = useState<DailyReminderSettings | null>(null);
  const [permitted, setPermitted] = useState(true);
  const [showIosPicker, setShowIosPicker] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [settings, granted] = await Promise.all([
      getSettings(db),
      Platform.OS === 'web' ? Promise.resolve(false) : hasNotificationPermission(),
    ]);
    setReminder(readDailyReminderSettings(settings));
    setPermitted(granted);
  }, [db]);

  // Reload on focus: the user may come back from Android settings having allowed notifications.
  useFocusEffect(
    useCallback(() => {
      load().catch((e) => setNotice(e instanceof Error ? e.message : 'Could not load settings'));
    }, [load]),
  );

  async function save(next: DailyReminderSettings) {
    setReminder(next);
    setNotice(null);
    try {
      await setSettings(db, {
        [DAILY_REMINDER_ENABLED_KEY]: next.enabled ? '1' : '0',
        [DAILY_REMINDER_TIME_KEY]: serializeReminderTime(next.time),
      });
      // Turning it on is the moment to ask for permission, if it was never asked.
      const granted = next.enabled ? await requestNotificationPermissionIfUndecided() : permitted;
      setPermitted(granted);
      await refreshDailyReminders(db);
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'Could not save the reminder');
    }
  }

  function pickTime() {
    if (!reminder) return;
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value: timeAsDate(reminder.time),
        mode: 'time',
        onValueChange: (_event, date) =>
          save({ ...reminder, time: { hour: date.getHours(), minute: date.getMinutes() } }),
      });
    } else {
      setShowIosPicker((visible) => !visible);
    }
  }

  if (!reminder) return <ActivityIndicator style={styles.loading} />;
  const timeLabel = formatReminderTime(reminder.time);

  return (
    <ScrollView
      style={{ backgroundColor: theme.background }}
      contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + Spacing.five }]}>
      <ThemedText type="smallBold" themeColor="textSecondary" style={styles.sectionLabel}>
        DAILY REMINDER
      </ThemedText>
      <View style={[styles.card, { backgroundColor: theme.backgroundElement }]}>
        <View style={styles.row}>
          <MaterialCommunityIcons name="bell-ring-outline" size={24} color={theme.text} />
          <View style={styles.flex}>
            <ThemedText type="smallBold" style={styles.rowTitle}>
              Remind me to log expenses
            </ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {reminder.enabled
                ? `Every day at ${timeLabel}, only if you haven't added an expense for that day yet.`
                : 'Off. You won’t get a daily reminder.'}
            </ThemedText>
          </View>
          <Switch
            accessibilityLabel="Daily reminder"
            value={reminder.enabled}
            onValueChange={(enabled) => save({ ...reminder, enabled })}
            trackColor={{ true: theme.tint, false: theme.border }}
            thumbColor={Platform.OS === 'android' ? theme.background : undefined}
          />
        </View>

        <View style={[styles.divider, { backgroundColor: theme.border }]} />

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Reminder time: ${timeLabel}. Change`}
          accessibilityState={{ disabled: !reminder.enabled }}
          disabled={!reminder.enabled}
          onPress={pickTime}
          style={({ pressed }) => [styles.row, { opacity: !reminder.enabled ? 0.45 : pressed ? 0.6 : 1 }]}>
          <MaterialCommunityIcons name="clock-outline" size={24} color={theme.text} />
          <ThemedText type="smallBold" style={[styles.flex, styles.rowTitle]}>
            Time
          </ThemedText>
          <ThemedText type="smallBold" style={{ color: theme.tint, fontSize: 16 }}>
            {timeLabel}
          </ThemedText>
        </Pressable>
        {Platform.OS === 'ios' && showIosPicker && reminder.enabled ? (
          <DateTimePicker
            value={timeAsDate(reminder.time)}
            mode="time"
            display="spinner"
            onValueChange={(_event, date) =>
              save({ ...reminder, time: { hour: date.getHours(), minute: date.getMinutes() } })
            }
          />
        ) : null}
      </View>

      {reminder.enabled && !permitted && Platform.OS !== 'web' ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => Linking.openSettings()}
          style={[styles.card, styles.row, { backgroundColor: theme.backgroundElement }]}>
          <MaterialCommunityIcons name="bell-off-outline" size={24} color={theme.danger} />
          <View style={styles.flex}>
            <ThemedText type="smallBold" style={{ color: theme.danger }}>
              Notifications are turned off
            </ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              Allow notifications for this app in your phone&apos;s settings, or the reminder can&apos;t
              appear. Tap to open settings.
            </ThemedText>
          </View>
        </Pressable>
      ) : null}

      {notice ? (
        <ThemedText type="small" accessibilityLiveRegion="polite">
          {notice}
        </ThemedText>
      ) : null}

      {Platform.OS !== 'web' ? <AppLockSettings /> : null}

      <ThemedText type="smallBold" themeColor="textSecondary" style={styles.sectionLabel}>
        DATA
      </ThemedText>
      <Pressable
        accessibilityRole="button"
        onPress={() => router.push('/categories')}
        style={({ pressed }) => [
          styles.card,
          styles.row,
          { backgroundColor: pressed ? theme.backgroundSelected : theme.backgroundElement },
        ]}>
        <MaterialCommunityIcons name="shape-outline" size={24} color={theme.text} />
        <View style={styles.flex}>
          <ThemedText type="smallBold" style={styles.rowTitle}>
            Categories
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            Add, rename, reorder or hide categories
          </ThemedText>
        </View>
        <MaterialCommunityIcons name="chevron-right" size={22} color={theme.textSecondary} />
      </Pressable>
      <Pressable
        accessibilityRole="button"
        onPress={() => router.push('/backup')}
        style={({ pressed }) => [
          styles.card,
          styles.row,
          { backgroundColor: pressed ? theme.backgroundSelected : theme.backgroundElement },
        ]}>
        <MaterialCommunityIcons name="backup-restore" size={24} color={theme.text} />
        <View style={styles.flex}>
          <ThemedText type="smallBold" style={styles.rowTitle}>
            Backup & export
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            Save a backup, restore one, or export all expenses to CSV
          </ThemedText>
        </View>
        <MaterialCommunityIcons name="chevron-right" size={22} color={theme.textSecondary} />
      </Pressable>

      <ThemedText type="smallBold" themeColor="textSecondary" style={styles.sectionLabel}>
        ABOUT
      </ThemedText>
      <Pressable
        accessibilityRole="button"
        onPress={() => router.push('/about')}
        style={({ pressed }) => [
          styles.card,
          styles.row,
          { backgroundColor: pressed ? theme.backgroundSelected : theme.backgroundElement },
        ]}>
        <MaterialCommunityIcons name="shield-lock-outline" size={24} color={theme.text} />
        <View style={styles.flex}>
          <ThemedText type="smallBold" style={styles.rowTitle}>
            About & privacy
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            Where your data is kept, backups, and contact
          </ThemedText>
        </View>
        <MaterialCommunityIcons name="chevron-right" size={22} color={theme.textSecondary} />
      </Pressable>

      {__DEV__ && Platform.OS !== 'web' ? (
        <Pressable
          accessibilityRole="button"
          onPress={async () => {
            const sent = await sendTestDailyReminder();
            setPermitted(sent || permitted);
            setNotice(
              sent
                ? 'Test reminder scheduled: leave the app or lock the phone, it arrives in 10 seconds.'
                : 'Notifications are not allowed for this app. Enable them in Android settings.',
            );
          }}
          style={styles.devLink}>
          <ThemedText type="small" themeColor="textSecondary">
            Dev only: send the daily reminder in 10 s
          </ThemedText>
        </Pressable>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  loading: {
    marginTop: 64,
  },
  content: {
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two,
    gap: Spacing.two,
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
  devLink: {
    alignItems: 'center',
    paddingVertical: Spacing.three,
  },
});
