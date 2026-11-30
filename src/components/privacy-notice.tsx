import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { LAST_UPDATED, PRIVACY_SECTIONS } from '@/constants/privacy-notice';

/** The full privacy notice (same text as the published page). */
export function PrivacyNotice() {
  return (
    <View style={styles.container}>
      <ThemedText type="small" themeColor="textSecondary">
        Last updated {LAST_UPDATED}
      </ThemedText>
      {PRIVACY_SECTIONS.map((section) => (
        <View key={section.title} style={styles.section}>
          <ThemedText type="smallBold" accessibilityRole="header" style={styles.heading}>
            {section.title}
          </ThemedText>
          {section.paragraphs?.map((paragraph) => (
            <ThemedText key={paragraph} style={styles.paragraph}>
              {paragraph}
            </ThemedText>
          ))}
          {section.bullets?.map((bullet) => (
            <View key={bullet} style={styles.bullet}>
              <ThemedText style={styles.paragraph}>•</ThemedText>
              <ThemedText style={[styles.paragraph, styles.flex]}>{bullet}</ThemedText>
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: Spacing.four,
  },
  section: {
    gap: Spacing.two,
  },
  heading: {
    fontSize: 17,
  },
  paragraph: {
    fontSize: 15,
    lineHeight: 22,
  },
  bullet: {
    flexDirection: 'row',
    gap: Spacing.two,
    paddingLeft: Spacing.one,
  },
  flex: {
    flex: 1,
  },
});
