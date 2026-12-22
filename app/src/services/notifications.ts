import AsyncStorage from '@react-native-async-storage/async-storage';
import { DEFAULT_REMINDER } from '../constants/config';

import { loadJournal } from './journal';
import { planReminders } from '../utils/reminderPlan';
import { todaysSession } from '../../../shared/practicePlan';
import { getPracticeLog } from './practiceLog';
import { getPracticeSettings } from './practiceSettings';
import { getJournalToday } from '../utils/streaks';
import { getTimeZone, isValidTimeZone, timeZoneCity, zoneOffsetMs } from '../../../shared/timezone';
import type { NotificationPermission } from '../state/reminderStatus';

export type { NotificationPermission };

// Smart reminder: the reminder time is chosen and stored as wall-clock time in the journal's timezone
// (shared/timezone.ts), not the phone's.
// Instead of one repeating daily alarm, the next two months of reminders are scheduled as
// one-off notifications from utils/reminderPlan.ts, which skips today once you've recorded and
// names the streak at stake. The plan is rebuilt on launch, on return to the foreground, after
// every save and whenever the setting changes (refreshReminders).

const REMINDER_TIME_KEY = 'reminderTime'; // "H:MM" in the journal's timezone
const REMINDER_ENABLED_KEY = 'reminderEnabled'; // "true" | "false"
const LEGACY_SCHEDULED_LOCAL_KEY = 'reminderScheduledLocal'; // written by the daily-alarm version
const PERMISSION_ASKED_KEY = 'notificationPermissionAsked'; // "true" once we have prompted
const PLAN_SIGNATURE_KEY = 'reminderPlanSignature'; // the plan last scheduled, to skip identical re-plans
const CHANNEL_ID = 'daily-reminder';

export interface ReminderSettings {
  enabled: boolean;
  /** Hour and minute in the journal's timezone */
  hour: number;
  minute: number;
}

export type ReminderResult = 'scheduled' | 'cancelled' | 'unavailable' | 'denied' | 'blocked';

export function formatReminderTime(hour: number, minute: number): string {
  const suffix = hour >= 12 ? 'PM' : 'AM';
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${h12}:${String(minute).padStart(2, '0')} ${suffix}`;
}

/**
 * The reminder time as shown in Settings: "9:00 PM" while the phone's clock agrees with the
 * journal's, "9:00 PM Kolkata time" while it doesn't (travelling, or a journal set up elsewhere).
 */
export function reminderTimeLabel(hour: number, minute: number, now = new Date()): string {
  const time = formatReminderTime(hour, minute);
  const journal = getTimeZone();
  let phone: string | undefined;
  try {
    phone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    phone = undefined;
  }
  // Compared by offset, not name: Asia/Calcutta and Asia/Kolkata are the same clock.
  const sameClock = isValidTimeZone(phone) && zoneOffsetMs(now.getTime(), phone) === zoneOffsetMs(now.getTime(), journal);
  return sameClock ? time : `${time} ${timeZoneCity(journal)} time`;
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

// Planning cancels and re-schedules everything, so two overlapping runs would double up.
let queue: Promise<unknown> = Promise.resolve();
function serial<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn, fn);
  queue = run.catch(() => undefined);
  return run;
}

/**
 * Replaces the scheduled reminders with a fresh plan for these settings.
 * Asks for notification permission only when askPermission is true.
 */
export function applyReminder(
  settings: ReminderSettings,
  { askPermission = true }: { askPermission?: boolean } = {}
): Promise<ReminderResult> {
  return serial(async () => {
    const Notifications = await loadNotifications();
    if (!Notifications) return 'unavailable';

    await AsyncStorage.removeItem(LEGACY_SCHEDULED_LOCAL_KEY);
    if (!settings.enabled) {
      await Notifications.cancelAllScheduledNotificationsAsync();
      await AsyncStorage.removeItem(PLAN_SIGNATURE_KEY);
      return 'cancelled';
    }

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

    // Uses the cached journal (server copy + riffs waiting to upload): no network needed.
    const journal = await loadJournal({ network: false });
    // The main exercise of the day the next reminder is for: today, or tomorrow once today is recorded
    const [log, { levelChoice }] = await Promise.all([getPracticeLog(), getPracticeSettings()]);
    const recordedToday = journal.streaks.lastRecordedDate === getJournalToday();
    const day = new Date(Date.now() + (recordedToday ? 24 * 60 * 60 * 1000 : 0));
    const session = todaysSession(journal.riffs, { now: day, log, choice: levelChoice });
    const plan = planReminders({
      exercise: session.steps.find((s) => s.slot === 'main')?.prompt.title,
      hour: settings.hour,
      minute: settings.minute,
      currentStreak: journal.streaks.currentStreak,
      longestStreak: journal.streaks.longestStreak,
      lastRecordedDate: journal.streaks.lastRecordedDate,
    });

    // Re-planning happens on every foreground; skip it when nothing changed and all are still scheduled.
    const signature = plan.map((r) => `${r.at.getTime()}|${r.title}|${r.body}`).join('\n');
    const [previous, scheduled] = await Promise.all([
      AsyncStorage.getItem(PLAN_SIGNATURE_KEY),
      Notifications.getAllScheduledNotificationsAsync(),
    ]);
    if (previous === signature && scheduled.length === plan.length) return 'scheduled';

    await Notifications.cancelAllScheduledNotificationsAsync();
    for (const reminder of plan) {
      await Notifications.scheduleNotificationAsync({
        content: { title: reminder.title, body: reminder.body, sound: true },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: reminder.at,
          channelId: CHANNEL_ID,
        },
      });
    }
    await AsyncStorage.setItem(PLAN_SIGNATURE_KEY, signature);
    return 'scheduled';
  });
}

/**
 * Rebuilds the reminder plan from the saved settings. Safe to call often: on launch, on return
 * to the foreground, and after every save. Asks for permission only on the very first launch;
 * after that the user turns it on from Settings.
 */
export async function refreshReminders(): Promise<void> {
  try {
    const settings = await getReminderSettings();
    const Notifications = await loadNotifications();
    if (!Notifications) return;
    if (!settings.enabled) {
      await applyReminder(settings, { askPermission: false });
      return;
    }
    const permission = await Notifications.getPermissionsAsync();
    if (permission.status !== 'granted') {
      const alreadyAsked = (await AsyncStorage.getItem(PERMISSION_ASKED_KEY)) === 'true';
      if (!alreadyAsked && permission.canAskAgain) await applyReminder(settings, { askPermission: true });
      return;
    }
    await applyReminder(settings, { askPermission: false });
  } catch (err) {
    console.warn('[reminder] could not schedule:', err);
  }
}
