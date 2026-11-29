import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { router, Stack, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CategoryIcon } from '@/components/category-icon';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { listAllCategories, moveCategory, restoreCategory } from '@/db/repos/categories';
import type { Category } from '@/db/types';
import { useTheme } from '@/hooks/use-theme';

export default function CategoriesScreen() {
  const db = useSQLiteContext();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [categories, setCategories] = useState<Category[] | null>(null);

  const load = useCallback(async () => setCategories(await listAllCategories(db)), [db]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  if (!categories) return <ActivityIndicator style={styles.loading} />;

  const active = categories.filter((c) => !c.isArchived);
  const hidden = categories.filter((c) => c.isArchived);

  async function move(id: string, direction: 'up' | 'down') {
    await moveCategory(db, id, direction);
    await load();
  }

  async function restore(id: string) {
    await restoreCategory(db, id);
    await load();
  }

  const arrow = (category: Category, direction: 'up' | 'down', disabled: boolean) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Move ${category.name} ${direction}`}
      accessibilityState={{ disabled }}
      disabled={disabled}
      hitSlop={6}
      onPress={() => move(category.id, direction)}
      style={({ pressed }) => [styles.arrow, { opacity: disabled ? 0.25 : pressed ? 0.5 : 1 }]}>
      <MaterialCommunityIcons
        name={direction === 'up' ? 'chevron-up' : 'chevron-down'}
        size={24}
        color={theme.text}
      />
    </Pressable>
  );

  return (
    <>
      <Stack.Screen
        options={{
          headerRight: () => (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Add category"
              hitSlop={12}
              onPress={() => router.push('/categories/new')}>
              <MaterialCommunityIcons name="plus" size={26} color={theme.tint} />
            </Pressable>
          ),
        }}
      />
      <ScrollView
        style={{ backgroundColor: theme.background }}
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + Spacing.five }]}>
        <ThemedText type="small" themeColor="textSecondary" style={styles.intro}>
          Make the list fit your spending: rename, split (e.g. Utilities into Water and
          Electricity) or add your own. Tap a category to edit it; use the arrows to change the
          order on the Add expense screen.
        </ThemedText>

        <View style={[styles.card, { backgroundColor: theme.backgroundElement }]}>
          {active.map((category, index) => (
            <View key={category.id}>
              {index > 0 ? <View style={[styles.divider, { backgroundColor: theme.border }]} /> : null}
              <View style={styles.row}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Edit ${category.name}`}
                  onPress={() => router.push(`/categories/${category.id}`)}
                  style={({ pressed }) => [styles.rowMain, { opacity: pressed ? 0.6 : 1 }]}>
                  <CategoryIcon icon={category.icon} color={category.color} size={36} />
                  <ThemedText type="smallBold" numberOfLines={1} style={styles.name}>
                    {category.name}
                  </ThemedText>
                </Pressable>
                {arrow(category, 'up', index === 0)}
                {arrow(category, 'down', index === active.length - 1)}
              </View>
            </View>
          ))}
        </View>

        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/categories/new')}
          style={({ pressed }) => [
            styles.card,
            styles.addRow,
            { backgroundColor: pressed ? theme.backgroundSelected : theme.backgroundElement },
          ]}>
          <MaterialCommunityIcons name="plus-circle-outline" size={24} color={theme.tint} />
          <ThemedText type="smallBold" style={{ color: theme.tint, fontSize: 16 }}>
            Add category
          </ThemedText>
        </Pressable>

        {hidden.length > 0 ? (
          <>
            <ThemedText type="smallBold" themeColor="textSecondary" style={styles.sectionLabel}>
              HIDDEN CATEGORIES
            </ThemedText>
            <ThemedText type="small" themeColor="textSecondary" style={styles.intro}>
              Not offered when adding an expense. Past expenses keep these categories and still
              count in every total.
            </ThemedText>
            <View style={[styles.card, { backgroundColor: theme.backgroundElement }]}>
              {hidden.map((category, index) => (
                <View key={category.id}>
                  {index > 0 ? <View style={[styles.divider, { backgroundColor: theme.border }]} /> : null}
                  <View style={styles.row}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Edit ${category.name}`}
                      onPress={() => router.push(`/categories/${category.id}`)}
                      style={({ pressed }) => [styles.rowMain, { opacity: pressed ? 0.6 : 0.7 }]}>
                      <CategoryIcon icon={category.icon} color={category.color} size={36} />
                      <ThemedText type="smallBold" numberOfLines={1} style={styles.name}>
                        {category.name}
                      </ThemedText>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Restore ${category.name}`}
                      hitSlop={8}
                      onPress={() => restore(category.id)}>
                      <ThemedText type="smallBold" style={{ color: theme.tint }}>
                        Restore
                      </ThemedText>
                    </Pressable>
                  </View>
                </View>
              ))}
            </View>
          </>
        ) : null}
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  loading: {
    marginTop: 64,
  },
  content: {
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two,
    gap: Spacing.two,
  },
  intro: {
    marginHorizontal: Spacing.one,
  },
  sectionLabel: {
    marginTop: Spacing.three,
    marginLeft: Spacing.one,
  },
  card: {
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.one,
    borderRadius: Spacing.three,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    minHeight: 56,
  },
  rowMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingVertical: Spacing.two,
  },
  name: {
    flex: 1,
    fontSize: 16,
  },
  arrow: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingVertical: Spacing.three,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
  },
});
