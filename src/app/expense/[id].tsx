import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { ExpenseForm } from '@/components/expense-form';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { listAllCategories } from '@/db/repos/categories';
import { deleteExpense, getExpense, updateExpense } from '@/db/repos/expenses';
import { isMonthLocked } from '@/db/repos/months';
import type { Category, Expense, ExpenseInput } from '@/db/types';
import { useTheme } from '@/hooks/use-theme';
import { undoDeleteStore } from '@/stores/undo-delete';
import { formatMonthLabel, monthOf } from '@/utils/dates';
import { formatCents } from '@/utils/money';

type State =
  | { status: 'loading' }
  | { status: 'not-found' }
  | { status: 'ready'; expense: Expense; categories: Category[]; locked: boolean };

export default function EditExpenseScreen() {
  const db = useSQLiteContext();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [state, setState] = useState<State>({ status: 'loading' });

  // Reload on focus: the month may have been reopened on the review screen meanwhile.
  useFocusEffect(
    useCallback(() => {
      (async () => {
        const [expense, allCategories] = await Promise.all([
          getExpense(db, id),
          listAllCategories(db),
        ]);
        if (!expense) {
          setState({ status: 'not-found' });
          return;
        }
        // Show active categories, plus this expense's category even if it was archived since.
        const categories = allCategories.filter(
          (c) => !c.isArchived || c.id === expense.categoryId,
        );
        const locked = await isMonthLocked(db, monthOf(expense.spentOn));
        setState({ status: 'ready', expense, categories, locked });
      })();
    }, [db, id]),
  );

  if (state.status === 'loading') return <ActivityIndicator style={styles.message} />;
  if (state.status === 'not-found') {
    return (
      <ThemedText themeColor="textSecondary" style={styles.message}>
        This expense no longer exists.
      </ThemedText>
    );
  }

  const { expense, categories, locked } = state;

  async function handleSubmit(input: ExpenseInput) {
    await updateExpense(db, expense.id, input);
    router.back();
  }

  async function handleDelete() {
    await deleteExpense(db, expense.id);
    const categoryName = categories.find((c) => c.id === expense.categoryId)?.name ?? 'expense';
    undoDeleteStore.set({
      id: expense.id,
      label: `${formatCents(expense.amountCents, expense.currency)} · ${categoryName}`,
    });
    router.back();
  }

  return (
    <View style={styles.flex}>
      {locked ? <LockedNotice month={monthOf(expense.spentOn)} /> : null}
      <ExpenseForm
        categories={categories}
        initialValues={expense}
        submitLabel="Save changes"
        onSubmit={handleSubmit}
        onDelete={handleDelete}
        readOnly={locked}
      />
    </View>
  );
}

function LockedNotice({ month }: { month: string }) {
  const theme = useTheme();
  const name = formatMonthLabel(month).split(' ')[0];
  return (
    <View style={[styles.notice, { backgroundColor: theme.backgroundElement }]}>
      <MaterialCommunityIcons name="lock" size={20} color={theme.text} />
      <ThemedText type="small" style={styles.flex}>
        {name} is closed, so this expense can&apos;t be changed.
      </ThemedText>
      <Pressable
        accessibilityRole="button"
        hitSlop={8}
        onPress={() => router.push({ pathname: '/review/[month]', params: { month } })}>
        <ThemedText type="smallBold" style={{ color: theme.tint }}>
          Reopen
        </ThemedText>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    marginHorizontal: Spacing.three,
    marginTop: Spacing.three,
    padding: Spacing.three,
    borderRadius: Spacing.two,
  },
  message: {
    marginTop: 64,
    textAlign: 'center',
  },
});
