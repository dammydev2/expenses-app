import { buildMonthReminder, parseReviewUrl, reminderId } from '@/services/month-reminder';

describe('buildMonthReminder', () => {
  it('fires at 09:00 local time on the 1st of the next month', () => {
    const reminder = buildMonthReminder('2026-11', 124000);
    expect(reminder.fireAt).toEqual(new Date(2026, 11, 1, 9, 0, 0));
    expect(buildMonthReminder('2026-12', 0).fireAt).toEqual(new Date(2027, 0, 1, 9, 0, 0));
  });

  it('includes the amount spent and links to the review screen', () => {
    const reminder = buildMonthReminder('2026-11', 124000);
    expect(reminder.identifier).toBe('month-end-review-2026-11');
    expect(reminder.title).toBe('November is over');
    expect(reminder.body).toMatch(/^You spent .*1,240\.00.*Tap to review and close the month\.$/);
    expect(reminder.url).toBe('/review/2026-11');
  });

  it('has a sensible message for a month without spending', () => {
    expect(buildMonthReminder('2026-11', 0).body).toBe('Tap to review and close November.');
  });

  it('uses one identifier per month', () => {
    expect(reminderId('2026-11')).not.toBe(reminderId('2026-12'));
  });
});

describe('parseReviewUrl', () => {
  it('accepts only review screen URLs', () => {
    expect(parseReviewUrl('/review/2026-11')).toBe('/review/2026-11');
    expect(parseReviewUrl('/review/2026-13')).toBeNull();
    expect(parseReviewUrl('/expense/new')).toBeNull();
    expect(parseReviewUrl('https://example.com')).toBeNull();
    expect(parseReviewUrl(42)).toBeNull();
    expect(parseReviewUrl(undefined)).toBeNull();
  });
});
