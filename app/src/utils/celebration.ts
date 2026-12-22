// The moment after a save. Pure: given the journal just before the new riff and the riff itself,
// it picks the one thing worth saying (a first riff, a milestone, a personal best, the weekly goal,
// a comeback) and, for practice-plan riffs, how the tempo compares with last time.

import { computeStreaks, toJournalDay } from '../../../shared/streaks';
import { weekProgress } from '../../../shared/calendar';
import { plural } from './format';
import { LEVELS, currentLevel, findPrompt, levelProgress, nextTempo, type LevelChoice } from '../../../shared/practicePlan';

export interface Celebration {
  title: string;
  detail: string;
}

interface CelebrateRiff {
  recordedAt: string;
  bpm?: number;
  promptId?: string;
  clean?: boolean;
}

const MILESTONES: Record<number, string> = {
  3: 'Three days running. The habit is forming.',
  7: 'A full week. That is how it sticks.',
  14: 'Two weeks straight.',
  21: 'Three weeks. This is a habit now.',
  30: 'A whole month of guitar.',
  50: 'Fifty days.',
  75: 'Seventy-five days.',
  100: 'One hundred days. Legendary.',
  150: '150 days.',
  200: '200 days.',
  365: 'A full year of playing.',
};

function milestone(streak: number): string | null {
  if (MILESTONES[streak]) return MILESTONES[streak];
  if (streak > 365 && streak % 100 === 0) return `${streak} days.`;
  return null;
}

function tempoLine(riff: CelebrateRiff, before: CelebrateRiff[]): string | null {
  if (typeof riff.bpm !== 'number') return null;
  if (!riff.promptId) return `${riff.bpm} bpm.`;
  const previous = before
    .filter((r) => r.promptId === riff.promptId && typeof r.bpm === 'number')
    .sort((a, b) => b.recordedAt.localeCompare(a.recordedAt))[0];
  const prompt = findPrompt(riff.promptId);
  if (prompt?.target && riff.clean && riff.bpm >= prompt.target) return `Clean at ${riff.bpm} bpm. That one's done.`;
  const next = riff.clean && prompt ? nextTempo(prompt, riff.bpm) : riff.bpm;
  const nextText = next > riff.bpm ? ` Next time: ${next}.` : '';
  if (!previous || typeof previous.bpm !== 'number') return `${riff.bpm} bpm today.${nextText}`;
  const diff = riff.bpm - previous.bpm;
  if (diff > 0) return `${riff.bpm} bpm, up ${diff} from last time.${nextText}`;
  if (diff === 0) return `${riff.bpm} bpm, same as last time. Clean beats fast.`;
  return `${riff.bpm} bpm. Slower is fine when it's cleaner.`;
}

export function celebrationFor({
  before,
  riff,
  storedLongest,
  weeklyGoal,
  levelChoice = null,
  now = new Date(),
}: {
  before: CelebrateRiff[];
  riff: CelebrateRiff;
  storedLongest: number;
  weeklyGoal: number;
  levelChoice?: LevelChoice | null;
  now?: Date;
}): Celebration {
  const after = [riff, ...before];
  const was = computeStreaks(before, storedLongest, now);
  const is = computeStreaks(after, storedLongest, now);
  const weekBefore = weekProgress(before, now).activeDays;
  const weekAfter = weekProgress(after, now).activeDays;
  const today = toJournalDay(now);
  const todayCount = after.filter((r) => {
    const t = new Date(r.recordedAt);
    return !Number.isNaN(t.getTime()) && toJournalDay(t) === today;
  }).length;
  const tempo = tempoLine(riff, before);
  const withTempo = (text: string) => (tempo ? `${tempo} ${text}` : text);

  if (before.length === 0) {
    return { title: 'First riff in the journal', detail: tempo ?? 'Welcome back to the guitar. See you tomorrow.' };
  }
  // The biggest news there is: this take finished a level
  const level = currentLevel(before, levelChoice);
  if (currentLevel(after, levelChoice) > level) {
    return { title: `Level ${level} done`, detail: `Tomorrow starts level ${level + 1}: ${LEVELS[level].name}.` };
  }
  if (level === LEVELS.length && !levelProgress(before, level, levelChoice).finishedAt && levelProgress(after, level, levelChoice).finishedAt) {
    return { title: 'You finished the plan', detail: 'All four levels. Keep going, or pick a level again in Settings.' };
  }
  if (is.currentStreak === was.currentStreak && was.lastRecordedDate === today) {
    return { title: 'Another one', detail: withTempo(`${plural(todayCount, 'riff', 'riffs')} today.`) };
  }
  const reached = milestone(is.currentStreak);
  if (reached) {
    return { title: `${is.currentStreak} days in a row`, detail: withTempo(reached) };
  }
  if (is.currentStreak > was.longestStreak && was.longestStreak > 0) {
    return { title: `Day ${is.currentStreak}, a new personal best`, detail: withTempo(`Your longest streak yet.`) };
  }
  if (weekBefore < weeklyGoal && weekAfter >= weeklyGoal) {
    return { title: 'Weekly goal done', detail: withTempo(`${weekAfter} of ${weeklyGoal} days this week.`) };
  }
  if (was.currentStreak === 0) {
    return { title: 'Back at it', detail: withTempo('Day 1 of a new streak.') };
  }
  return { title: `Day ${is.currentStreak} in a row`, detail: tempo ?? 'See you tomorrow.' };
}
