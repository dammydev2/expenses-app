import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { ActivityIndicator, Pressable, StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { formatMonthLabel, type YearMonth } from '@/utils/dates';

/** Full-width "Export October 2026 · Excel or PDF" button. */
export function MonthExportButton({
  month,
  exporting,
  onPress,
}: {
  month: YearMonth;
  exporting: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  const label = formatMonthLabel(month);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Export ${label} as Excel or PDF`}
      accessibilityState={{ busy: exporting, disabled: exporting }}
      disabled={exporting}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { borderColor: theme.border, opacity: pressed || exporting ? 0.6 : 1 },
      ]}>
      {exporting ? (
        <ActivityIndicator color={theme.text} />
      ) : (
        <>
          <MaterialCommunityIcons name="file-export-outline" size={20} color={theme.text} />
          <ThemedText type="smallBold" style={styles.label}>
            Export {label}
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            Excel or PDF
          </ThemedText>
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
    minHeight: 50,
    borderRadius: Spacing.two,
    borderWidth: 1.5,
    paddingHorizontal: Spacing.three,
  },
  label: {
    fontSize: 16,
  },
});
