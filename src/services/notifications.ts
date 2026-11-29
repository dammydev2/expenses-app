/**
 * Local notifications (no server, no push): the month-end review reminder.
 *
 * - One scheduled notification per month, at 09:00 on the 1st of the next month.
 * - It is rescheduled whenever the home screen gains focus, so the amount in the
 *   message stays up to date with the month's spending.
 * - Closing a month cancels its pending reminder.
 */
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import type { SQLiteDatabase } from 'expo-sqlite';
import { Platform } from 'react-native';

import { getMonthClosure, monthTotalCents } from '@/db/repos/months';
import { buildMonthReminder, reminderId } from '@/services/month-reminder';
import { currentMonth, type YearMonth } from '@/utils/dates';

const CHANNEL_ID = 'monthly-review';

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
