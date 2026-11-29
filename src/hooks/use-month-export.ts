import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { Alert, Platform } from 'react-native';

import { shareMonthExport, type MonthExportFormat } from '@/services/month-export';
import { formatMonthLabel, type YearMonth } from '@/utils/dates';

/** "Export October 2026" → choose Excel or PDF → share sheet. */
export function useMonthExport() {
  const db = useSQLiteContext();
  const [exporting, setExporting] = useState(false);

  const run = useCallback(
    async (month: YearMonth, format: MonthExportFormat) => {
      setExporting(true);
      try {
        await shareMonthExport(db, month, format);
      } catch (e) {
        Alert.alert("Couldn't export", e instanceof Error ? e.message : 'Something went wrong.');
      } finally {
        setExporting(false);
      }
    },
    [db],
  );

  const chooseAndExport = useCallback(
    (month: YearMonth) => {
      if (Platform.OS === 'web') {
        Alert.alert('Not available', 'Exporting a month is available in the Android and iOS app.');
        return;
      }
      Alert.alert(`Export ${formatMonthLabel(month)}`, 'Choose a format. You can then save or send the file.', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'PDF', onPress: () => run(month, 'pdf') },
        { text: 'Excel', onPress: () => run(month, 'xlsx') },
      ]);
    },
    [run],
  );

  return { exporting, chooseAndExport };
}
