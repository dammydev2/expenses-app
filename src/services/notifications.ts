/**
 * Local notifications (no server, no push).
 *
 * Month-end review reminder:
 * - One scheduled notification per month, at 09:00 on the 1st of the next month.
 * - It is rescheduled whenever the home screen gains focus, so the amount in the
 *   message stays up to date with the month's spending.
 * - Closing a month cancels its pending reminder.
 * - High-importance Android channel, so it pops up on screen like the daily reminder.
 *
 * Daily "log today's spending" reminder (planning in daily-reminder.ts):
 * - One notification per day for the next 14 days at the chosen time (22:00 by default),
 *   rebuilt on every Home focus; today's is dropped once today has an expense.
 * - Its own high-importance Android channel, so it pops up on screen.
 */
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import type { SQLiteDatabase } from 'expo-sqlite';
import { Alert, Linking, Platform } from 'react-native';

import { countActiveExpenses } from '@/db/repos/backup';
import { hasExpenseOn } from '@/db/repos/expenses';
import { getMonthClosure, monthTotalCents } from '@/db/repos/months';
import { getSettings, setSettings } from '@/db/repos/settings';
import {
  DAILY_REMINDER_URL,
  formatReminderTime,
  isDailyReminderId,
  NOTIFICATIONS_OFFERED_KEY,
  planDailyReminders,
  readDailyReminderSettings,
  shouldOfferNotifications,
} from '@/services/daily-reminder';
import { buildMonthReminder, reminderId } from '@/services/month-reminder';
import { currentMonth, todayISO, type YearMonth } from '@/utils/dates';

const CHANNEL_ID = 'month-review';
/** The old default-importance channel; deleted at startup (importance can't be changed). */
const OLD_CHANNEL_ID = 'monthly-review';
const DAILY_CHANNEL_ID = 'daily-reminder';

let configured = false;

/** Call once at startup: foreground display behaviour + the Android channel. */
export async function configureNotifications(): Promise<void> {
  if (configured) return;
  configured = true;

  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });

  if (Platform.OS === 'android') {
    // Channels must exist before the Android 13+ permission prompt can appear.
    // HIGH importance = heads-up pop-up. Android fixes a channel's importance when it is
    // created, so changing it later needs a new channel id (and deleting the old one).
    await Notifications.deleteNotificationChannelAsync(OLD_CHANNEL_ID);
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: 'Monthly review',
      description: 'A reminder on the 1st to review and close last month',
      importance: AndroidImportance.HIGH,
    });
    await Notifications.setNotificationChannelAsync(DAILY_CHANNEL_ID, {
      name: 'Daily reminder',
      description: "A reminder in the evening if you haven't logged any expenses that day",
      importance: AndroidImportance.HIGH,
    });
  }
}

export async function hasNotificationPermission(): Promise<boolean> {
  return (await Notifications.getPermissionsAsync()).granted;
}

/**
 * Ask for permission once, at a moment that makes sense (after the first expense is saved).
 * Never re-prompts if the user already answered.
 */
export async function requestNotificationPermissionIfUndecided(): Promise<boolean> {
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (current.status !== 'undetermined' || !current.canAskAgain) return false;
  await configureNotifications();
  return (await Notifications.requestPermissionsAsync()).granted;
}

/**
 * After an expense is saved: the moment to sort out notifications.
 * - Never asked: shows the system prompt (the first save).
 * - Refused: once, after a few expenses, explains what the reminders are for and offers to
 *   turn them on (the system prompt again if allowed, otherwise the phone's app settings).
 * Returns whether a prompt was shown, so the caller doesn't stack another one on top.
 */
export async function nudgeNotificationsAfterSave(db: SQLiteDatabase): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  const permission = await Notifications.getPermissionsAsync();
  if (permission.granted) return false;

  if (permission.status === 'undetermined' && permission.canAskAgain) {
    if (await requestNotificationPermissionIfUndecided()) await refreshReminders(db);
    return true;
  }

  const settings = await getSettings(db);
  const offer = shouldOfferNotifications({
    status: permission.status === 'undetermined' ? 'denied' : permission.status,
    offered: settings[NOTIFICATIONS_OFFERED_KEY] === '1',
    expenseCount: await countActiveExpenses(db),
  });
  if (!offer) return false;
  await setSettings(db, { [NOTIFICATIONS_OFFERED_KEY]: '1' });

  const daily = readDailyReminderSettings(settings);
  const what = daily.enabled
    ? `a reminder at ${formatReminderTime(daily.time)} on days you haven't added anything, and one on the 1st to review last month`
    : 'a reminder on the 1st to review last month';
  Alert.alert(
    'Turn on reminders?',
    `Notifications are off, so you won't get ${what}. You can change this any time in Settings.`,
    [
      { text: 'Not now', style: 'cancel' },
      {
        text: 'Turn on',
        onPress: async () => {
          await configureNotifications();
          if (permission.canAskAgain) {
            if ((await Notifications.requestPermissionsAsync()).granted) await refreshReminders(db);
          } else {
            // Android/iOS won't show the prompt again: only the phone's settings can allow it.
            // Home refreshes the reminders when the user comes back.
            await Linking.openSettings();
          }
        },
      },
    ],
  );
  return true;
}

/** (Re)schedule the reminder for the current month with an up-to-date total. */
export async function refreshMonthEndReminder(db: SQLiteDatabase, now = new Date()): Promise<void> {
  if (Platform.OS === 'web' || !(await hasNotificationPermission())) return;
  await configureNotifications();

  const month = currentMonth(now);
  await Notifications.cancelScheduledNotificationAsync(reminderId(month));
  if (await getMonthClosure(db, month)) return;

  const reminder = buildMonthReminder(month, await monthTotalCents(db, month));
  await Notifications.scheduleNotificationAsync({
    identifier: reminder.identifier,
    content: { title: reminder.title, body: reminder.body, data: { url: reminder.url } },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DATE,
      date: reminder.fireAt,
      channelId: CHANNEL_ID,
    },
  });
}

/** A closed month needs no reminder. */
export async function cancelMonthEndReminder(month: YearMonth): Promise<void> {
  if (Platform.OS === 'web') return;
  await Notifications.cancelScheduledNotificationAsync(reminderId(month));
}

/**
 * Development only: show the month's reminder in 10 seconds, to test the message and
 * the tap → review flow without waiting for the 1st. Asks for permission if needed.
 */
export async function sendTestReminder(db: SQLiteDatabase, month: YearMonth): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  await configureNotifications();
  if (!(await requestNotificationPermissionIfUndecided()) && !(await hasNotificationPermission())) {
    return false;
  }
  const reminder = buildMonthReminder(month, await monthTotalCents(db, month));
  await Notifications.scheduleNotificationAsync({
    content: { title: reminder.title, body: reminder.body, data: { url: reminder.url } },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
      seconds: 10,
      channelId: CHANNEL_ID,
    },
  });
  return true;
}

/** Rebuild the daily reminders from the current settings and whether today has expenses. */
export async function refreshDailyReminders(db: SQLiteDatabase, now = new Date()): Promise<void> {
  if (Platform.OS === 'web' || !(await hasNotificationPermission())) return;
  await configureNotifications();

  const [settings, loggedToday, scheduled] = await Promise.all([
    getSettings(db),
    hasExpenseOn(db, todayISO(now)),
    Notifications.getAllScheduledNotificationsAsync(),
  ]);
  await Promise.all(
    scheduled
      .filter((n) => isDailyReminderId(n.identifier))
      .map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)),
  );

  const plan = planDailyReminders({ settings: readDailyReminderSettings(settings), now, loggedToday });
  for (const reminder of plan) {
    await Notifications.scheduleNotificationAsync({
      identifier: reminder.identifier,
      content: { title: reminder.title, body: reminder.body, data: { url: reminder.url } },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: reminder.fireAt,
        channelId: DAILY_CHANNEL_ID,
      },
    });
  }
}

/** Everything that depends on the data: month-end reminder and daily reminders. */
export async function refreshReminders(db: SQLiteDatabase, now = new Date()): Promise<void> {
  await Promise.all([refreshMonthEndReminder(db, now), refreshDailyReminders(db, now)]);
}

/** Development only: show the daily reminder in 10 seconds. Asks for permission if needed. */
export async function sendTestDailyReminder(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  await configureNotifications();
  if (!(await requestNotificationPermissionIfUndecided()) && !(await hasNotificationPermission())) {
    return false;
  }
  await Notifications.scheduleNotificationAsync({
    content: {
      title: "Log today's spending",
      body: "You haven't added any expenses today. Tap to add them now.",
      data: { url: DAILY_REMINDER_URL },
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
      seconds: 10,
      channelId: DAILY_CHANNEL_ID,
    },
  });
  return true;
}
