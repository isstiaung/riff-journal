import AsyncStorage from '@react-native-async-storage/async-storage';
import { DEFAULT_REMINDER } from '../constants/config';

const REMINDER_TIME_KEY = 'reminderTime'; // "H:MM"
const REMINDER_ENABLED_KEY = 'reminderEnabled'; // "true" | "false"
const CHANNEL_ID = 'daily-reminder';

export interface ReminderSettings {
  enabled: boolean;
  hour: number;
  minute: number;
}

export type ReminderResult = 'scheduled' | 'cancelled' | 'unavailable' | 'denied';

export function formatReminderTime(hour: number, minute: number): string {
  const suffix = hour >= 12 ? 'PM' : 'AM';
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${h12}:${String(minute).padStart(2, '0')} ${suffix}`;
}

export async function getReminderSettings(): Promise<ReminderSettings> {
  const [time, enabled] = await Promise.all([
    AsyncStorage.getItem(REMINDER_TIME_KEY),
    AsyncStorage.getItem(REMINDER_ENABLED_KEY),
  ]);
  let { hour, minute } = DEFAULT_REMINDER;
  if (time) {
    const [h, m] = time.split(':').map(Number);
    if (Number.isInteger(h) && h >= 0 && h <= 23 && Number.isInteger(m) && m >= 0 && m <= 59) {
      hour = h;
      minute = m;
    }
  }
  return { enabled: enabled !== 'false', hour, minute };
}

export async function saveReminderSettings(settings: ReminderSettings): Promise<void> {
  await AsyncStorage.multiSet([
    [REMINDER_TIME_KEY, `${settings.hour}:${String(settings.minute).padStart(2, '0')}`],
    [REMINDER_ENABLED_KEY, String(settings.enabled)],
  ]);
}

// Lazy-loaded so Expo Go (which lacks parts of the native module) doesn't crash on import.
async function loadNotifications() {
  try {
    return await import('expo-notifications');
  } catch {
    return null;
  }
}

/** Replaces any scheduled reminder with one matching the settings. */
export async function applyReminder(settings: ReminderSettings): Promise<ReminderResult> {
  const Notifications = await loadNotifications();
  if (!Notifications) return 'unavailable';

  await Notifications.cancelAllScheduledNotificationsAsync();
  if (!settings.enabled) return 'cancelled';

  // Android 13+ only shows the permission prompt once a notification channel exists.
  await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
    name: 'Daily practice reminder',
    importance: Notifications.AndroidImportance.DEFAULT,
  });

  const { status } = await Notifications.requestPermissionsAsync();
  if (status !== 'granted') return 'denied';

  await Notifications.scheduleNotificationAsync({
    content: {
      title: '🎸 Time to riff!',
      body: "Record today's riff to keep your streak going.",
      sound: true,
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DAILY,
      hour: settings.hour,
      minute: settings.minute,
      channelId: CHANNEL_ID,
    },
  });
  return 'scheduled';
}

/**
 * Called on app start: makes sure the saved reminder (9 PM by default) is actually scheduled,
 * without requiring a visit to Settings first.
 */
export async function ensureReminderScheduled(): Promise<void> {
  try {
    const settings = await getReminderSettings();
    if (!settings.enabled) return;

    const Notifications = await loadNotifications();
    if (!Notifications) return;

    const permission = await Notifications.getPermissionsAsync();
    if (permission.status !== 'granted' && !permission.canAskAgain) return;

    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    if (scheduled.length > 0) return;

    await applyReminder(settings);
  } catch (err) {
    console.warn('[reminder] could not schedule:', err);
  }
}
