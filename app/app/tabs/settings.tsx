import { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  Alert,
  ScrollView,
  Switch,
  Linking,
  Platform,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import DateTimePicker, { DateTimePickerAndroid, DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Colors, FontSize, Spacing, Fonts } from '../../src/constants/theme';
import Constants from 'expo-constants';
import { checkApiConnection } from '../../src/services/api';
import { clearConnection, getConnection } from '../../src/services/connection';
import { journalHost } from '../../src/state/connectMachine';
import { fetchMetadata, forgetServerMetadata } from '../../src/services/metadata';
import {
  applyReminder,
  formatReminderTime,
  getNotificationPermission,
  getReminderSettings,
  reminderTimeLabel,
  saveReminderSettings,
  NotificationPermission,
  ReminderResult,
  ReminderSettings,
} from '../../src/services/notifications';
import {
  deriveReminderStatus,
  describeReminderStatus,
  type ConnectionStatus,
} from '../../src/state/reminderStatus';
import { DEFAULT_REMINDER } from '../../src/constants/config';
import { updatePracticeSettings, usePracticeSettings } from '../../src/services/practiceSettings';
import { LEVELS, todaysSession } from '../../../shared/practicePlan';
import { useJournal } from '../../src/hooks/useJournal';

const CONNECTION_COLORS: Record<ConnectionStatus, string> = {
  checking: Colors.textMuted,
  connected: Colors.success,
  unreachable: Colors.error,
};
const CONNECTION_LABELS: Record<ConnectionStatus, string> = {
  checking: 'Checking…',
  connected: 'Connected',
  unreachable: 'Not connected',
};

function explainResult(result: ReminderResult) {
  if (result === 'denied' || result === 'blocked') {
    Alert.alert(
      'Notifications are off',
      'Allow notifications for Riff Journal in Android settings to get your daily reminder.',
      [
        { text: 'Not now', style: 'cancel' },
        { text: 'Open settings', onPress: () => Linking.openSettings() },
      ]
    );
  } else if (result === 'unavailable') {
    Alert.alert('Note', "Notifications require a development build and won't work in Expo Go.");
  }
}

export default function SettingsScreen() {
  const [saved, setSaved] = useState<ReminderSettings>({ enabled: true, ...DEFAULT_REMINDER });
  const [permission, setPermission] = useState<NotificationPermission | null>(null);
  const [showIosPicker, setShowIosPicker] = useState(false);
  const [connection, setConnection] = useState<ConnectionStatus>('checking');

  const refreshPermission = useCallback(async () => {
    setPermission(await getNotificationPermission());
  }, []);

  useEffect(() => {
    getReminderSettings().then(setSaved);
    testConnection();
  }, []);

  // Re-check when returning from Android settings
  useFocusEffect(
    useCallback(() => {
      refreshPermission();
    }, [refreshPermission])
  );

  const changeJournal = () => {
    Alert.alert(
      'Change journal?',
      "You'll need the address and password again. Riffs still waiting to upload stay on this phone and go to the journal you connect next.",
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Change',
          style: 'destructive',
          onPress: async () => {
            await forgetServerMetadata();
            await clearConnection();
          },
        },
      ]
    );
  };

  const testConnection = async () => {
    setConnection('checking');
    setConnection((await checkApiConnection()) ? 'connected' : 'unreachable');
  };

  const update = async (next: ReminderSettings) => {
    setSaved(next);
    await saveReminderSettings(next);
    const result = await applyReminder(next);
    await refreshPermission();
    explainResult(result);
    return result;
  };

  const onTimePicked = async (event: DateTimePickerEvent, date?: Date) => {
    setShowIosPicker(false);
    if (event.type !== 'set' || !date) return;
    // The picker's hour and minute are taken as wall-clock time in the journal's timezone.
    const next = { ...saved, hour: date.getHours(), minute: date.getMinutes() };
    const result = await update(next);
    if (result === 'scheduled') {
      Alert.alert('Saved', `You'll be reminded at ${reminderTimeLabel(next.hour, next.minute)} on days you haven't recorded yet.`);
    }
  };

  const pickerValue = () => {
    const value = new Date();
    value.setHours(saved.hour, saved.minute, 0, 0);
    return value;
  };

  const openTimePicker = () => {
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({ value: pickerValue(), mode: 'time', is24Hour: false, onChange: onTimePicked });
    } else {
      setShowIosPicker(true);
    }
  };

  const toggleReminder = async (enabled: boolean) => {
    await update({ ...saved, enabled });
  };

  const exportData = async () => {
    try {
      const metadata = await fetchMetadata();
      const exportFile = new File(Paths.cache, 'metadata-export.json');
      await exportFile.write(JSON.stringify(metadata, null, 2)); // async from SDK 58
      const path = exportFile.uri;

      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(path, {
          mimeType: 'application/json',
          dialogTitle: 'Export Riff Journal Data',
        });
      } else {
        Alert.alert('Exported', `File saved to ${path}`);
      }
    } catch {
      Alert.alert('Error', 'Could not export data. Check your connection.');
    }
  };

  // The button shows the time only; the line under it names the journal's zone when it differs.
  const timeLabel = reminderTimeLabel(saved.hour, saved.minute);
  const reminder = deriveReminderStatus(saved.enabled, permission, timeLabel);
  const practice = usePracticeSettings();
  const journalView = useJournal();
  // The same level Home shows: one finished today opens the next tomorrow
  const { level } = todaysSession(journalView.status === 'ready' ? journalView.journal.riffs : [], { choice: practice.levelChoice });
  const setLevel = (n: number) =>
    updatePracticeSettings({ levelChoice: { level: Math.min(LEVELS.length, Math.max(1, n)), setAt: new Date().toISOString() } });
  const setGoal = (goal: number) => updatePracticeSettings({ weeklyGoal: Math.min(7, Math.max(1, goal)) });

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>Settings</Text>

        {/* Daily Reminder */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Daily Reminder</Text>
            <Switch
              accessibilityLabel="Daily reminder"
              value={saved.enabled}
              onValueChange={toggleReminder}
              trackColor={{ false: Colors.surfaceLight, true: Colors.accentDim }}
              thumbColor={saved.enabled ? Colors.accent : Colors.textMuted}
            />
          </View>
          <Pressable
            style={styles.timeButton}
            onPress={openTimePicker}
            android_ripple={{ color: Colors.ripple }}
            accessibilityRole="button"
            accessibilityLabel={`Reminder time, ${timeLabel}`}
            accessibilityHint="Opens the time picker"
          >
            <Text style={styles.timeButtonLabel}>Reminder time</Text>
            <Text style={styles.timeButtonValue}>{formatReminderTime(saved.hour, saved.minute)}</Text>
          </Pressable>
          {showIosPicker && (
            <DateTimePicker value={pickerValue()} mode="time" display="spinner" onChange={onTimePicked} />
          )}
          <Text style={styles.reminderSummary}>{describeReminderStatus(reminder)}</Text>
          {reminder.kind === 'blocked' && (
            <Pressable onPress={() => Linking.openSettings()} style={styles.linkButton} accessibilityRole="button" hitSlop={4}>
              <Text style={styles.retryText}>Open Android settings</Text>
            </Pressable>
          )}
        </View>

        {/* Practice */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Practice</Text>
          <View style={styles.settingRow}>
            <View style={styles.settingText}>
              <Text style={styles.settingLabel}>{`Level ${level}, ${LEVELS[level - 1].name}`}</Text>
              <Text style={styles.settingHint}>{LEVELS[level - 1].about}. Moves up by itself when your takes are clean.</Text>
            </View>
            <View style={styles.stepper}>
              <Pressable
                style={styles.stepButton}
                onPress={() => setLevel(level - 1)}
                disabled={level <= 1}
                android_ripple={{ color: Colors.ripple, borderless: true }}
                accessibilityRole="button"
                accessibilityLabel="Level down"
              >
                <Text style={[styles.stepText, level <= 1 && styles.stepTextDisabled]}>−</Text>
              </Pressable>
              <Text style={styles.stepValue}>{level}</Text>
              <Pressable
                style={styles.stepButton}
                onPress={() => setLevel(level + 1)}
                disabled={level >= LEVELS.length}
                android_ripple={{ color: Colors.ripple, borderless: true }}
                accessibilityRole="button"
                accessibilityLabel="Level up"
              >
                <Text style={[styles.stepText, level >= LEVELS.length && styles.stepTextDisabled]}>+</Text>
              </Pressable>
            </View>
          </View>
          <View style={styles.settingRow}>
            <View style={styles.settingText}>
              <Text style={styles.settingLabel}>Weekly goal</Text>
              <Text style={styles.settingHint}>Days a week. Missing a day breaks a streak, not the weekly goal.</Text>
            </View>
            <View style={styles.stepper}>
              <Pressable
                style={styles.stepButton}
                onPress={() => setGoal(practice.weeklyGoal - 1)}
                disabled={practice.weeklyGoal <= 1}
                android_ripple={{ color: Colors.ripple, borderless: true }}
                accessibilityRole="button"
                accessibilityLabel="Fewer days"
              >
                <Text style={[styles.stepText, practice.weeklyGoal <= 1 && styles.stepTextDisabled]}>−</Text>
              </Pressable>
              <Text style={styles.stepValue} accessibilityLabel={`${practice.weeklyGoal} days a week`}>
                {practice.weeklyGoal}
              </Text>
              <Pressable
                style={styles.stepButton}
                onPress={() => setGoal(practice.weeklyGoal + 1)}
                disabled={practice.weeklyGoal >= 7}
                android_ripple={{ color: Colors.ripple, borderless: true }}
                accessibilityRole="button"
                accessibilityLabel="More days"
              >
                <Text style={[styles.stepText, practice.weeklyGoal >= 7 && styles.stepTextDisabled]}>+</Text>
              </Pressable>
            </View>
          </View>
          <View style={[styles.settingRow, styles.settingRowLast]}>
            <View style={styles.settingText}>
              <Text style={styles.settingLabel}>Click while recording</Text>
              <Text style={styles.settingHint}>
                The metronome keeps going after the count-in. It's in the recording, so you can hear your timing.
              </Text>
            </View>
            <Switch
              accessibilityLabel="Click while recording"
              value={practice.clickWhileRecording}
              onValueChange={(v) => updatePracticeSettings({ clickWhileRecording: v })}
              trackColor={{ false: Colors.surfaceLight, true: Colors.accentDim }}
              thumbColor={practice.clickWhileRecording ? Colors.accent : Colors.textMuted}
            />
          </View>
        </View>

        {/* Export */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Export Data</Text>
          <Pressable style={styles.exportBtn} onPress={exportData} android_ripple={{ color: Colors.ripple }} accessibilityRole="button">
            <Text style={styles.exportBtnText}>Export metadata.json</Text>
          </Pressable>
        </View>

        {/* API Status */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Journal</Text>
          <Text style={styles.journalHost} numberOfLines={1} ellipsizeMode="middle">
            {getConnection() ? journalHost(getConnection()!.url) : ' '}
          </Text>
          <View style={styles.statusRow}>
            <View
              style={[
                styles.statusDot,
                { backgroundColor: CONNECTION_COLORS[connection] },
              ]}
            />
            <Text style={styles.statusText}>
              {CONNECTION_LABELS[connection]}
            </Text>
            <Pressable onPress={testConnection} style={styles.linkButton} accessibilityRole="button" accessibilityLabel="Check the API connection again">
              <Text style={styles.retryText}>Retry</Text>
            </Pressable>
          </View>
          <Pressable onPress={changeJournal} style={[styles.linkButton, styles.changeJournal]} accessibilityRole="button">
            <Text style={styles.retryText}>Change journal</Text>
          </Pressable>
        </View>

        {/* About */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>About</Text>
          <Text style={styles.aboutText}>Riff Journal {Constants.expoConfig?.version ?? ''}</Text>
          <Text style={styles.aboutTextSmall}>Built with Claude Code</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  content: {
    padding: Spacing.lg,
    paddingBottom: Spacing.xxl,
  },
  title: {
    fontFamily: Fonts.displayBold,
    fontSize: 36,
    lineHeight: 38,
    color: Colors.text,
    marginBottom: Spacing.lg,
  },
  section: {
    marginBottom: Spacing.xl,
    backgroundColor: Colors.surface,
    borderRadius: 12,
    padding: Spacing.md,
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingVertical: Spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.line,
  },
  settingRowLast: {
    borderBottomWidth: 0,
  },
  settingText: {
    flex: 1,
    gap: 2,
  },
  settingLabel: {
    fontFamily: Fonts.body,
    fontSize: FontSize.md,
    color: Colors.text,
  },
  settingHint: {
    fontFamily: Fonts.body,
    fontSize: FontSize.xs,
    color: Colors.textMuted,
    lineHeight: 16,
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  stepButton: {
    width: 44,
    height: 48,
    justifyContent: 'center',
    alignItems: 'center',
  },
  stepText: {
    fontSize: FontSize.xl,
    color: Colors.accent,
  },
  stepTextDisabled: {
    color: Colors.surfaceLight,
  },
  stepValue: {
    fontFamily: Fonts.bodyBold,
    fontSize: FontSize.lg,
    color: Colors.text,
    minWidth: 24,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.sm,
  },
  sectionTitle: {
    fontFamily: Fonts.displayBold,
    fontSize: 24,
    lineHeight: 28,
    color: Colors.text,
    marginBottom: Spacing.sm,
  },
  linkButton: {
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: Spacing.sm,
  },
  timeButton: {
    overflow: 'hidden',
    minHeight: 56,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: Colors.surfaceLight,
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.md,
    borderRadius: 8,
  },
  timeButtonLabel: {
    fontFamily: Fonts.body,
    fontSize: FontSize.md,
    color: Colors.textSecondary,
  },
  timeButtonValue: {
    fontFamily: Fonts.bodyBold,
    fontSize: FontSize.lg,
    color: Colors.accent,
  },
  reminderSummary: {
    fontFamily: Fonts.body,
    minHeight: 40, // two lines reserved, so the summary changing never moves the sections below
    fontSize: FontSize.sm,
    color: Colors.textSecondary,
    marginTop: Spacing.md,
  },
  exportBtn: {
    overflow: 'hidden',
    minHeight: 48,
    justifyContent: 'center',
    backgroundColor: Colors.surfaceLight,
    paddingVertical: Spacing.md,
    borderRadius: 8,
    alignItems: 'center',
  },
  exportBtnText: {
    fontFamily: Fonts.bodyBold,
    color: Colors.accent,
    fontSize: FontSize.md,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  statusDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
  },
  statusText: {
    fontFamily: Fonts.body,
    fontVariant: ['tabular-nums'],
    fontSize: FontSize.md,
    color: Colors.text,
    flex: 1,
  },
  retryText: {
    fontFamily: Fonts.bodyBold,
    color: Colors.accent,
    fontSize: FontSize.sm,
  },
  changeJournal: {
    alignSelf: 'flex-start',
    marginLeft: -Spacing.sm,
  },
  journalHost: {
    fontFamily: Fonts.body,
    fontSize: FontSize.md,
    color: Colors.textSecondary,
    marginBottom: Spacing.xs,
  },
  aboutText: {
    fontFamily: Fonts.body,
    fontSize: FontSize.md,
    color: Colors.text,
  },
  aboutTextSmall: {
    fontFamily: Fonts.body,
    fontSize: FontSize.sm,
    color: Colors.textMuted,
    marginTop: Spacing.xs,
  },
});
