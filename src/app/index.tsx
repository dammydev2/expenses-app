import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { router, Stack } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, SectionList, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ExpenseRow } from '@/components/expense-row';
import { MonthSwitcher } from '@/components/month-switcher';
import { Snackbar } from '@/components/snackbar';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { restoreExpense } from '@/db/repos/expenses';
import type { ExpenseWithCategory } from '@/db/types';
import { useMonthExpenses } from '@/hooks/use-month-expenses';
import { useMonthStatus } from '@/hooks/use-month-status';
import { useTheme } from '@/hooks/use-theme';
import { undoDeleteStore, useDeletedExpense } from '@/stores/undo-delete';
import { currentMonth, formatDayHeader, formatMonthLabel, type ISODate } from '@/utils/dates';
import { formatCents, sumCents } from '@/utils/money';

type DaySection = { day: ISODate; total: number; data: ExpenseWithCategory[] };

/** Group expenses (already sorted newest first) into one section per day. */
function groupByDay(expenses: ExpenseWithCategory[]): DaySection[] {
  const sections: DaySection[] = [];
  for (const expense of expenses) {
    const last = sections.at(-1);
    if (last && last.day === expense.spentOn) {
      last.data.push(expense);
      last.total += expense.amountCents;
    } else {
      sections.push({ day: expense.spentOn, total: expense.amountCents, data: [expense] });
    }
  }
  return sections;
}

export default function HomeScreen() {
  const db = useSQLiteContext();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [month, setMonth] = useState(currentMonth());
  const { expenses, loading, error, reload } = useMonthExpenses(month);
  const { isLocked, unreviewed } = useMonthStatus(month);
  const deleted = useDeletedExpense();
  const [undoError, setUndoError] = useState<string | null>(null);

  const sections = useMemo(() => groupByDay(expenses), [expenses]);
  const total = useMemo(() => sumCents(expenses.map((e) => e.amountCents)), [expenses]);

  const dismissSnackbar = useCallback(() => undoDeleteStore.set(null), []);
  const dismissUndoError = useCallback(() => setUndoError(null), []);

  async function undoDelete() {
    if (!deleted) return;
    undoDeleteStore.set(null);
    try {
      await restoreExpense(db, deleted.id);
    } catch (e) {
      setUndoError(e instanceof Error ? e.message : 'Could not undo');
    }
    await reload();
  }

  function openReview(reviewMonth: string) {
    router.push({ pathname: '/review/[month]', params: { month: reviewMonth } });
  }

  function openSummary() {
    router.push({ pathname: '/summary', params: { month } });
  }

  function addExpense() {
    // A past month: no date yet; the calendar opens on that month for the user to pick a day.
    router.push({
      pathname: '/expense/new',
      params: month < currentMonth() ? { month } : {},
    });
  }

  const monthName = formatMonthLabel(month).split(' ')[0];

  const header = (
    <View style={styles.header}>
      {unreviewed ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${formatMonthLabel(unreviewed.month)} isn't closed yet. Review it`}
          onPress={() => openReview(unreviewed.month)}
          style={({ pressed }) => [
            styles.banner,
            { borderColor: theme.tint, opacity: pressed ? 0.7 : 1 },
          ]}>
          <MaterialCommunityIcons name="clipboard-check-outline" size={22} color={theme.text} />
          <View style={styles.flex}>
            <ThemedText type="smallBold">
              {formatMonthLabel(unreviewed.month).split(' ')[0]} isn&apos;t closed yet
            </ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              You spent {formatCents(unreviewed.totalCents)}. Review and close it.
            </ThemedText>
          </View>
          <MaterialCommunityIcons name="chevron-right" size={22} color={theme.textSecondary} />
        </Pressable>
      ) : null}
      <MonthSwitcher month={month} onChange={setMonth} />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Spent this month: ${formatCents(total)}, ${expenses.length} expenses. View summary`}
        onPress={openSummary}
        style={({ pressed }) => [
          styles.totalCard,
          { backgroundColor: pressed ? theme.backgroundSelected : theme.backgroundElement },
        ]}>
        <ThemedText type="small" themeColor="textSecondary">
          Spent this month
        </ThemedText>
        <ThemedText style={styles.totalAmount}>{formatCents(total)}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {expenses.length === 1 ? '1 expense' : `${expenses.length} expenses`}
        </ThemedText>
        <View style={styles.summaryLink}>
          <ThemedText type="smallBold" style={{ color: theme.tint }}>
            View summary
          </ThemedText>
          <MaterialCommunityIcons name="chevron-right" size={18} color={theme.tint} />
        </View>
      </Pressable>
      {isLocked ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${monthName} is closed. Open the review to reopen it`}
          onPress={() => openReview(month)}
          style={styles.lockedRow}>
          <MaterialCommunityIcons name="lock" size={16} color={theme.textSecondary} />
          <ThemedText type="small" themeColor="textSecondary">
            {monthName} is closed ·{' '}
          </ThemedText>
          <ThemedText type="smallBold" style={{ color: theme.tint }}>
            Reopen
          </ThemedText>
        </Pressable>
      ) : null}
    </View>
  );

  return (
    <View style={[styles.flex, { backgroundColor: theme.background }]}>
      <Stack.Screen
        options={{
          headerRight: () => (
            <View style={styles.headerActions}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Monthly summary"
                hitSlop={12}
                onPress={openSummary}>
                <MaterialCommunityIcons name="chart-donut" size={24} color={theme.text} />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Backup and export"
                hitSlop={12}
                onPress={() => router.push('/backup')}>
                <MaterialCommunityIcons name="backup-restore" size={24} color={theme.text} />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Settings"
                hitSlop={12}
                onPress={() => router.push('/settings')}>
                <MaterialCommunityIcons name="cog-outline" size={24} color={theme.text} />
              </Pressable>
            </View>
          ),
        }}
      />
      <SectionList
        sections={sections}
        keyExtractor={(item) => item.id}
        ListHeaderComponent={header}
        stickySectionHeadersEnabled
        contentContainerStyle={{ paddingBottom: insets.bottom + 96 }}
        renderSectionHeader={({ section }) => (
          <View style={[styles.sectionHeader, { backgroundColor: theme.background }]}>
            <ThemedText type="smallBold">{formatDayHeader(section.day)}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {formatCents(section.total)}
            </ThemedText>
          </View>
        )}
        renderItem={({ item }) => (
          <ExpenseRow expense={item} onPress={() => router.push(`/expense/${item.id}`)} />
        )}
        ListEmptyComponent={
          loading ? (
            <ActivityIndicator style={styles.empty} />
          ) : error ? (
            <ThemedText style={[styles.empty, { color: theme.danger }]}>{error}</ThemedText>
          ) : (
            <View style={styles.empty}>
              <MaterialCommunityIcons
                name="receipt-text-outline"
                size={48}
                color={theme.textSecondary}
              />
              <ThemedText themeColor="textSecondary" style={styles.emptyText}>
                No expenses this month yet.{'\n'}Tap + to add one.
              </ThemedText>
            </View>
          )
        }
      />

      {isLocked ? null : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Add expense"
          onPress={addExpense}
          style={({ pressed }) => [
            styles.fab,
            {
              backgroundColor: theme.tint,
              bottom: insets.bottom + Spacing.four,
              opacity: pressed ? 0.85 : 1,
            },
          ]}>
          <MaterialCommunityIcons name="plus" size={30} color={theme.onTint} />
        </Pressable>
      )}

      {undoError ? (
        <Snackbar
          message={undoError}
          onDismiss={dismissUndoError}
          bottomOffset={insets.bottom + 88}
        />
      ) : null}

      {deleted ? (
        <Snackbar
          message={`Deleted ${deleted.label}`}
          actionLabel="UNDO"
          onAction={undoDelete}
          onDismiss={dismissSnackbar}
          bottomOffset={insets.bottom + 88}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three + Spacing.one,
  },
  header: {
    paddingHorizontal: Spacing.three,
    paddingBottom: Spacing.three,
    gap: Spacing.two,
  },
  totalCard: {
    alignItems: 'center',
    paddingVertical: Spacing.four,
    borderRadius: Spacing.three,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    padding: Spacing.three,
    borderWidth: 1.5,
    borderRadius: Spacing.three,
    marginBottom: Spacing.two,
  },
  lockedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.one,
    paddingVertical: Spacing.one,
  },
  summaryLink: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: Spacing.two,
  },
  totalAmount: {
    fontSize: 36,
    lineHeight: 44,
    fontWeight: 700,
    fontVariant: ['tabular-nums'],
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.three,
    paddingBottom: Spacing.one,
  },
  empty: {
    alignItems: 'center',
    marginTop: Spacing.six,
    gap: Spacing.three,
  },
  emptyText: {
    textAlign: 'center',
  },
  fab: {
    position: 'absolute',
    right: Spacing.four,
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 4,
  },
});
