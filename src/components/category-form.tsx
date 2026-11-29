import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Stack } from 'expo-router';
import { useState, type ComponentProps, type ReactNode } from 'react';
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
import { CATEGORY_COLORS, CATEGORY_ICONS } from '@/constants/category-options';
import { categoryColor, isNeutralColor } from '@/constants/chart-palette';
import { Spacing } from '@/constants/theme';
import { MAX_CATEGORY_NAME_LENGTH, type CategoryInput } from '@/db/repos/categories';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';

type Props = {
  initialValues: CategoryInput;
  submitLabel: string;
  onSubmit: (input: CategoryInput) => Promise<void>;
  /** Extra content under the save button (remove / restore). */
  footer?: ReactNode;
};

export function CategoryForm({ initialValues, submitLabel, onSubmit, footer }: Props) {
  const theme = useTheme();
  const scheme = useColorScheme();
  const [name, setName] = useState(initialValues.name);
  const [icon, setIcon] = useState(initialValues.icon);
  const [color, setColor] = useState(initialValues.color.toLowerCase());
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Keep a stored icon that isn't in the list (e.g. from an older version) selectable.
  const icons: readonly string[] = (CATEGORY_ICONS as readonly string[]).includes(icon)
    ? CATEGORY_ICONS
    : [icon, ...CATEGORY_ICONS];
  const tint = categoryColor(color, scheme);

  async function handleSubmit() {
    if (saving) return;
    if (!name.trim()) {
      setError('Enter a name for the category.');
      return;
    }
    setError(null);
    setSaving(true);
    try {
      await onSubmit({ name, icon, color });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the category');
      setSaving(false);
    }
  }

  return (
    <>
      <Stack.Screen
        options={{
          headerRight: () => (
            <Pressable accessibilityRole="button" onPress={handleSubmit} disabled={saving} hitSlop={12}>
              <ThemedText type="smallBold" style={{ color: theme.tint, fontSize: 16 }}>
                Save
              </ThemedText>
            </Pressable>
          ),
        }}
      />
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          style={{ backgroundColor: theme.background }}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled">
          {/* Preview + name */}
          <View style={styles.nameRow}>
            <CategoryIcon icon={icon} color={color} size={52} />
            <TextInput
              accessibilityLabel="Category name"
              autoFocus={!initialValues.name}
              placeholder="e.g. Electricity"
              placeholderTextColor={theme.textSecondary}
              value={name}
              onChangeText={(text) => {
                setName(text);
                if (error) setError(null);
              }}
              maxLength={MAX_CATEGORY_NAME_LENGTH}
              returnKeyType="done"
              onSubmitEditing={handleSubmit}
              style={[
                styles.nameInput,
                { color: theme.text, borderColor: error ? theme.danger : theme.border },
              ]}
            />
          </View>

          {error ? (
            <ThemedText accessibilityRole="alert" style={{ color: theme.danger }}>
              {error}
            </ThemedText>
          ) : null}

          {/* Colour */}
          <ThemedText type="smallBold" themeColor="textSecondary" style={styles.label}>
            COLOUR
          </ThemedText>
          <View style={styles.swatches}>
            {CATEGORY_COLORS.map((option) => {
              const selected = option.light === color;
              const swatch = categoryColor(option.light, scheme);
              return (
                <Pressable
                  key={option.light}
                  accessibilityRole="button"
                  accessibilityLabel={`Colour ${option.label}`}
                  accessibilityState={{ selected }}
                  onPress={() => setColor(option.light)}
                  style={[styles.swatchRing, { borderColor: selected ? swatch : 'transparent' }]}>
                  <View style={[styles.swatch, { backgroundColor: swatch }]}>
                    {selected ? <MaterialCommunityIcons name="check" size={18} color="#fff" /> : null}
                  </View>
                </Pressable>
              );
            })}
          </View>
          {isNeutralColor(color) ? (
            <ThemedText type="small" themeColor="textSecondary">
              Grey categories are grouped into “Other” on the Summary charts.
            </ThemedText>
          ) : null}

          {/* Icon */}
          <ThemedText type="smallBold" themeColor="textSecondary" style={styles.label}>
            ICON
          </ThemedText>
          <View style={styles.icons}>
            {icons.map((name) => {
              const selected = name === icon;
              return (
                <Pressable
                  key={name}
                  accessibilityRole="button"
                  accessibilityLabel={`Icon ${name.replace(/-/g, ' ')}`}
                  accessibilityState={{ selected }}
                  onPress={() => setIcon(name)}
                  style={[
                    styles.iconCell,
                    {
                      borderColor: selected ? tint : theme.border,
                      backgroundColor: selected ? `${tint}22` : 'transparent',
                    },
                  ]}>
                  <MaterialCommunityIcons
                    name={name as ComponentProps<typeof MaterialCommunityIcons>['name']}
                    size={24}
                    color={selected ? tint : theme.textSecondary}
                  />
                </Pressable>
              );
            })}
          </View>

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

          {footer}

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
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  nameInput: {
    flex: 1,
    borderWidth: 1,
    borderRadius: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two + Spacing.one,
    fontSize: 18,
  },
  label: {
    marginTop: Spacing.three,
    letterSpacing: 0.5,
  },
  swatches: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  swatchRing: {
    padding: 3,
    borderRadius: 999,
    borderWidth: 2,
  },
  swatch: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  icons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  iconCell: {
    width: 48,
    height: 48,
    borderRadius: Spacing.two,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryButton: {
    marginTop: Spacing.four,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 52,
    borderRadius: Spacing.two,
  },
});
