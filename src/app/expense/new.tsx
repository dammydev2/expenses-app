import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { ActivityIndicator, StyleSheet } from 'react-native';

import { useAppLock } from '@/components/app-lock';
import { ExpenseForm, type ExpenseFormValues } from '@/components/expense-form';
import { listActiveCategories } from '@/db/repos/categories';
import { createExpense, getLastUsedCategoryId } from '@/db/repos/expenses';
import type { Category, ExpenseInput } from '@/db/types';
import { nudgeNotificationsAfterSave } from '@/services/notifications';
import { currentMonth, isValidYearMonth, todayISO } from '@/utils/dates';

export default function NewExpenseScreen() {
  const db = useSQLiteContext();
  const { offerOnce } = useAppLock();
  const params = useLocalSearchParams<{ month?: string }>();
  // Adding from a past month: the date starts empty and the calendar opens on that month.
  const pastMonth =
    params.month && isValidYearMonth(params.month) && params.month < currentMonth()
      ? params.month
      : undefined;
  const [categories, setCategories] = useState<Category[] | null>(null);
  const [initialValues, setInitialValues] = useState<ExpenseFormValues | null>(null);

  // Reload on focus: categories may have been added or edited via "Edit" meanwhile.
  // The form's starting values are only set the first time.
  useFocusEffect(
    useCallback(() => {
      (async () => {
        const [cats, lastCategoryId] = await Promise.all([
          listActiveCategories(db),
          getLastUsedCategoryId(db),
        ]);
        setCategories(cats);
        setInitialValues(
          (current) =>
            current ?? {
              categoryId: lastCategoryId ?? cats[0]?.id ?? null,
              spentOn: pastMonth ? null : todayISO(),
            },
        );
      })();
    }, [db, pastMonth]),
  );

  async function handleSubmit(input: ExpenseInput) {
    await createExpense(db, input);
    router.back();
    // A sensible moment to ask: the user has just started tracking. Then, after a few
    // expenses, offer the app lock once. Never two prompts on the same save.
    nudgeNotificationsAfterSave(db)
      .catch((e) => {
        console.warn('Notification setup failed', e);
        return false;
      })
      .then((prompted) => (prompted ? undefined : offerOnce()))
      .catch((e) => console.warn('App lock offer failed', e));
  }

  if (!categories || !initialValues) return <ActivityIndicator style={styles.loading} />;

  return (
    <ExpenseForm
      categories={categories}
      initialValues={initialValues}
      pickerMonth={pastMonth}
      submitLabel="Add expense"
      onSubmit={handleSubmit}
    />
  );
}

const styles = StyleSheet.create({
  loading: {
    marginTop: 64,
  },
});
