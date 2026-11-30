import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import Constants from 'expo-constants';
import { Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PrivacyNotice } from '@/components/privacy-notice';
import { ThemedText } from '@/components/themed-text';
import { CONTACT_EMAIL, PRIVACY_POLICY_URL } from '@/constants/privacy-notice';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export default function AboutScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const version = Constants.expoConfig?.version;

  const link = (icon: 'open-in-new' | 'email-outline', label: string, url: string) => (
    <Pressable
      accessibilityRole="link"
      onPress={() => Linking.openURL(url).catch(() => {})}
      style={({ pressed }) => [
        styles.card,
        styles.row,
        { backgroundColor: pressed ? theme.backgroundSelected : theme.backgroundElement },
      ]}>
      <MaterialCommunityIcons name={icon} size={22} color={theme.tint} />
      <ThemedText type="smallBold" style={[styles.flex, { color: theme.tint }]}>
        {label}
      </ThemedText>
    </Pressable>
  );

  return (
    <ScrollView
      style={{ backgroundColor: theme.background }}
      contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + Spacing.five }]}>
      <View style={styles.header}>
        <ThemedText type="subtitle">Expense Tracker</ThemedText>
        {version ? (
          <ThemedText type="small" themeColor="textSecondary">
            Version {version}
          </ThemedText>
        ) : null}
      </View>

      <PrivacyNotice />

      <View style={styles.links}>
        {link('open-in-new', 'Privacy notice on the web', PRIVACY_POLICY_URL)}
        {link('email-outline', `Contact: ${CONTACT_EMAIL}`, `mailto:${CONTACT_EMAIL}`)}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.three,
    gap: Spacing.four,
  },
  header: {
    gap: Spacing.one,
  },
  links: {
    gap: Spacing.two,
  },
  card: {
    padding: Spacing.three,
    borderRadius: Spacing.three,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  flex: {
    flex: 1,
  },
});
