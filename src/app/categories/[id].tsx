import { router, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet } from 'react-native';

import { CategoryForm } from '@/components/category-form';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import {
  countExpensesInCategory,
  getCategory,
  removeCategory,
  restoreCategory,
  updateCategory,
  type CategoryInput,
} from '@/db/repos/categories';
import type { Category } from '@/db/types';
import { useTheme } from '@/hooks/use-theme';

type State =
  | { status: 'loading' }
  | { status: 'not-found' }
  | { status: 'ready'; category: Category; expenseCount: number };

export default function EditCategoryScreen() {
  const db = useSQLiteContext();
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [state, setState] = useState<State>({ status: 'loading' });
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const category = await getCategory(db, id);
      if (!category) {
        setState({ status: 'not-found' });
        return;
      }
      setState({ status: 'ready', category, expenseCount: await countExpensesInCategory(db, id) });
    })();
  }, [db, id]);

  if (state.status === 'loading') return <ActivityIndicator style={styles.message} />;
  if (state.status === 'not-found') {
    return (
      <ThemedText themeColor="textSecondary" style={styles.message}>
        This category no longer exists.
      </ThemedText>
    );
  }

  const { category, expenseCount } = state;
  const used = expenseCount > 0;
  const expensesLabel = `${expenseCount} expense${expenseCount === 1 ? '' : 's'}`;

  async function handleSubmit(input: CategoryInput) {
    await updateCategory(db, category.id, input);
    router.back();
  }

  async function remove() {
    try {
      await removeCategory(db, category.id);
      router.back();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not remove the category');
    }
  }

  function confirmRemove() {
    Alert.alert(
      used ? `Hide “${category.name}”?` : `Delete “${category.name}”?`,
      used
        ? `It won't be offered when adding expenses any more. Your ${expensesLabel} keep this category and still count in every total. You can restore it later.`
        : 'No expense uses this category, so it will be deleted.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: used ? 'Hide' : 'Delete', style: 'destructive', onPress: remove },
      ],
    );
  }

  async function restore() {
    await restoreCategory(db, category.id);
    router.back();
  }

  const footer = (
    <>
      {error ? (
        <ThemedText accessibilityRole="alert" style={[styles.center, { color: theme.danger }]}>
          {error}
        </ThemedText>
      ) : null}
      {category.isArchived ? (
        <Pressable accessibilityRole="button" onPress={restore} style={styles.secondaryButton}>
          <ThemedText type="smallBold" style={{ color: theme.tint, fontSize: 16 }}>
            Restore category
          </ThemedText>
        </Pressable>
      ) : (
        <Pressable accessibilityRole="button" onPress={confirmRemove} style={styles.secondaryButton}>
          <ThemedText type="smallBold" style={{ color: theme.danger, fontSize: 16 }}>
            {used ? 'Hide category' : 'Delete category'}
          </ThemedText>
        </Pressable>
      )}
      <ThemedText type="small" themeColor="textSecondary" style={styles.center}>
        {used
          ? `Used by ${expensesLabel}. Renaming or changing the icon or colour updates them too.`
          : 'Not used by any expense yet.'}
      </ThemedText>
    </>
  );

  return (
    <CategoryForm
      initialValues={{ name: category.name, icon: category.icon, color: category.color }}
      submitLabel="Save changes"
      onSubmit={handleSubmit}
      footer={footer}
    />
  );
}

const styles = StyleSheet.create({
  message: {
    marginTop: 64,
    textAlign: 'center',
  },
  center: {
    textAlign: 'center',
  },
  secondaryButton: {
    alignItems: 'center',
    paddingVertical: Spacing.three,
  },
});
