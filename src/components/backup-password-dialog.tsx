import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { backupPasswordProblem, MIN_BACKUP_PASSWORD_LENGTH } from '@/services/backup-crypto';

type Props = {
  /** 'create': choose a password for a new backup. 'enter': unlock a protected backup. */
  mode: 'create' | 'enter';
  /** The file being unlocked ('enter' only). */
  fileName?: string;
  onCancel: () => void;
  /** Return a message to show (e.g. wrong password) to keep the dialog open. */
  onSubmit: (password: string) => Promise<string | null>;
};

/** Asks for a backup password. Render it only while needed: it starts empty each time. */
export function BackupPasswordDialog({ mode, fileName, onCancel, onSubmit }: Props) {
  const theme = useTheme();
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const creating = mode === 'create';

  async function submit() {
    if (busy) return;
    const problem = creating
      ? backupPasswordProblem(password, confirmation)
      : password
        ? null
        : 'Enter the password for this backup.';
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const message = await onSubmit(password);
      if (message) setError(message);
    } finally {
      setBusy(false);
    }
  }

  const input = (
    label: string,
    value: string,
    onChange: (text: string) => void,
    options: { autoFocus?: boolean; last?: boolean },
  ) => (
    <TextInput
      accessibilityLabel={label}
      placeholder={label}
      placeholderTextColor={theme.textSecondary}
      value={value}
      onChangeText={(text) => {
        onChange(text);
        if (error) setError(null);
      }}
      secureTextEntry={!visible}
      autoCapitalize="none"
      autoCorrect={false}
      autoComplete="off"
      textContentType={creating ? 'newPassword' : 'password'}
      autoFocus={options.autoFocus}
      editable={!busy}
      returnKeyType={options.last ? 'done' : 'next'}
      onSubmitEditing={options.last ? submit : undefined}
      style={[
        styles.input,
        { color: theme.text, borderColor: error ? theme.danger : theme.border },
      ]}
    />
  );

  return (
    <Modal transparent animationType="fade" onRequestClose={busy ? () => {} : onCancel}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={[styles.backdrop, { backgroundColor: 'rgba(0,0,0,0.5)' }]}>
        <View
          accessibilityViewIsModal
          style={[styles.dialog, { backgroundColor: theme.backgroundElement }]}>
          <ThemedText type="smallBold" style={styles.title}>
            {creating ? 'Protect with a password' : 'This backup is protected'}
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {creating
              ? `Anyone who gets the file will need this password to read it. Use at least ${MIN_BACKUP_PASSWORD_LENGTH} characters.`
              : `Enter the password used when ${fileName ? `“${fileName}”` : 'this backup'} was saved.`}
          </ThemedText>

          {input('Password', password, setPassword, { autoFocus: true, last: !creating })}
          {creating
            ? input('Repeat password', confirmation, setConfirmation, { last: true })
            : null}

          <Pressable
            accessibilityRole="switch"
            accessibilityState={{ checked: visible }}
            onPress={() => setVisible((v) => !v)}
            style={styles.show}>
            <MaterialCommunityIcons
              name={visible ? 'eye-off-outline' : 'eye-outline'}
              size={18}
              color={theme.textSecondary}
            />
            <ThemedText type="small" themeColor="textSecondary">
              {visible ? 'Hide password' : 'Show password'}
            </ThemedText>
          </Pressable>

          {creating ? (
            <View style={[styles.warning, { borderColor: theme.danger }]}>
              <MaterialCommunityIcons name="alert-outline" size={20} color={theme.danger} />
              <ThemedText type="small" style={styles.flex}>
                Write the password down somewhere safe. If you forget it, this backup can never be
                opened: nobody can reset or recover it, not even the developer.
              </ThemedText>
            </View>
          ) : null}

          {error ? (
            <ThemedText accessibilityRole="alert" type="small" style={{ color: theme.danger }}>
              {error}
            </ThemedText>
          ) : null}

          <View style={styles.buttons}>
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={onCancel}
              style={({ pressed }) => [
                styles.button,
                {
                  borderWidth: 1.5,
                  borderColor: theme.border,
                  opacity: busy ? 0.5 : pressed ? 0.7 : 1,
                },
              ]}>
              <ThemedText type="smallBold">Cancel</ThemedText>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ busy }}
              disabled={busy}
              onPress={submit}
              style={({ pressed }) => [
                styles.button,
                { backgroundColor: theme.tint, opacity: pressed || busy ? 0.7 : 1 },
              ]}>
              {busy ? (
                <ActivityIndicator color={theme.onTint} />
              ) : (
                <ThemedText type="smallBold" style={{ color: theme.onTint }}>
                  {creating ? 'Save backup' : 'Open'}
                </ThemedText>
              )}
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  backdrop: {
    flex: 1,
    justifyContent: 'center',
    padding: Spacing.three,
  },
  dialog: {
    borderRadius: Spacing.three,
    padding: Spacing.three,
    gap: Spacing.three,
  },
  title: {
    fontSize: 18,
    lineHeight: 24,
  },
  input: {
    borderWidth: 1.5,
    borderRadius: Spacing.two,
    paddingHorizontal: Spacing.three,
    minHeight: 50,
    fontSize: 17,
  },
  show: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    alignSelf: 'flex-start',
    minHeight: 32,
  },
  warning: {
    flexDirection: 'row',
    gap: Spacing.two,
    borderWidth: 1,
    borderRadius: Spacing.two,
    padding: Spacing.two,
  },
  buttons: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  button: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
    borderRadius: Spacing.two,
  },
});
