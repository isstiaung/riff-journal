import { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  Pressable,
  Alert,
  ScrollView,
  Switch,
} from 'react-native';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Colors, FontSize, Spacing } from '../../src/constants/theme';
import { checkApiConnection } from '../../src/services/api';
import { fetchMetadata } from '../../src/services/metadata';
import {
  applyReminder,
  formatReminderTime,
  getReminderSettings,
  saveReminderSettings,
  ReminderResult,
  ReminderSettings,
} from '../../src/services/notifications';
import { DEFAULT_REMINDER } from '../../src/constants/config';

function reminderAlert(result: ReminderResult, settings: ReminderSettings) {
  if (result === 'scheduled') {
    Alert.alert('Saved', `Daily reminder set for ${formatReminderTime(settings.hour, settings.minute)}`);
  } else if (result === 'denied') {
    Alert.alert('Permission needed', 'Allow notifications for Riff Journal in Android settings to get reminders.');
  } else if (result === 'unavailable') {
    Alert.alert('Note', "Notifications require a development build and won't work in Expo Go.");
  }
}

export default function SettingsScreen() {
  // Saved settings, and the text currently in the time fields (validated on Save).
  const [saved, setSaved] = useState<ReminderSettings>({ enabled: true, ...DEFAULT_REMINDER });
  const [hourText, setHourText] = useState(String(DEFAULT_REMINDER.hour));
  const [minuteText, setMinuteText] = useState(String(DEFAULT_REMINDER.minute).padStart(2, '0'));
  const [apiConnected, setApiConnected] = useState<boolean | null>(null);

  useEffect(() => {
    loadSettings();
    testConnection();
  }, []);

  const loadSettings = async () => {
    const settings = await getReminderSettings();
    setSaved(settings);
    setHourText(String(settings.hour));
    setMinuteText(String(settings.minute).padStart(2, '0'));
  };

  const testConnection = async () => {
    setApiConnected(null);
    setApiConnected(await checkApiConnection());
  };

  const saveReminderTime = async () => {
    const hour = Number(hourText);
    const minute = Number(minuteText);
    if (!/^\d{1,2}$/.test(hourText) || hour > 23 || !/^\d{1,2}$/.test(minuteText) || minute > 59) {
      Alert.alert('Invalid time', 'Enter an hour from 0 to 23 and minutes from 0 to 59.');
      return;
    }
    const next = { ...saved, hour, minute };
    await saveReminderSettings(next);
    setSaved(next);
    setHourText(String(hour));
    setMinuteText(String(minute).padStart(2, '0'));

    if (!next.enabled) {
      Alert.alert('Saved', 'Reminder time saved. Turn the reminder on to get notified.');
      return;
    }
    reminderAlert(await applyReminder(next), next);
  };

  const toggleReminder = async (enabled: boolean) => {
    const next = { ...saved, enabled };
    setSaved(next);
    await saveReminderSettings(next);
    const result = await applyReminder(next);
    if (result !== 'scheduled' && result !== 'cancelled') reminderAlert(result, next);
  };

  const exportData = async () => {
    try {
      const metadata = await fetchMetadata();
      const exportFile = new File(Paths.cache, 'metadata-export.json');
      exportFile.write(JSON.stringify(metadata, null, 2));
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

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.title}>Settings</Text>

        {/* Daily Reminder */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Daily Reminder</Text>
            <Switch
              value={saved.enabled}
              onValueChange={toggleReminder}
              trackColor={{ false: Colors.surfaceLight, true: Colors.accentDim }}
              thumbColor={saved.enabled ? Colors.accent : Colors.textMuted}
            />
          </View>
          <View style={styles.timeRow}>
            <View style={styles.timeInput}>
              <Text style={styles.timeLabel}>Hour (0-23)</Text>
              <TextInput
                style={styles.input}
                keyboardType="number-pad"
                value={hourText}
                onChangeText={(t) => setHourText(t.replace(/\D/g, ''))}
                selectTextOnFocus
                maxLength={2}
              />
            </View>
            <Text style={styles.timeSeparator}>:</Text>
            <View style={styles.timeInput}>
              <Text style={styles.timeLabel}>Min</Text>
              <TextInput
                style={styles.input}
                keyboardType="number-pad"
                value={minuteText}
                onChangeText={(t) => setMinuteText(t.replace(/\D/g, ''))}
                selectTextOnFocus
                maxLength={2}
              />
            </View>
            <Pressable style={styles.saveTimeBtn} onPress={saveReminderTime}>
              <Text style={styles.saveTimeBtnText}>Save</Text>
            </Pressable>
          </View>
          <Text style={styles.reminderSummary}>
            {saved.enabled
              ? `Reminds you every day at ${formatReminderTime(saved.hour, saved.minute)}`
              : 'Reminder is off'}
          </Text>
        </View>

        {/* Export */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Export Data</Text>
          <Pressable style={styles.exportBtn} onPress={exportData}>
            <Text style={styles.exportBtnText}>Export metadata.json</Text>
          </Pressable>
        </View>

        {/* API Status */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>API Connection</Text>
          <View style={styles.statusRow}>
            <View
              style={[
                styles.statusDot,
                {
                  backgroundColor:
                    apiConnected === null
                      ? Colors.textMuted
                      : apiConnected
                        ? Colors.success
                        : Colors.error,
                },
              ]}
            />
            <Text style={styles.statusText}>
              {apiConnected === null
                ? 'Checking...'
                : apiConnected
                  ? 'Connected'
                  : 'Not connected'}
            </Text>
            <Pressable onPress={testConnection}>
              <Text style={styles.retryText}>Retry</Text>
            </Pressable>
          </View>
        </View>

        {/* About */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>About</Text>
          <Text style={styles.aboutText}>Riff Journal v1.0.0</Text>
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
    fontSize: FontSize.xl,
    fontWeight: '700',
    color: Colors.text,
    marginBottom: Spacing.lg,
  },
  section: {
    marginBottom: Spacing.xl,
    backgroundColor: Colors.surface,
    borderRadius: 12,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.sm,
  },
  sectionTitle: {
    fontSize: FontSize.md,
    fontWeight: '700',
    color: Colors.text,
    marginBottom: Spacing.sm,
  },
  timeRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: Spacing.sm,
  },
  timeInput: {
    alignItems: 'center',
  },
  timeLabel: {
    fontSize: FontSize.xs,
    color: Colors.textMuted,
    marginBottom: Spacing.xs,
  },
  timeSeparator: {
    fontSize: FontSize.xl,
    color: Colors.text,
    fontWeight: '700',
    marginBottom: Spacing.sm,
  },
  input: {
    backgroundColor: Colors.surfaceLight,
    color: Colors.text,
    fontSize: FontSize.lg,
    padding: Spacing.sm,
    borderRadius: 8,
    textAlign: 'center',
    minWidth: 60,
  },
  saveTimeBtn: {
    backgroundColor: Colors.accent,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: 8,
    marginLeft: Spacing.sm,
  },
  saveTimeBtnText: {
    color: Colors.white,
    fontWeight: '700',
    fontSize: FontSize.sm,
  },
  reminderSummary: {
    fontSize: FontSize.sm,
    color: Colors.textSecondary,
    marginTop: Spacing.md,
  },
  exportBtn: {
    backgroundColor: Colors.surfaceLight,
    paddingVertical: Spacing.md,
    borderRadius: 8,
    alignItems: 'center',
  },
  exportBtnText: {
    color: Colors.accent,
    fontWeight: '600',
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
    fontSize: FontSize.md,
    color: Colors.text,
    flex: 1,
  },
  retryText: {
    color: Colors.accent,
    fontWeight: '600',
    fontSize: FontSize.sm,
  },
  aboutText: {
    fontSize: FontSize.md,
    color: Colors.text,
  },
  aboutTextSmall: {
    fontSize: FontSize.sm,
    color: Colors.textMuted,
    marginTop: Spacing.xs,
  },
});
