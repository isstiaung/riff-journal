// What Settings says about the daily reminder. A pure function of the saved choice and the
// Android notification permission, so the screen has one switch instead of an if-chain.

export type NotificationPermission = 'granted' | 'denied' | 'blocked' | 'unavailable';

export type ReminderStatus =
  | { kind: 'off' }
  | { kind: 'checking' }
  | { kind: 'on'; time: string }
  | { kind: 'blocked' }
  | { kind: 'unavailable' };

export function deriveReminderStatus(enabled: boolean, permission: NotificationPermission | null, time: string): ReminderStatus {
  if (!enabled) return { kind: 'off' };
  if (permission === null) return { kind: 'checking' };
  if (permission === 'denied' || permission === 'blocked') return { kind: 'blocked' };
  if (permission === 'unavailable') return { kind: 'unavailable' };
  return { kind: 'on', time };
}

export function describeReminderStatus(status: ReminderStatus): string {
  switch (status.kind) {
    case 'off':
      return 'Reminder is off';
    case 'checking':
      return ' ';
    case 'on':
      return `Reminds you at ${status.time} on days you haven't recorded yet`;
    case 'blocked':
      return 'Notifications are blocked for Riff Journal, so no reminder will show.';
    case 'unavailable':
      return 'Reminders need a development build.';
  }
}

/** API reachability, as the Settings screen shows it. */
export type ConnectionStatus = 'checking' | 'connected' | 'unreachable';
