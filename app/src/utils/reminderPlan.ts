// Smart reminder planning. Pure: given the reminder time (journal timezone), today's streak and "now", it
// returns the notifications to schedule. notifications.ts cancels and re-schedules this plan on
// launch, on return to the foreground, after every save and when the setting changes.
//
// - Nothing is scheduled for today once you've recorded today.
// - The next reminder says exactly what's at stake ("Your 6-day streak ends at midnight").
// - The next reminder also names the practice-plan exercise waiting for you, so the question
//   "what do I play?" is answered before you pick up the guitar.
// - Reminders further out are generic, because the plan is rebuilt before they matter.
// - The plan covers REMINDER_DAYS days (two months), so reminders keep coming for a long while even
//   if you stop opening the app, which is exactly when they matter. The last one says they pause.
//   (A repeating daily alarm can't skip recorded days, and one starting later can't be scheduled.)

import { addDays, journalDateTime, toJournalDay } from '../../../shared/streaks';

export const REMINDER_DAYS = 60;

export interface PlannedReminder {
  at: Date;
  title: string;
  body: string;
}

export interface ReminderPlanInput {
  /** Wall-clock time in the journal's timezone */
  hour: number;
  minute: number;
  currentStreak: number;
  longestStreak: number;
  /** Journal day of the latest riff, '' if none */
  lastRecordedDate: string;
  /** Title of the next practice-plan exercise, named in the next reminder */
  exercise?: string;
  now?: Date;
  days?: number;
}

const GENERIC_BODIES = [
  'Thirty seconds is enough. Pick up the guitar.',
  'Play something you couldn’t play last month.',
  'Noodle, strum, anything. Just hit record.',
  'Future you wants to hear today’s playing.',
];

function atRisk(streak: number): Pick<PlannedReminder, 'title' | 'body'> {
  return {
    title: `🔥 Your ${streak}-day streak ends at midnight`,
    body: 'Record a 30-second riff to keep it going.',
  };
}

function fresh(longest: number): Pick<PlannedReminder, 'title' | 'body'> {
  return {
    title: '🎸 Time to riff',
    body: longest > 1 ? `Start a new streak today. Your best is ${longest} days.` : 'Record a 30-second riff today.',
  };
}

export function planReminders(input: ReminderPlanInput): PlannedReminder[] {
  const now = input.now ?? new Date();
  const days = input.days ?? REMINDER_DAYS;
  const today = toJournalDay(now);
  const yesterday = addDays(today, -1);
  const recordedToday = input.lastRecordedDate === today;
  const streakAlive = recordedToday || input.lastRecordedDate === yesterday;

  const plan: PlannedReminder[] = [];
  for (let k = 0; k < days; k++) {
    if (k === 0 && recordedToday) continue;
    const at = journalDateTime(addDays(today, k), input.hour, input.minute);
    if (at.getTime() <= now.getTime()) continue;

    let text: Pick<PlannedReminder, 'title' | 'body'>;
    if (k === 0) {
      text = streakAlive && input.currentStreak > 0 ? atRisk(input.currentStreak) : fresh(input.longestStreak);
    } else if (k === 1 && recordedToday) {
      // You recorded today, so tomorrow the streak (which includes today) is on the line.
      text = atRisk(input.currentStreak);
    } else if (k === 1 || plan.length === 0) {
      text = fresh(input.longestStreak);
    } else {
      text = { title: '🎸 Time to riff', body: GENERIC_BODIES[k % GENERIC_BODIES.length] };
    }
    if (plan.length === 0 && input.exercise) text = { ...text, body: `Today: ${input.exercise}. ${text.body}` };
    plan.push({ at, ...text });
  }

  const last = plan[plan.length - 1];
  if (last && plan.length > 1) {
    last.body = 'Open Riff Journal to keep these reminders coming.';
  }
  return plan;
}
