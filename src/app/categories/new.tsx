import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet } from 'react-native';

import { CategoryForm } from '@/components/category-form';
import { suggestCategoryColor } from '@/constants/category-options';
import { createCategory, listActiveCategories, type CategoryInput } from '@/db/repos/categories';

export default function NewCategoryScreen() {
  const db = useSQLiteContext();
  const [initialValues, setInitialValues] = useState<CategoryInput | null>(null);

  useEffect(() => {
    listActiveCategories(db).then((active) =>
      setInitialValues({
        name: '',
        icon: 'tag',
        color: suggestCategoryColor(active.map((c) => c.color)),
      }),
    );
  }, [db]);

  if (!initialValues) return <ActivityIndicator style={styles.loading} />;

  async function handleSubmit(input: CategoryInput) {
    await createCategory(db, input);
    router.back();
  }

  return <CategoryForm initialValues={initialValues} submitLabel="Add category" onSubmit={handleSubmit} />;
}

const styles = StyleSheet.create({
  loading: {
    marginTop: 64,
  },
});
