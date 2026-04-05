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
import AsyncStorage from '@react-native-async-storage/async-storage';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Colors, FontSize, Spacing } from '../../src/constants/theme';
import { checkApiConnection } from '../../src/services/api';
import { fetchMetadata } from '../../src/services/metadata';

const REMINDER_TIME_KEY = 'reminderTime';
const DIGEST_EMAIL_KEY = 'digestEmail';

export default function SettingsScreen() {
  const [reminderHour, setReminderHour] = useState(21);
  const [reminderMinute, setReminderMinute] = useState(0);
  const [email, setEmail] = useState('');
  const [s3Connected, setS3Connected] = useState<boolean | null>(null);
  const [reminderEnabled, setReminderEnabled] = useState(true);

  useEffect(() => {
    loadSettings();
    testConnection();
  }, []);

  const loadSettings = async () => {
    const savedTime = await AsyncStorage.getItem(REMINDER_TIME_KEY);
    if (savedTime) {
      const [h, m] = savedTime.split(':').map(Number);
      setReminderHour(h);
      setReminderMinute(m);
    }
    const savedEmail = await AsyncStorage.getItem(DIGEST_EMAIL_KEY);
    if (savedEmail) setEmail(savedEmail);
  };

  const testConnection = async () => {
    try {
      const connected = await checkApiConnection();
      setS3Connected(connected);
    } catch {
      setS3Connected(false);
    }
  };

  const saveReminderTime = async () => {
    const timeStr = `${reminderHour}:${String(reminderMinute).padStart(2, '0')}`;
    await AsyncStorage.setItem(REMINDER_TIME_KEY, timeStr);

    if (reminderEnabled) {
      await scheduleReminder(reminderHour, reminderMinute);
    }
    Alert.alert('Saved', `Daily reminder set for ${timeStr}`);
  };

  const getNotifications = async () => {
    try {
      return await import('expo-notifications');
    } catch {
      return null;
    }
  };

  const scheduleReminder = async (hour: number, minute: number) => {
    const Notifications = await getNotifications();
    if (!Notifications) {
      Alert.alert('Note', 'Notifications require a development build and won\'t work in Expo Go.');
      return;
    }

    const { status } = await Notifications.requestPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permission needed', 'Notification permission is required for reminders.');
      return;
    }

    await Notifications.cancelAllScheduledNotificationsAsync();

    await Notifications.scheduleNotificationAsync({
      content: {
        title: '🎸 Time to riff!',
        body: "Record today's riff to keep your streak going.",
        sound: true,
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DAILY,
        hour,
        minute,
      },
    });
  };

  const toggleReminder = async (enabled: boolean) => {
    setReminderEnabled(enabled);
    const Notifications = await getNotifications();
    if (!Notifications) return;

    if (!enabled) {
      await Notifications.cancelAllScheduledNotificationsAsync();
    } else {
      await scheduleReminder(reminderHour, reminderMinute);
    }
  };

  const saveEmail = async () => {
    await AsyncStorage.setItem(DIGEST_EMAIL_KEY, email.trim());
    Alert.alert('Saved', 'Digest email updated.');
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
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>Settings</Text>

        {/* Daily Reminder */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Daily Reminder</Text>
            <Switch
              value={reminderEnabled}
              onValueChange={toggleReminder}
              trackColor={{ false: Colors.surfaceLight, true: Colors.accentDim }}
              thumbColor={reminderEnabled ? Colors.accent : Colors.textMuted}
            />
          </View>
          <View style={styles.timeRow}>
            <View style={styles.timeInput}>
              <Text style={styles.timeLabel}>Hour</Text>
              <TextInput
                style={styles.input}
                keyboardType="number-pad"
                value={String(reminderHour)}
                onChangeText={(t) => {
                  const n = parseInt(t) || 0;
                  setReminderHour(Math.min(23, Math.max(0, n)));
                }}
                maxLength={2}
              />
            </View>
            <Text style={styles.timeSeparator}>:</Text>
            <View style={styles.timeInput}>
              <Text style={styles.timeLabel}>Min</Text>
              <TextInput
                style={styles.input}
                keyboardType="number-pad"
                value={String(reminderMinute).padStart(2, '0')}
                onChangeText={(t) => {
                  const n = parseInt(t) || 0;
                  setReminderMinute(Math.min(59, Math.max(0, n)));
                }}
                maxLength={2}
              />
            </View>
            <Pressable style={styles.saveTimeBtn} onPress={saveReminderTime}>
              <Text style={styles.saveTimeBtnText}>Save</Text>
            </Pressable>
          </View>
        </View>

        {/* Digest Email */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Weekly Digest Email</Text>
          <View style={styles.emailRow}>
            <TextInput
              style={[styles.input, { flex: 1 }]}
              placeholder="your@email.com"
              placeholderTextColor={Colors.textMuted}
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
            />
            <Pressable style={styles.saveTimeBtn} onPress={saveEmail}>
              <Text style={styles.saveTimeBtnText}>Save</Text>
            </Pressable>
          </View>
        </View>

        {/* Export */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Export Data</Text>
          <Pressable style={styles.exportBtn} onPress={exportData}>
            <Text style={styles.exportBtnText}>Export metadata.json</Text>
          </Pressable>
        </View>

        {/* S3 Status */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>API Connection</Text>
          <View style={styles.statusRow}>
            <View
              style={[
                styles.statusDot,
                {
                  backgroundColor:
                    s3Connected === null
                      ? Colors.textMuted
                      : s3Connected
                        ? Colors.success
                        : Colors.error,
                },
              ]}
            />
            <Text style={styles.statusText}>
              {s3Connected === null
                ? 'Checking...'
                : s3Connected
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
  emailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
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
