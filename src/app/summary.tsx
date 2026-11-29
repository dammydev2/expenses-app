import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MonthExportButton } from '@/components/month-export-button';
import { MonthReport } from '@/components/month-report';
import { MonthSwitcher } from '@/components/month-switcher';
import { Spacing } from '@/constants/theme';
import { useMonthExport } from '@/hooks/use-month-export';
import { useTheme } from '@/hooks/use-theme';
import { currentMonth, formatMonthLabel, isValidYearMonth } from '@/utils/dates';

export default function SummaryScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ month?: string }>();
  const [month, setMonth] = useState(
    params.month && isValidYearMonth(params.month) && params.month <= currentMonth()
      ? params.month
      : currentMonth(),
  );
  const { exporting, chooseAndExport } = useMonthExport();

  return (
    <ScrollView
      style={{ backgroundColor: theme.background }}
      contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + Spacing.five }]}>
      <Stack.Screen
        options={{
          headerRight: () =>
            exporting ? (
              <ActivityIndicator color={theme.text} />
            ) : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Export ${formatMonthLabel(month)} as Excel or PDF`}
                hitSlop={12}
                onPress={() => chooseAndExport(month)}>
                <MaterialCommunityIcons name="file-export-outline" size={24} color={theme.text} />
              </Pressable>
            ),
        }}
      />
      <MonthSwitcher month={month} onChange={setMonth} />
      <MonthReport month={month} />
      <MonthExportButton month={month} exporting={exporting} onPress={() => chooseAndExport(month)} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: Spacing.three,
    gap: Spacing.three,
  },
});
