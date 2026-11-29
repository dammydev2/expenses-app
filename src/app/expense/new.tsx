import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { ActivityIndicator, StyleSheet } from 'react-native';

import { useAppLock } from '@/components/app-lock';
import { ExpenseForm, type ExpenseFormValues } from '@/components/expense-form';
import { listActiveCategories } from '@/db/repos/categories';
import { createExpense, getLastUsedCategoryId } from '@/db/repos/expenses';
import type { Category, ExpenseInput } from '@/db/types';
import {
  refreshReminders,
  requestNotificationPermissionIfUndecided,
} from '@/services/notifications';
import { isValidISODate, todayISO } from '@/utils/dates';

export default function NewExpenseScreen() {
  const db = useSQLiteContext();
  const { offerOnce } = useAppLock();
  const params = useLocalSearchParams<{ date?: string }>();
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
        const date = params.date && isValidISODate(params.date) && params.date <= todayISO()
          ? params.date
          : todayISO();
        setCategories(cats);
        setInitialValues(
          (current) => current ?? { categoryId: lastCategoryId ?? cats[0]?.id ?? null, spentOn: date },
        );
      })();
    }, [db, params.date]),
  );

  async function handleSubmit(input: ExpenseInput) {
    await createExpense(db, input);
    router.back();
    // A sensible moment to ask: the user has just started tracking. Asked at most once.
    requestNotificationPermissionIfUndecided()
      .then((granted) => (granted ? refreshReminders(db) : undefined))
      .catch((e) => console.warn('Notification setup failed', e));
    // After a few expenses there's something worth protecting: offer the app lock, once.
    offerOnce().catch((e) => console.warn('App lock offer failed', e));
  }

  if (!categories || !initialValues) return <ActivityIndicator style={styles.loading} />;

  return (
    <ExpenseForm
      categories={categories}
      initialValues={initialValues}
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
