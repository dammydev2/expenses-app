import {
  DAILY_REMINDER_URL,
  dailyReminderId,
  isDailyReminderId,
  parseReminderTime,
  planDailyReminders,
  readDailyReminderSettings,
  serializeReminderTime,
  shouldOfferNotifications,
  type DailyReminderSettings,
} from '@/services/daily-reminder';

const AT_22: DailyReminderSettings = { enabled: true, time: { hour: 22, minute: 0 } };

describe('reminder time', () => {
  it('parses valid 24-hour times only', () => {
    expect(parseReminderTime('22:00')).toEqual({ hour: 22, minute: 0 });
    expect(parseReminderTime('07:05')).toEqual({ hour: 7, minute: 5 });
    for (const bad of ['24:00', '7:05', '22:60', '22-00', '', null, undefined]) {
      expect(parseReminderTime(bad)).toBeNull();
    }
  });

  it('round-trips through the stored form', () => {
    expect(serializeReminderTime({ hour: 7, minute: 5 })).toBe('07:05');
    expect(parseReminderTime(serializeReminderTime({ hour: 23, minute: 59 }))).toEqual({ hour: 23, minute: 59 });
  });
});

describe('readDailyReminderSettings', () => {
  it('is on at 22:00 by default', () => {
    expect(readDailyReminderSettings({})).toEqual(AT_22);
  });

  it('reads stored values', () => {
    expect(readDailyReminderSettings({ daily_reminder_enabled: '0', daily_reminder_time: '20:30' })).toEqual({
      enabled: false,
      time: { hour: 20, minute: 30 },
    });
  });

  it('falls back to 22:00 when the stored time is broken (e.g. from an edited backup)', () => {
    expect(readDailyReminderSettings({ daily_reminder_time: '99:99' }).time).toEqual({ hour: 22, minute: 0 });
  });
});

describe('planDailyReminders', () => {
  const morning = new Date(2026, 10, 29, 9, 0); // Sun 29 Nov 2026, 09:00

  it('schedules today and the next 13 days at the chosen time', () => {
    const plan = planDailyReminders({ settings: AT_22, now: morning, loggedToday: false });
    expect(plan).toHaveLength(14);
    expect(plan[0].day).toBe('2026-11-29');
    expect(plan[0].fireAt).toEqual(new Date(2026, 10, 29, 22, 0, 0));
    expect(plan[2].day).toBe('2026-12-01'); // crosses the month
    expect(plan[13].day).toBe('2026-12-12');
    expect(plan[0]).toMatchObject({ identifier: 'daily-reminder-2026-11-29', url: DAILY_REMINDER_URL });
  });

  it("skips today once today has an expense", () => {
    const plan = planDailyReminders({ settings: AT_22, now: morning, loggedToday: true });
    expect(plan).toHaveLength(13);
    expect(plan[0].day).toBe('2026-11-30');
  });

  it("skips today when today's time has already passed", () => {
    const late = new Date(2026, 10, 29, 22, 30);
    expect(planDailyReminders({ settings: AT_22, now: late, loggedToday: false })[0].day).toBe('2026-11-30');
    const exactly = new Date(2026, 10, 29, 22, 0);
    expect(planDailyReminders({ settings: AT_22, now: exactly, loggedToday: false })[0].day).toBe('2026-11-30');
  });

  it('schedules nothing when turned off', () => {
    expect(planDailyReminders({ settings: { ...AT_22, enabled: false }, now: morning, loggedToday: false })).toEqual([]);
  });

  it('keeps the local time across a daylight-saving change', () => {
    const plan = planDailyReminders({ settings: AT_22, now: new Date(2027, 2, 25, 9, 0), loggedToday: false });
    for (const reminder of plan) {
      expect([reminder.fireAt.getHours(), reminder.fireAt.getMinutes()]).toEqual([22, 0]);
    }
  });

  it('only recognises its own notification ids', () => {
    expect(isDailyReminderId(dailyReminderId('2026-11-29'))).toBe(true);
    expect(isDailyReminderId('month-end-review-2026-11')).toBe(false);
  });
});

describe('shouldOfferNotifications', () => {
  const base = { status: 'denied' as const, offered: false, expenseCount: 3 };

  it('offers once notifications were refused and a few expenses exist', () => {
    expect(shouldOfferNotifications(base)).toBe(true);
  });

  it('does not offer when allowed, still undecided, already offered or too early', () => {
    expect(shouldOfferNotifications({ ...base, status: 'granted' })).toBe(false);
    expect(shouldOfferNotifications({ ...base, status: 'undetermined' })).toBe(false);
    expect(shouldOfferNotifications({ ...base, offered: true })).toBe(false);
    expect(shouldOfferNotifications({ ...base, expenseCount: 2 })).toBe(false);
  });
});
