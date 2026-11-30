/**
 * The daily "log today's spending" reminder: settings and planning (pure, unit-tested).
 * The native scheduling lives in notifications.ts.
 *
 * Local notifications can't run code when they fire, so they can't check whether
 * today already has expenses. Instead, one notification is scheduled per day for the next
 * DAYS_AHEAD days, and the plan is rebuilt whenever the app is used. Today's reminder is
 * left out once an expense dated today exists. If the app isn't opened for DAYS_AHEAD
 * days the reminders stop, which is better than nagging someone who stopped using it.
 */
import { addDays, parseISODate, todayISO, type ISODate } from '@/utils/dates';

export const DAILY_REMINDER_ENABLED_KEY = 'daily_reminder_enabled';
export const DAILY_REMINDER_TIME_KEY = 'daily_reminder_time';

export const DEFAULT_DAILY_REMINDER_TIME = '22:00';
export const DAYS_AHEAD = 14;

const ID_PREFIX = 'daily-reminder-';

/** Set once the "Turn on reminders?" prompt has been shown, so it's never shown again. */
export const NOTIFICATIONS_OFFERED_KEY = 'notifications_offered';
/** Before the app-lock offer (5), so the two prompts never come on the same save. */
export const OFFER_NOTIFICATIONS_AFTER_EXPENSES = 3;

/**
 * Whether to show the one-time "Turn on reminders?" prompt after saving an expense:
 * only when the user said no to (or dismissed) the system prompt and there's a habit
 * worth reminding them about. An undecided permission gets the system prompt instead.
 */
export function shouldOfferNotifications({
  status,
  offered,
  expenseCount,
}: {
  status: 'granted' | 'denied' | 'undetermined';
  offered: boolean;
  expenseCount: number;
}): boolean {
  return status === 'denied' && !offered && expenseCount >= OFFER_NOTIFICATIONS_AFTER_EXPENSES;
}

/** Opens the add-expense screen (its date defaults to today). */
export const DAILY_REMINDER_URL = '/expense/new';

export type ReminderTime = { hour: number; minute: number };

export type DailyReminderSettings = { enabled: boolean; time: ReminderTime };

export type PlannedReminder = {
  identifier: string;
  day: ISODate;
  fireAt: Date;
  title: string;
  body: string;
  url: string;
};

export const dailyReminderId = (day: ISODate) => `${ID_PREFIX}${day}`;
export const isDailyReminderId = (identifier: string) => identifier.startsWith(ID_PREFIX);

/** "22:00" → { hour: 22, minute: 0 }; null for anything that isn't a valid 24-hour time. */
export function parseReminderTime(value: string | null | undefined): ReminderTime | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value ?? '');
  return match ? { hour: Number(match[1]), minute: Number(match[2]) } : null;
}

/** { hour: 9, minute: 5 } → "09:05" (the stored form). */
export function serializeReminderTime({ hour, minute }: ReminderTime): string {
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

/** Localized display, e.g. "10:00 PM" or "22:00". */
export function formatReminderTime(time: ReminderTime, locale?: string): string {
  return new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit' }).format(
    new Date(2000, 0, 1, time.hour, time.minute),
  );
}

/** Settings rows → settings. On by default at 22:00; a broken stored value falls back too. */
export function readDailyReminderSettings(settings: Record<string, string | undefined>): DailyReminderSettings {
  const fallback = parseReminderTime(DEFAULT_DAILY_REMINDER_TIME)!;
  return {
    enabled: settings[DAILY_REMINDER_ENABLED_KEY] !== '0',
    time: parseReminderTime(settings[DAILY_REMINDER_TIME_KEY]) ?? fallback,
  };
}

function fireTime(day: ISODate, time: ReminderTime): Date {
  const date = parseISODate(day); // local noon
  date.setHours(time.hour, time.minute, 0, 0);
  return date;
}

/**
 * The reminders to schedule from `now`: one per day for `days` days, skipping today when
 * today already has an expense or today's time has passed.
 */
export function planDailyReminders({
  settings,
  now,
  loggedToday,
  days = DAYS_AHEAD,
}: {
  settings: DailyReminderSettings;
  now: Date;
  loggedToday: boolean;
  days?: number;
}): PlannedReminder[] {
  if (!settings.enabled) return [];
  const today = todayISO(now);
  const plan: PlannedReminder[] = [];
  for (let i = 0; i < days; i++) {
    const day = addDays(today, i);
    if (i === 0 && loggedToday) continue;
    const fireAt = fireTime(day, settings.time);
    if (fireAt.getTime() <= now.getTime()) continue;
    plan.push({
      identifier: dailyReminderId(day),
      day,
      fireAt,
      title: "Log today's spending",
      body: "You haven't added any expenses today. Tap to add them now.",
      url: DAILY_REMINDER_URL,
    });
  }
  return plan;
}
