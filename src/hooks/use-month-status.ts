import { useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';

import {
  getMonthClosure,
  getUnreviewedPreviousMonth,
  type MonthClosure,
} from '@/db/repos/months';
import { refreshReminders } from '@/services/notifications';
import type { YearMonth } from '@/utils/dates';

/**
 * For the home screen: whether the viewed month is closed, and whether last month
 * still needs reviewing. Also keeps the reminders up to date (the month-end amount, and
 * skipping today's daily reminder once today has an expense), since the home screen
 * regains focus after every add / edit / delete.
 */
export function useMonthStatus(month: YearMonth) {
  const db = useSQLiteContext();
  const [closure, setClosure] = useState<{ month: YearMonth; value: MonthClosure | null } | null>(null);
  const [unreviewed, setUnreviewed] = useState<{ month: YearMonth; totalCents: number } | null>(null);

  const reload = useCallback(async () => {
    const [value, pending] = await Promise.all([
      getMonthClosure(db, month),
      getUnreviewedPreviousMonth(db),
    ]);
    setClosure({ month, value });
    setUnreviewed(pending);
  }, [db, month]);

  useFocusEffect(
    useCallback(() => {
      reload();
      refreshReminders(db).catch((e) => console.warn('Could not schedule reminders', e));
    }, [reload, db]),
  );

  const current = closure?.month === month ? closure.value : null;
  return { isLocked: current?.isLocked ?? false, unreviewed, reload };
}
