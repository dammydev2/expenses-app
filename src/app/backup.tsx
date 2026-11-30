import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { type ComponentProps, useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BackupPasswordDialog } from '@/components/backup-password-dialog';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { countActiveExpenses, getLastBackupAt } from '@/db/repos/backup';
import { useTheme } from '@/hooks/use-theme';
import { BackupError, type BackupSummary } from '@/services/backup-format';
import {
  discardUndoableRestore,
  getUndoableRestore,
  openProtectedBackup,
  pickBackupFile,
  restoreBackup,
  shareBackup,
  shareExpensesCsv,
  undoLastRestore,
  type PickedBackup,
  type ProtectedBackup,
} from '@/services/backup';
import { formatLongDate, toISODate } from '@/utils/dates';

type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];
type Action = 'backup' | 'csv' | 'restore' | 'undo';
type Status = { kind: 'ok' | 'error'; text: string } | null;
type Dialog = { mode: 'create' } | { mode: 'enter'; picked: ProtectedBackup } | null;

const formatTimestamp = (ts: string) => formatLongDate(toISODate(new Date(ts)));
const plural = (n: number, word: string, many = `${word}s`) => `${n} ${n === 1 ? word : many}`;

function describeBackup(s: BackupSummary): string {
  const range =
    s.firstDay && s.lastDay ? ` from ${formatLongDate(s.firstDay)} to ${formatLongDate(s.lastDay)}` : '';
  return `${plural(s.expenseCount, 'expense')}${range}, ${plural(s.categoryCount, 'category', 'categories')}`;
}

export default function BackupScreen() {
  const theme = useTheme();
  if (Platform.OS === 'web') {
    return (
      <ThemedText themeColor="textSecondary" style={[styles.message, { backgroundColor: theme.background }]}>
        Backup and export are available in the Android and iOS app.
      </ThemedText>
    );
  }
  return <Backup />;
}

function Backup() {
  const db = useSQLiteContext();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [info, setInfo] = useState<{
    expenseCount: number;
    lastBackupAt: string | null;
    undoable: BackupSummary | null;
  } | null>(null);
  const [busy, setBusy] = useState<Action | null>(null);
  const [status, setStatus] = useState<Status>(null);
  const [protect, setProtect] = useState(false);
  const [dialog, setDialog] = useState<Dialog>(null);

  const load = useCallback(async () => {
    const [expenseCount, lastBackupAt, undoable] = await Promise.all([
      countActiveExpenses(db),
      getLastBackupAt(db),
      getUndoableRestore(),
    ]);
    setInfo({ expenseCount, lastBackupAt, undoable });
  }, [db]);

  useFocusEffect(
    useCallback(() => {
      load().catch((e) => setStatus({ kind: 'error', text: errorText(e) }));
    }, [load]),
  );

  async function run(action: Action, task: () => Promise<string | null>) {
    setBusy(action);
    setStatus(null);
    try {
      const message = await task();
      if (message) setStatus({ kind: 'ok', text: message });
    } catch (e) {
      setStatus({ kind: 'error', text: errorText(e) });
    } finally {
      setBusy(null);
      load().catch(() => {});
    }
  }

  const saveBackup = (password?: string) =>
    run('backup', async () => {
      const summary = await shareBackup(db, { password });
      return password
        ? `Password-protected backup ready: ${describeBackup(summary)}. Check that you saved it somewhere off this phone, and keep the password safe: without it the backup can't be opened.`
        : `Backup ready: ${describeBackup(summary)}. Check that you saved it somewhere off this phone.`;
    });

  const backup = () => (protect ? setDialog({ mode: 'create' }) : saveBackup());

  const exportCsv = () =>
    run('csv', async () => `Exported ${plural(await shareExpensesCsv(db), 'expense')}.`);

  const chooseRestore = () =>
    run('restore', async () => {
      const picked = await pickBackupFile();
      if (picked && 'protectedText' in picked) setDialog({ mode: 'enter', picked });
      else if (picked) confirmRestore(picked);
      return null;
    });

  function confirmRestore(picked: PickedBackup) {
    const current = info?.expenseCount ?? 0;
    Alert.alert(
      'Replace all data?',
      `Backup from ${formatTimestamp(picked.summary.exportedAt)}: ${describeBackup(picked.summary)}.\n\n` +
        `This replaces ${current === 0 ? 'everything' : `the ${plural(current, 'expense')}`} on this phone. ` +
        'You can undo it straight after.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Replace',
          style: 'destructive',
          onPress: () =>
            run('restore', async () => {
              await restoreBackup(db, picked.backup);
              return `Restored ${describeBackup(picked.summary)}.`;
            }),
        },
      ],
    );
  }

  const undo = () =>
    run('undo', async () => {
      await undoLastRestore(db);
      return 'Restore undone. Your previous data is back.';
    });

  const keep = () => {
    discardUndoableRestore();
    setStatus(null);
    load().catch(() => {});
  };

  if (!info) return <ActivityIndicator style={styles.message} />;

  return (
    <ScrollView
      style={{ backgroundColor: theme.background }}
      contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + Spacing.five }]}>
      <ThemedText type="small" themeColor="textSecondary">
        Your expenses are stored only on this phone. Save a backup to Google Drive or email it to
        yourself, so you can get everything back if the phone is lost or reset.
      </ThemedText>

      {info.undoable ? (
        <View style={[styles.card, { backgroundColor: theme.backgroundElement }]}>
          <CardHeader
            icon="backup-restore"
            title="Data restored from a backup"
            detail={`Your previous data (${describeBackup(info.undoable)}) is kept until you choose.`}
          />
          <View style={styles.row}>
            <Button label="Undo restore" busy={busy === 'undo'} disabled={busy !== null} onPress={undo} />
            <Button label="Keep" variant="secondary" disabled={busy !== null} onPress={keep} />
          </View>
        </View>
      ) : null}

      <View style={[styles.card, { backgroundColor: theme.backgroundElement }]}>
        <CardHeader
          icon="cloud-upload-outline"
          title="Back up everything"
          detail={
            info.lastBackupAt
              ? `Last backup: ${formatTimestamp(info.lastBackupAt)}. Includes expenses, categories and closed months.`
              : "You haven't made a backup yet. It includes expenses, categories and closed months."
          }
        />
        <View style={styles.switchRow}>
          <View style={styles.flex}>
            <ThemedText type="small">Protect with a password</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {protect
                ? "You'll need the password to restore it. If it's forgotten, the backup is lost."
                : 'Without a password, anyone who gets the file can read your expenses.'}
            </ThemedText>
          </View>
          <Switch
            accessibilityLabel="Protect with a password"
            value={protect}
            disabled={busy !== null}
            onValueChange={setProtect}
            trackColor={{ true: theme.tint, false: theme.border }}
            thumbColor={Platform.OS === 'android' ? theme.background : undefined}
          />
        </View>
        <Button
          label="Save backup"
          icon="content-save-outline"
          busy={busy === 'backup'}
          disabled={busy !== null}
          onPress={backup}
        />
      </View>

      <View style={[styles.card, { backgroundColor: theme.backgroundElement }]}>
        <CardHeader
          icon="file-delimited-outline"
          title="Export to a spreadsheet"
          detail={`${plural(info.expenseCount, 'expense')} as a CSV file for Excel or Google Sheets. To move your data to another phone, use a backup instead.`}
        />
        <Button
          label="Export CSV"
          variant="secondary"
          busy={busy === 'csv'}
          disabled={busy !== null || info.expenseCount === 0}
          onPress={exportCsv}
        />
      </View>

      <View style={[styles.card, { backgroundColor: theme.backgroundElement }]}>
        <CardHeader
          icon="database-import-outline"
          title="Restore from a backup"
          detail="Choose a backup file (.json). If it's password-protected you'll be asked for the password. You'll see what's in it before anything changes."
        />
        <Button
          label="Choose backup file"
          variant="secondary"
          busy={busy === 'restore'}
          disabled={busy !== null}
          onPress={chooseRestore}
        />
      </View>

      {status ? (
        <ThemedText
          accessibilityLiveRegion="polite"
          accessibilityRole={status.kind === 'error' ? 'alert' : undefined}
          type="small"
          style={{ color: status.kind === 'error' ? theme.danger : theme.text }}>
          {status.text}
        </ThemedText>
      ) : null}

      {dialog?.mode === 'create' ? (
        <BackupPasswordDialog
          mode="create"
          onCancel={() => setDialog(null)}
          onSubmit={async (password) => {
            setDialog(null);
            saveBackup(password);
            return null;
          }}
        />
      ) : null}
      {dialog?.mode === 'enter' ? (
        <BackupPasswordDialog
          mode="enter"
          fileName={dialog.picked.fileName}
          onCancel={() => setDialog(null)}
          onSubmit={async (password) => {
            try {
              const opened = await openProtectedBackup(dialog.picked, password);
              setDialog(null);
              confirmRestore(opened);
              return null;
            } catch (e) {
              if (e instanceof BackupError) return e.message;
              setDialog(null);
              setStatus({ kind: 'error', text: errorText(e) });
              return null;
            }
          }}
        />
      ) : null}
    </ScrollView>
  );
}

function errorText(e: unknown): string {
  if (e instanceof BackupError) return e.message;
  if (e instanceof Error) return e.message || 'Something went wrong.';
  return 'Something went wrong.';
}

function CardHeader({ icon, title, detail }: { icon: IconName; title: string; detail: string }) {
  const theme = useTheme();
  return (
    <View style={styles.header}>
      <MaterialCommunityIcons name={icon} size={26} color={theme.text} />
      <View style={styles.flex}>
        <ThemedText type="smallBold" style={styles.title}>
          {title}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {detail}
        </ThemedText>
      </View>
    </View>
  );
}

function Button({
  label,
  icon,
  variant = 'primary',
  busy = false,
  disabled = false,
  onPress,
}: {
  label: string;
  icon?: IconName;
  variant?: 'primary' | 'secondary';
  busy?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  const primary = variant === 'primary';
  const color = primary ? theme.onTint : theme.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled, busy }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        primary
          ? { backgroundColor: theme.tint }
          : { borderWidth: 1.5, borderColor: theme.border },
        { opacity: disabled && !busy ? 0.5 : pressed || busy ? 0.7 : 1 },
      ]}>
      {busy ? (
        <ActivityIndicator color={color} />
      ) : (
        <>
          {icon ? <MaterialCommunityIcons name={icon} size={20} color={color} /> : null}
          <ThemedText type="smallBold" style={{ color, fontSize: 16 }}>
            {label}
          </ThemedText>
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  message: {
    flex: 1,
    paddingTop: 64,
    textAlign: 'center',
  },
  content: {
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.three,
    gap: Spacing.three,
  },
  card: {
    padding: Spacing.three,
    borderRadius: Spacing.three,
    gap: Spacing.three,
  },
  header: {
    flexDirection: 'row',
    gap: Spacing.three,
  },
  title: {
    fontSize: 17,
    lineHeight: 24,
  },
  row: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  button: {
    flex: 1,
    flexDirection: 'row',
    gap: Spacing.two,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 50,
    borderRadius: Spacing.two,
    paddingHorizontal: Spacing.three,
  },
});
