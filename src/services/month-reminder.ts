/**
 * Content and timing of the month-end review reminder (pure, unit-tested).
 * The native scheduling lives in notifications.ts.
 */
import { addMonths, formatMonthLabel, type YearMonth } from '@/utils/dates';
import { formatCents } from '@/utils/money';

export const REMINDER_HOUR = 9;

/** One reminder per month, so rescheduling one month never cancels another's. */
export const reminderId = (month: YearMonth) => `month-end-review-${month}`;

export const reviewUrl = (month: YearMonth) => `/review/${month}`;

export type MonthReminder = {
  identifier: string;
  fireAt: Date;
  title: string;
  body: string;
  url: string;
};

/** Reminder for `month`, fired at 09:00 on the 1st of the following month. */
export function buildMonthReminder(month: YearMonth, totalCents: number): MonthReminder {
  const [year, monthNumber] = addMonths(month, 1).split('-').map(Number);
  const name = formatMonthLabel(month).split(' ')[0]; // "October"
  return {
    identifier: reminderId(month),
    fireAt: new Date(year, monthNumber - 1, 1, REMINDER_HOUR, 0, 0),
    title: `${name} is over`,
    body:
      totalCents > 0
        ? `You spent ${formatCents(totalCents)}. Tap to review and close the month.`
        : `Tap to review and close ${name}.`,
    url: reviewUrl(month),
  };
}

/** Only deep-link to review screens. Never navigate to an arbitrary URL from notification data. */
export function parseReviewUrl(value: unknown): string | null {
  return typeof value === 'string' && /^\/review\/\d{4}-(0[1-9]|1[0-2])$/.test(value) ? value : null;
}
