/**
 * Local notifications (no server, no push).
 *
 * Month-end review reminder:
 * - One scheduled notification per month, at 09:00 on the 1st of the next month.
 * - It is rescheduled whenever the home screen gains focus, so the amount in the
 *   message stays up to date with the month's spending.
 * - Closing a month cancels its pending reminder.
 *
 * Daily "log today's spending" reminder (planning in daily-reminder.ts):
 * - One notification per day for the next 14 days at the chosen time (22:00 by default),
 *   rebuilt on every Home focus; today's is dropped once today has an expense.
 * - Its own high-importance Android channel, so it pops up on screen.
 */
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import type { SQLiteDatabase } from 'expo-sqlite';
import { Platform } from 'react-native';

import { hasExpenseOn } from '@/db/repos/expenses';
import { getMonthClosure, monthTotalCents } from '@/db/repos/months';
import { getSettings } from '@/db/repos/settings';
import {
  DAILY_REMINDER_URL,
  isDailyReminderId,
  planDailyReminders,
  readDailyReminderSettings,
} from '@/services/daily-reminder';
import { buildMonthReminder, reminderId } from '@/services/month-reminder';
import { currentMonth, todayISO, type YearMonth } from '@/utils/dates';

const CHANNEL_ID = 'monthly-review';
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
    // Must exist before the Android 13+ permission prompt can appear.
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: 'Monthly review',
      description: 'A reminder on the 1st to review and close last month',
      importance: AndroidImportance.DEFAULT,
    });
    // HIGH importance = heads-up pop-up. Android fixes a channel's importance when it is
    // created, so changing this later needs a new channel id.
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
