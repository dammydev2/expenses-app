import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { router, Stack } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CategoryIcon } from '@/components/category-icon';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { MAX_NOTE_LENGTH } from '@/db/repos/expenses';
import type { Category, ExpenseInput } from '@/db/types';
import { useTheme } from '@/hooks/use-theme';
import {
  addDays,
  formatLongDate,
  formatMonthLabel,
  lastDayOfMonth,
  parseISODate,
  toISODate,
  todayISO,
  type ISODate,
  type YearMonth,
} from '@/utils/dates';
import { centsToInputString, currencySymbol, parseAmountToCents } from '@/utils/money';

export type ExpenseFormValues = {
  amountCents?: number;
  categoryId: string | null;
  /** null: no date yet, the user must pick one (adding to a past month). */
  spentOn: ISODate | null;
  note?: string | null;
};

type Props = {
  categories: Category[];
  initialValues: ExpenseFormValues;
  submitLabel: string;
  onSubmit: (input: ExpenseInput) => Promise<void>;
  onDelete?: () => void;
  /** With no date yet: the month the calendar opens on and the date button names. */
  pickerMonth?: YearMonth;
  /** Show the expense without allowing changes (e.g. its month is closed). */
  readOnly?: boolean;
};

export function ExpenseForm({
  categories,
  initialValues,
  submitLabel,
  onSubmit,
  onDelete,
  pickerMonth,
  readOnly = false,
}: Props) {
  const theme = useTheme();
  const today = todayISO();
  const yesterday = addDays(today, -1);

  const [amountText, setAmountText] = useState(
    initialValues.amountCents ? centsToInputString(initialValues.amountCents) : '',
  );
  const [categoryId, setCategoryId] = useState(initialValues.categoryId);
  const [spentOn, setSpentOn] = useState(initialValues.spentOn);
  const [note, setNote] = useState(initialValues.note ?? '');
  const [showIosPicker, setShowIosPicker] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const amountCents = parseAmountToCents(amountText);

  // With no date chosen yet, the calendar opens on pickerMonth (its last day, never after today).
  const pickerStart =
    spentOn ??
    (pickerMonth && lastDayOfMonth(pickerMonth) < today ? lastDayOfMonth(pickerMonth) : today);
  const customDate = spentOn !== null && spentOn !== today && spentOn !== yesterday;

  function openDatePicker() {
    if (readOnly) return;
    if (error) setError(null);
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value: parseISODate(pickerStart),
        mode: 'date',
        maximumDate: new Date(),
        onValueChange: (_event, date) => setSpentOn(toISODate(date)),
      });
    } else {
      setShowIosPicker((visible) => !visible);
    }
  }

  async function handleSubmit() {
    if (saving || readOnly) return;
    if (amountCents === null) {
      setError('Enter an amount greater than 0, e.g. 65 or 12.50');
      return;
    }
    // The selected category may have been hidden or deleted meanwhile (via "Edit").
    if (!categoryId || !categories.some((c) => c.id === categoryId)) {
      setError('Choose a category');
      return;
    }
    if (!spentOn) {
      setError('Pick the date of this expense');
      return;
    }
    setError(null);
    setSaving(true);
    try {
      await onSubmit({ amountCents, categoryId, spentOn, note });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the expense');
      setSaving(false);
    }
  }

  const pickLabel = pickerMonth
    ? `Pick a date in ${formatMonthLabel(pickerMonth).split(' ')[0]}…`
    : 'Pick date…';

  const dateChip = (label: string, value: ISODate) => {
    const selected = spentOn === value;
    return (
      <Pressable
        key={label}
        accessibilityRole="button"
        accessibilityState={{ selected, disabled: readOnly }}
        disabled={readOnly}
        onPress={() => {
          setSpentOn(value);
          if (error) setError(null);
        }}
        style={[
          styles.chip,
          { borderColor: selected ? theme.tint : theme.border },
          selected && { backgroundColor: theme.tint },
        ]}>
        <ThemedText type="small" style={selected && { color: theme.onTint }}>
          {label}
        </ThemedText>
      </Pressable>
    );
  };

  return (
    <>
      <Stack.Screen
        options={{
          headerRight: () =>
            readOnly ? null : (
              <Pressable
                accessibilityRole="button"
                onPress={handleSubmit}
                disabled={saving}
                hitSlop={12}>
                <ThemedText type="smallBold" style={{ color: theme.tint, fontSize: 16 }}>
                  Save
                </ThemedText>
              </Pressable>
            ),
        }}
      />

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          style={{ backgroundColor: theme.background }}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled">
          {/* Amount */}
          <View
            style={[
              styles.amountRow,
              { borderColor: error && amountCents === null ? theme.danger : theme.border },
            ]}>
            <ThemedText style={styles.currency} themeColor="textSecondary">
              {currencySymbol()}
            </ThemedText>
            <TextInput
              accessibilityLabel="Amount"
              autoFocus={!initialValues.amountCents && !readOnly}
              editable={!readOnly}
              keyboardType="decimal-pad"
              placeholder="0.00"
              placeholderTextColor={theme.textSecondary}
              value={amountText}
              onChangeText={(text) => {
                setAmountText(text);
                if (error) setError(null);
              }}
              style={[styles.amountInput, { color: theme.text }]}
              maxLength={12}
              selectTextOnFocus
            />
          </View>

          {/* Category */}
          <View style={styles.labelRow}>
            <ThemedText type="smallBold" themeColor="textSecondary" style={styles.labelText}>
              CATEGORY
            </ThemedText>
            {readOnly ? null : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Edit categories"
                hitSlop={12}
                onPress={() => router.push('/categories')}>
                <ThemedText type="smallBold" style={{ color: theme.tint }}>
                  Edit
                </ThemedText>
              </Pressable>
            )}
          </View>
          <View style={styles.categoryGrid}>
            {categories.map((category) => {
              const selected = category.id === categoryId;
              return (
                <Pressable
                  key={category.id}
                  accessibilityRole="button"
                  accessibilityLabel={category.name}
                  accessibilityState={{ selected, disabled: readOnly }}
                  disabled={readOnly}
                  onPress={() => {
                    setCategoryId(category.id);
                    if (error) setError(null);
                  }}
                  style={[
                    styles.categoryCell,
                    {
                      borderColor: selected ? category.color : theme.border,
                      backgroundColor: selected ? `${category.color}1A` : 'transparent',
                    },
                  ]}>
                  <CategoryIcon icon={category.icon} color={category.color} size={36} />
                  <ThemedText type="small" numberOfLines={1} style={styles.categoryName}>
                    {category.name}
                  </ThemedText>
                </Pressable>
              );
            })}
          </View>

          {/* Date */}
          <ThemedText type="smallBold" themeColor="textSecondary" style={styles.label}>
            DATE
          </ThemedText>
          <View style={styles.chips}>
            {dateChip('Today', today)}
            {dateChip('Yesterday', yesterday)}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                spentOn ? `Date: ${formatLongDate(spentOn)}. Change date` : pickLabel
              }
              disabled={readOnly}
              onPress={openDatePicker}
              style={[
                styles.chip,
                {
                  borderColor:
                    customDate || spentOn === null
                      ? spentOn === null && error
                        ? theme.danger
                        : theme.tint
                      : theme.border,
                },
              ]}>
              <ThemedText type="small">
                {customDate ? formatLongDate(spentOn) : spentOn === null ? pickLabel : 'Pick date…'}
              </ThemedText>
            </Pressable>
          </View>
          {Platform.OS === 'ios' && showIosPicker ? (
            <DateTimePicker
              value={parseISODate(pickerStart)}
              mode="date"
              display="inline"
              maximumDate={new Date()}
              onValueChange={(_event, date) => setSpentOn(toISODate(date))}
            />
          ) : null}

          {/* Note */}
          <ThemedText type="smallBold" themeColor="textSecondary" style={styles.label}>
            NOTE (OPTIONAL)
          </ThemedText>
          <TextInput
            accessibilityLabel="Note"
            placeholder="e.g. Aldi, weekly shop"
            placeholderTextColor={theme.textSecondary}
            value={note}
            onChangeText={setNote}
            maxLength={MAX_NOTE_LENGTH}
            editable={!readOnly}
            style={[styles.noteInput, { color: theme.text, borderColor: theme.border }]}
            returnKeyType="done"
            onSubmitEditing={handleSubmit}
          />

          {error ? (
            <ThemedText accessibilityRole="alert" style={[styles.error, { color: theme.danger }]}>
              {error}
            </ThemedText>
          ) : null}

          {readOnly ? null : (
            <Pressable
              accessibilityRole="button"
              onPress={handleSubmit}
              disabled={saving}
              style={({ pressed }) => [
                styles.primaryButton,
                { backgroundColor: theme.tint, opacity: pressed || saving ? 0.7 : 1 },
              ]}>
              {saving ? (
                <ActivityIndicator color={theme.onTint} />
              ) : (
                <ThemedText type="smallBold" style={{ color: theme.onTint, fontSize: 16 }}>
                  {submitLabel}
                </ThemedText>
              )}
            </Pressable>
          )}

          {onDelete && !readOnly ? (
            <Pressable
              accessibilityRole="button"
              onPress={onDelete}
              disabled={saving}
              style={styles.deleteButton}>
              <ThemedText type="smallBold" style={{ color: theme.danger, fontSize: 16 }}>
                Delete expense
              </ThemedText>
            </Pressable>
          ) : null}

          <SafeAreaView edges={['bottom']} />
        </ScrollView>
      </KeyboardAvoidingView>
    </>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  content: {
    padding: Spacing.three,
    gap: Spacing.two,
  },
  amountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 2,
    paddingBottom: Spacing.one,
    marginBottom: Spacing.two,
  },
  currency: {
    fontSize: 32,
    lineHeight: 44,
    marginRight: Spacing.two,
  },
  amountInput: {
    flex: 1,
    fontSize: 40,
    fontWeight: 600,
    paddingVertical: Spacing.one,
    fontVariant: ['tabular-nums'],
  },
  label: {
    marginTop: Spacing.three,
    letterSpacing: 0.5,
  },
  labelRow: {
    marginTop: Spacing.three,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  labelText: {
    letterSpacing: 0.5,
  },
  categoryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  categoryCell: {
    width: '31%',
    alignItems: 'center',
    gap: Spacing.one,
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.one,
    borderWidth: 1.5,
    borderRadius: Spacing.two,
  },
  categoryName: {
    textAlign: 'center',
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  chip: {
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderRadius: 999,
    borderWidth: 1.5,
  },
  noteInput: {
    borderWidth: 1,
    borderRadius: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two + Spacing.one,
    fontSize: 16,
  },
  error: {
    marginTop: Spacing.two,
  },
  primaryButton: {
    marginTop: Spacing.four,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 52,
    borderRadius: Spacing.two,
  },
  deleteButton: {
    alignItems: 'center',
    paddingVertical: Spacing.three,
  },
});
