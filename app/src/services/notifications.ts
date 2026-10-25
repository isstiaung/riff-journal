import AsyncStorage from '@react-native-async-storage/async-storage';
import { DEFAULT_REMINDER } from '../constants/config';

// The reminder time is chosen and stored in IST (the journal's timezone). It is converted
// to the phone's local time when scheduled, and re-checked on every launch in case the
// phone's timezone changed.

const REMINDER_TIME_KEY = 'reminderTime'; // "H:MM" in IST
const REMINDER_ENABLED_KEY = 'reminderEnabled'; // "true" | "false"
const SCHEDULED_LOCAL_KEY = 'reminderScheduledLocal'; // "H:MM" local time last scheduled
const PERMISSION_ASKED_KEY = 'notificationPermissionAsked'; // "true" once we have prompted
const CHANNEL_ID = 'daily-reminder';
const IST_OFFSET_MINUTES = 330;

export interface ReminderSettings {
  enabled: boolean;
  /** Hour and minute in IST */
  hour: number;
  minute: number;
}

export type ReminderResult = 'scheduled' | 'cancelled' | 'unavailable' | 'denied' | 'blocked';
export type NotificationPermission = 'granted' | 'denied' | 'blocked' | 'unavailable';

export function formatReminderTime(hour: number, minute: number): string {
  const suffix = hour >= 12 ? 'PM' : 'AM';
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${h12}:${String(minute).padStart(2, '0')} ${suffix}`;
}

/** Converts an IST wall-clock time to the phone's local wall-clock time today. */
export function istToLocal(hour: number, minute: number, now: Date = new Date()): { hour: number; minute: number } {
  const deviceOffsetMinutes = -now.getTimezoneOffset();
  const total = (((hour * 60 + minute + deviceOffsetMinutes - IST_OFFSET_MINUTES) % 1440) + 1440) % 1440;
  return { hour: Math.floor(total / 60), minute: total % 60 };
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

export async function getNotificationPermission(): Promise<NotificationPermission> {
  const Notifications = await loadNotifications();
  if (!Notifications) return 'unavailable';
  const permission = await Notifications.getPermissionsAsync();
  if (permission.status === 'granted') return 'granted';
  return permission.canAskAgain ? 'denied' : 'blocked';
}

/**
 * Replaces any scheduled reminder with one matching the settings.
 * Asks for notification permission only when askPermission is true.
 */
export async function applyReminder(
  settings: ReminderSettings,
  { askPermission = true }: { askPermission?: boolean } = {}
): Promise<ReminderResult> {
  const Notifications = await loadNotifications();
  if (!Notifications) return 'unavailable';

  await Notifications.cancelAllScheduledNotificationsAsync();
  await AsyncStorage.removeItem(SCHEDULED_LOCAL_KEY);
  if (!settings.enabled) return 'cancelled';

  // Android 13+ only shows the permission prompt once a notification channel exists.
  await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
    name: 'Daily practice reminder',
    importance: Notifications.AndroidImportance.DEFAULT,
  });

  let permission = await Notifications.getPermissionsAsync();
  if (permission.status !== 'granted') {
    if (!askPermission || !permission.canAskAgain) {
      return permission.canAskAgain ? 'denied' : 'blocked';
    }
    await AsyncStorage.setItem(PERMISSION_ASKED_KEY, 'true');
    permission = await Notifications.requestPermissionsAsync();
    if (permission.status !== 'granted') return permission.canAskAgain ? 'denied' : 'blocked';
  }

  const local = istToLocal(settings.hour, settings.minute);
  await Notifications.scheduleNotificationAsync({
    content: {
      title: '🎸 Time to riff!',
      body: "Record today's riff to keep your streak going.",
      sound: true,
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DAILY,
      hour: local.hour,
      minute: local.minute,
      channelId: CHANNEL_ID,
    },
  });
  await AsyncStorage.setItem(SCHEDULED_LOCAL_KEY, `${local.hour}:${local.minute}`);
  return 'scheduled';
}

/**
 * Called on app start. Makes sure the saved reminder (9 PM IST by default) is scheduled at
 * the right local time. Asks for permission only on the very first launch; after that the
 * user turns it on from Settings.
 */
export async function ensureReminderScheduled(): Promise<void> {
  try {
    const settings = await getReminderSettings();
    if (!settings.enabled) return;

    const Notifications = await loadNotifications();
    if (!Notifications) return;

    const alreadyAsked = (await AsyncStorage.getItem(PERMISSION_ASKED_KEY)) === 'true';
    const permission = await Notifications.getPermissionsAsync();
    if (permission.status !== 'granted') {
      if (!alreadyAsked && permission.canAskAgain) await applyReminder(settings, { askPermission: true });
      return;
    }

    const local = istToLocal(settings.hour, settings.minute);
    const [scheduled, scheduledLocal] = await Promise.all([
      Notifications.getAllScheduledNotificationsAsync(),
      AsyncStorage.getItem(SCHEDULED_LOCAL_KEY),
    ]);
    if (scheduled.length > 0 && scheduledLocal === `${local.hour}:${local.minute}`) return;

    await applyReminder(settings, { askPermission: false });
  } catch (err) {
    console.warn('[reminder] could not schedule:', err);
  }
}
