import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MonthExportButton } from '@/components/month-export-button';
import { MonthReport } from '@/components/month-report';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import {
  closeMonth,
  getMonthClosure,
  monthTotalCents,
  reopenMonth,
  type MonthClosure,
} from '@/db/repos/months';
import { useMonthExport } from '@/hooks/use-month-export';
import { useTheme } from '@/hooks/use-theme';
import { cancelMonthEndReminder, sendTestReminder } from '@/services/notifications';
import { compareMonths } from '@/utils/chart-math';
import {
  addMonths,
  currentMonth,
  formatLongDate,
  formatMonthLabel,
  isValidYearMonth,
  toISODate,
  type YearMonth,
} from '@/utils/dates';
import { formatCents } from '@/utils/money';

type State = {
  closure: MonthClosure | null;
  totalCents: number;
  previousCents: number;
};

export default function ReviewMonthScreen() {
  const { month } = useLocalSearchParams<{ month: string }>();
  const theme = useTheme();

  if (!isValidYearMonth(month)) {
    return (
      <ThemedText themeColor="textSecondary" style={[styles.message, { backgroundColor: theme.background }]}>
        This month doesn&apos;t exist.
      </ThemedText>
    );
  }
  return <Review month={month} />;
}

function Review({ month }: { month: YearMonth }) {
  const db = useSQLiteContext();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [state, setState] = useState<State | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { exporting, chooseAndExport } = useMonthExport();
  const [devNotice, setDevNotice] = useState<string | null>(null);

  const previousMonth = addMonths(month, -1);
  const label = formatMonthLabel(month);
  const name = label.split(' ')[0];
  const hasEnded = month < currentMonth();

  const load = useCallback(async () => {
    const [closure, totalCents, previousCents] = await Promise.all([
      getMonthClosure(db, month),
      monthTotalCents(db, month),
      monthTotalCents(db, previousMonth),
    ]);
    setState({ closure, totalCents, previousCents });
  }, [db, month, previousMonth]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong');
    } finally {
      setBusy(false);
    }
  }

  const close = () =>
    run(async () => {
      await closeMonth(db, month);
      await cancelMonthEndReminder(month).catch(() => {});
    });
  const reopen = () => run(() => reopenMonth(db, month));

  return (
    <ScrollView
      style={{ backgroundColor: theme.background }}
      contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + Spacing.five }]}>
      <Stack.Screen options={{ title: `Review ${label}` }} />

      {!state ? (
        <ActivityIndicator style={styles.message} />
      ) : (
        <>
          {/* Status + the one action that matters on this screen */}
          <View style={[styles.card, { backgroundColor: theme.backgroundElement }]}>
            <StatusLine month={month} closure={state.closure} hasEnded={hasEnded} />

            {hasEnded && (!state.closure || !state.closure.isLocked) ? (
              <PrimaryButton
                label={state.closure ? `Close ${name} again` : `Close ${name}`}
                icon="lock-outline"
                busy={busy}
                onPress={close}
              />
            ) : null}
            {state.closure?.isLocked ? (
              <SecondaryButton label={`Reopen ${name}`} busy={busy} onPress={reopen} />
            ) : null}
            {error ? (
              <ThemedText accessibilityRole="alert" style={{ color: theme.danger }}>
                {error}
              </ThemedText>
            ) : null}
          </View>

          <Comparison
            totalCents={state.totalCents}
            previousCents={state.previousCents}
            previousMonth={previousMonth}
          />

          <MonthReport month={month} />

          {state.totalCents > 0 ? (
            <MonthExportButton month={month} exporting={exporting} onPress={() => chooseAndExport(month)} />
          ) : null}

          {__DEV__ ? (
            <Pressable
              accessibilityRole="button"
              onPress={async () => {
                const sent = await sendTestReminder(db, month);
                setDevNotice(
                  sent
                    ? 'Test reminder scheduled: lock the phone or leave the app, it arrives in 10 seconds.'
                    : 'Notifications are not allowed for this app. Enable them in Android settings.',
                );
              }}
              style={styles.devLink}>
              <ThemedText type="small" themeColor="textSecondary">
                Dev only: send this month&apos;s reminder in 10 s
              </ThemedText>
              {devNotice ? (
                <ThemedText type="small" themeColor="textSecondary" style={styles.devNotice}>
                  {devNotice}
                </ThemedText>
              ) : null}
            </Pressable>
          ) : null}
        </>
      )}
    </ScrollView>
  );
}

function StatusLine({
  month,
  closure,
  hasEnded,
}: {
  month: YearMonth;
  closure: MonthClosure | null;
  hasEnded: boolean;
}) {
  const theme = useTheme();
  const name = formatMonthLabel(month).split(' ')[0];
  const nextMonthName = formatMonthLabel(addMonths(month, 1)).split(' ')[0];

  let icon: 'lock' | 'lock-open-variant-outline' | 'calendar-clock' | 'clipboard-check-outline';
  let title: string;
  let detail: string;
  if (!hasEnded) {
    icon = 'calendar-clock';
    title = `${name} isn't over yet`;
    detail = `You can review and close it from 1 ${nextMonthName}.`;
  } else if (!closure) {
    icon = 'clipboard-check-outline';
    title = `Ready to close ${name}?`;
    detail = `Check the figures below. Closing locks ${name}'s expenses so they can't change by accident. You can reopen it later.`;
  } else if (closure.isLocked) {
    icon = 'lock';
    title = `${name} is closed`;
    detail = `Closed on ${formatLongDate(toISODate(new Date(closure.closedAt)))} at ${formatCents(closure.totalCents)}. Expenses in ${name} are locked.`;
  } else {
    icon = 'lock-open-variant-outline';
    title = `${name} is reopened`;
    detail = `Expenses can be edited. Close it again when you're done.`;
  }

  return (
    <View style={styles.status}>
      <MaterialCommunityIcons name={icon} size={28} color={theme.text} />
      <View style={styles.flex}>
        <ThemedText type="smallBold" style={styles.statusTitle}>
          {title}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {detail}
        </ThemedText>
      </View>
    </View>
  );
}

function Comparison({
  totalCents,
  previousCents,
  previousMonth,
}: {
  totalCents: number;
  previousCents: number;
  previousMonth: YearMonth;
}) {
  const theme = useTheme();
  const previousName = formatMonthLabel(previousMonth).split(' ')[0];
  const change = compareMonths(totalCents, previousCents);

  let icon: 'arrow-up' | 'arrow-down' | 'equal' | 'minus';
  let text: string;
  switch (change.kind) {
    case 'more':
      icon = 'arrow-up';
      text = `${formatCents(change.diffCents)} more than ${previousName} (+${change.percent}%)`;
      break;
    case 'less':
      icon = 'arrow-down';
      text = `${formatCents(change.diffCents)} less than ${previousName} (−${change.percent}%)`;
      break;
    case 'same':
      icon = 'equal';
      text = `The same as ${previousName}`;
      break;
    default:
      icon = 'minus';
      text = `No spending recorded in ${previousName} to compare with`;
  }

  return (
    <View style={styles.comparison} accessible accessibilityLabel={`Compared with ${previousName}: ${text}`}>
      <MaterialCommunityIcons name={icon} size={18} color={theme.textSecondary} />
      <ThemedText type="small" themeColor="textSecondary" style={styles.flex}>
        {text}
        {change.kind !== 'no-previous' ? ` · ${previousName}: ${formatCents(previousCents)}` : ''}
      </ThemedText>
    </View>
  );
}

function PrimaryButton({
  label,
  icon,
  busy,
  onPress,
}: {
  label: string;
  icon: 'lock-outline';
  busy: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      disabled={busy}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: theme.tint, opacity: pressed || busy ? 0.7 : 1 },
      ]}>
      {busy ? (
        <ActivityIndicator color={theme.onTint} />
      ) : (
        <>
          <MaterialCommunityIcons name={icon} size={20} color={theme.onTint} />
          <ThemedText type="smallBold" style={{ color: theme.onTint, fontSize: 16 }}>
            {label}
          </ThemedText>
        </>
      )}
    </Pressable>
  );
}

function SecondaryButton({ label, busy, onPress }: { label: string; busy: boolean; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      disabled={busy}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { borderWidth: 1.5, borderColor: theme.border, opacity: pressed || busy ? 0.6 : 1 },
      ]}>
      <ThemedText type="smallBold" style={{ fontSize: 16 }}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  content: {
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.three,
    gap: Spacing.three,
  },
  message: {
    flex: 1,
    paddingTop: 64,
    textAlign: 'center',
  },
  card: {
    padding: Spacing.three,
    borderRadius: Spacing.three,
    gap: Spacing.three,
  },
  status: {
    flexDirection: 'row',
    gap: Spacing.three,
  },
  statusTitle: {
    fontSize: 17,
    lineHeight: 24,
  },
  comparison: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  devLink: {
    alignItems: 'center',
    paddingVertical: Spacing.three,
    gap: Spacing.one,
  },
  devNotice: {
    textAlign: 'center',
  },
  button: {
    flexDirection: 'row',
    gap: Spacing.two,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 50,
    borderRadius: Spacing.two,
  },
});
