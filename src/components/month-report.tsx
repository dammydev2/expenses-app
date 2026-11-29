import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useMemo, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { CategoryBreakdown } from '@/components/charts/category-breakdown';
import { DailyBarChart } from '@/components/charts/daily-bar-chart';
import { DonutChart } from '@/components/charts/donut-chart';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useMonthReport } from '@/hooks/use-month-report';
import { useTheme } from '@/hooks/use-theme';
import {
  daysElapsed,
  fillDailyTotals,
  foldCategories,
  OTHER_KEY,
} from '@/utils/chart-math';
import { formatLongDate, type YearMonth } from '@/utils/dates';
import { formatCents, sumCents } from '@/utils/money';

/**
 * The month's figures and charts: total, KPIs, category donut + breakdown, daily bars.
 * Used by the Summary screen (any month) and the Review screen (a month being closed).
 * Render it inside a ScrollView.
 */
export function MonthReport({ month }: { month: YearMonth }) {
  const theme = useTheme();
  // Selections belong to a month; switching months clears them without an extra render.
  const [selection, setSelection] = useState<{
    month: YearMonth;
    slice: string | null;
    day: number | null;
  }>({ month, slice: null, day: null });
  const selectedSlice = selection.month === month ? selection.slice : null;
  const selectedDay = selection.month === month ? selection.day : null;
  const setSelectedSlice = (slice: string | null) =>
    setSelection({ month, slice, day: selectedDay });
  const setSelectedDay = (day: number | null) =>
    setSelection({ month, slice: selectedSlice, day });
  const [showDayTable, setShowDayTable] = useState(false);
  const { report, stale, error } = useMonthReport(month);

  const derived = useMemo(() => {
    if (!report) return null;
    const total = sumCents(report.categoryTotals.map((t) => t.totalCents));
    const slices = foldCategories(report.categoryTotals);
    const points = fillDailyTotals(report.month, report.dailyTotals);
    const elapsed = daysElapsed(report.month);
    const biggestDay = points.reduce<(typeof points)[number] | null>(
      (best, p) => (p.totalCents > (best?.totalCents ?? 0) ? p : best),
      null,
    );
    return { total, slices, points, elapsed, biggestDay };
  }, [report]);

  /** Selecting a row selects its donut slice, or "Other" if it was folded in. */
  function selectCategory(categoryId: string) {
    if (!derived) return;
    const sliceKey = derived.slices.some((s) => s.key === categoryId) ? categoryId : OTHER_KEY;
    setSelectedSlice(selectedSlice === sliceKey ? null : sliceKey);
  }

  if (!report || !derived) {
    return (
      <View style={styles.loading}>
        {error ? (
          <ThemedText style={{ color: theme.danger }}>{error}</ThemedText>
        ) : (
          <ActivityIndicator />
        )}
      </View>
    );
  }

  const { total, slices, points, elapsed, biggestDay } = derived;
  const selectedPoint = selectedDay !== null ? points[selectedDay] : null;
  const readoutPoint = selectedPoint ?? biggestDay;
  const selectedCategoryId =
    selectedSlice && selectedSlice !== OTHER_KEY ? selectedSlice : null;

  return (
    <View style={{ opacity: stale ? 0.5 : 1, gap: Spacing.four }}>
        {/* Hero + KPIs */}
        <View style={styles.hero}>
          <ThemedText type="small" themeColor="textSecondary">
            Spent
          </ThemedText>
          <ThemedText style={styles.heroValue}>{formatCents(total)}</ThemedText>
        </View>

        {total === 0 ? (
          <View style={styles.empty}>
            <MaterialCommunityIcons name="chart-donut" size={48} color={theme.textSecondary} />
            <ThemedText themeColor="textSecondary" style={styles.centerText}>
              No spending recorded for this month.
            </ThemedText>
          </View>
        ) : (
          <>
            <View style={styles.kpiRow}>
              <Kpi
                label="Daily average"
                value={elapsed > 0 ? formatCents(Math.round(total / elapsed)) : '—'}
                detail={`over ${elapsed} ${elapsed === 1 ? 'day' : 'days'}`}
              />
              <Kpi
                label="Biggest day"
                value={biggestDay ? formatCents(biggestDay.totalCents) : '—'}
                detail={biggestDay ? formatLongDate(biggestDay.day) : ''}
              />
            </View>

            {/* Where it went */}
            <Section title="Where it went">
              <DonutChart
                slices={slices}
                totalCents={total}
                selectedKey={selectedSlice}
                onSelect={setSelectedSlice}
              />
              {slices.some((s) => s.isOther) ? (
                <ThemedText type="small" themeColor="textSecondary" style={styles.centerText}>
                  Smaller categories are grouped as “Other”.
                </ThemedText>
              ) : null}
              <CategoryBreakdown
                totals={report.categoryTotals}
                totalCents={total}
                selectedId={selectedCategoryId}
                onSelect={selectCategory}
              />
            </Section>

            {/* By day */}
            <Section
              title="Spending by day"
              action={
                <Pressable
                  accessibilityRole="button"
                  hitSlop={8}
                  onPress={() => setShowDayTable((v) => !v)}>
                  <ThemedText type="smallBold" style={{ color: theme.tint }}>
                    {showDayTable ? 'Show chart' : 'Show table'}
                  </ThemedText>
                </Pressable>
              }>
              {showDayTable ? (
                <DayTable points={points} />
              ) : (
                <>
                  <View style={styles.readout}>
                    {readoutPoint && readoutPoint.totalCents > 0 ? (
                      <>
                        <ThemedText style={styles.readoutValue}>
                          {formatCents(readoutPoint.totalCents)}
                        </ThemedText>
                        <ThemedText type="small" themeColor="textSecondary">
                          {selectedPoint ? '' : 'Highest · '}
                          {formatLongDate(readoutPoint.day)} · {readoutPoint.count}{' '}
                          {readoutPoint.count === 1 ? 'expense' : 'expenses'}
                        </ThemedText>
                      </>
                    ) : (
                      <ThemedText type="small" themeColor="textSecondary">
                        {selectedPoint ? `${formatLongDate(selectedPoint.day)} · no spending` : ' '}
                      </ThemedText>
                    )}
                  </View>
                  <DailyBarChart
                    points={points}
                    selectedIndex={selectedDay}
                    onSelect={setSelectedDay}
                  />
                  <ThemedText type="small" themeColor="textSecondary" style={styles.centerText}>
                    Tap or drag across the chart to see a day.
                  </ThemedText>
                </>
              )}
            </Section>
          </>
        )}
    </View>
  );
}

function Kpi({ label, value, detail }: { label: string; value: string; detail: string }) {
  const theme = useTheme();
  return (
    <View style={[styles.kpi, { backgroundColor: theme.backgroundElement }]}>
      <ThemedText type="small" themeColor="textSecondary">
        {label}
      </ThemedText>
      <ThemedText style={styles.kpiValue}>{value}</ThemedText>
      <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
        {detail}
      </ThemedText>
    </View>
  );
}

function Section({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        <ThemedText type="smallBold" style={styles.sectionTitle}>
          {title}
        </ThemedText>
        {action}
      </View>
      {children}
    </View>
  );
}

/** Table view of the daily chart: every day with spending. */
function DayTable({ points }: { points: ReturnType<typeof fillDailyTotals> }) {
  const theme = useTheme();
  const days = points.filter((p) => p.totalCents > 0);
  return (
    <View>
      {days.map((p) => (
        <View key={p.day} style={[styles.tableRow, { borderBottomColor: theme.border }]}>
          <ThemedText style={styles.flex}>{formatLongDate(p.day)}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary" style={styles.tableCount}>
            {p.count}×
          </ThemedText>
          <ThemedText style={styles.tableAmount}>{formatCents(p.totalCents)}</ThemedText>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  loading: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 240,
  },
  hero: {
    alignItems: 'center',
  },
  heroValue: {
    fontSize: 44,
    lineHeight: 52,
    fontWeight: 700,
  },
  kpiRow: {
    flexDirection: 'row',
    gap: Spacing.three,
  },
  kpi: {
    flex: 1,
    padding: Spacing.three,
    borderRadius: Spacing.three,
    gap: 2,
  },
  kpiValue: {
    fontSize: 20,
    lineHeight: 28,
    fontWeight: 700,
  },
  section: {
    gap: Spacing.three,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  sectionTitle: {
    fontSize: 18,
    lineHeight: 26,
  },
  readout: {
    minHeight: 48,
  },
  readoutValue: {
    fontSize: 20,
    lineHeight: 28,
    fontWeight: 700,
  },
  centerText: {
    textAlign: 'center',
  },
  empty: {
    alignItems: 'center',
    gap: Spacing.three,
    marginTop: Spacing.five,
  },
  tableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingVertical: Spacing.two,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  tableCount: {
    fontVariant: ['tabular-nums'],
  },
  tableAmount: {
    minWidth: 88,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
});
