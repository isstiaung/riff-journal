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
import { Colors, FontSize, Spacing } from '../../src/constants/theme';
import { checkApiConnection } from '../../src/services/api';
import { fetchMetadata } from '../../src/services/metadata';
import {
  applyReminder,
  formatReminderTime,
  getNotificationPermission,
  getReminderSettings,
  saveReminderSettings,
  NotificationPermission,
  ReminderResult,
  ReminderSettings,
} from '../../src/services/notifications';
import { DEFAULT_REMINDER } from '../../src/constants/config';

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
  const [apiConnected, setApiConnected] = useState<boolean | null>(null);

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

  const testConnection = async () => {
    setApiConnected(null);
    setApiConnected(await checkApiConnection());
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
    // The picker's hour and minute are taken as IST wall-clock time.
    const next = { ...saved, hour: date.getHours(), minute: date.getMinutes() };
    const result = await update(next);
    if (result === 'scheduled') {
      Alert.alert('Saved', `Daily reminder set for ${formatReminderTime(next.hour, next.minute)} IST`);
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

  const timeLabel = `${formatReminderTime(saved.hour, saved.minute)} IST`;
  let summary = `Reminds you every day at ${timeLabel}`;
  if (!saved.enabled) summary = 'Reminder is off';
  else if (permission === 'denied' || permission === 'blocked') summary = 'Notifications are blocked for Riff Journal, so no reminder will show.';
  else if (permission === 'unavailable') summary = 'Reminders need a development build.';

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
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
          <Pressable style={styles.timeButton} onPress={openTimePicker}>
            <Text style={styles.timeButtonLabel}>Reminder time</Text>
            <Text style={styles.timeButtonValue}>{timeLabel}</Text>
          </Pressable>
          {showIosPicker && (
            <DateTimePicker value={pickerValue()} mode="time" display="spinner" onChange={onTimePicked} />
          )}
          <Text style={styles.reminderSummary}>{summary}</Text>
          {saved.enabled && (permission === 'denied' || permission === 'blocked') && (
            <Pressable onPress={() => Linking.openSettings()}>
              <Text style={styles.retryText}>Open Android settings</Text>
            </Pressable>
          )}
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
  timeButton: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: Colors.surfaceLight,
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.md,
    borderRadius: 8,
  },
  timeButtonLabel: {
    fontSize: FontSize.md,
    color: Colors.textSecondary,
  },
  timeButtonValue: {
    fontSize: FontSize.lg,
    fontWeight: '700',
    color: Colors.accent,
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
