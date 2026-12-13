import { findPrompt } from './shared.js';

// Small helpers shared by the web pages.

export const DEFAULT_TAGS = ['chords', 'scales', 'song', 'fingerpicking', 'strumming', 'noodling', 'riff', 'exercise'];
const MAX_VISIBLE_TAGS = 6;

/** Escapes text for use in HTML content and in quoted attribute values. */
export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const countFormat = new Intl.NumberFormat('en-IN');
export function formatCount(n) {
  return countFormat.format(Math.round(Number(n) || 0));
}

export function plural(n, one, many) {
  const value = Math.round(Number(n) || 0);
  return `${formatCount(value)} ${value === 1 ? one : many}`;
}

/** "28s" under a minute, "1:05" from a minute up. */
export function formatDuration(seconds) {
  const s = Math.max(0, Math.round(Number(seconds) || 0));
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Total practice time: "45 sec", "12 min", "3 h 20 min". */
export function formatTotalTime(seconds) {
  const s = Math.max(0, Math.round(Number(seconds) || 0));
  if (s < 60) return `${s} sec`;
  const minutes = Math.round(s / 60);
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  // From 10 hours up the minutes stop mattering, and the stat stays short enough for one line.
  return m && h < 10 ? `${h} h ${m} min` : `${formatCount(h)} h`;
}

export function parseDate(iso) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function formatDate(iso, options = { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) {
  const d = parseDate(iso);
  return d ? d.toLocaleDateString('en-US', options) : 'Unknown date';
}

/** Built-in tags first, then any custom tags found on riffs, alphabetically. */
export function allTags(riffs) {
  const custom = new Set();
  for (const riff of riffs) {
    for (const tag of riff.tags || []) {
      if (!DEFAULT_TAGS.includes(tag)) custom.add(tag);
    }
  }
  return [...DEFAULT_TAGS, ...[...custom].sort()];
}

/**
 * A play button: a fixed-size icon slot that CSS fills per data-state (idle, loading, playing,
 * failed) and a label that never changes, so the button keeps its width.
 */
export function playButtonHtml({ label, sublabel = '', accessibleName, attrs = '', className = 'riff-play' }) {
  const text = sublabel
    ? `<span class="play-label play-label-stack"><span>${escapeHtml(label)}</span><span class="play-sublabel">${escapeHtml(sublabel)}</span></span>`
    : `<span class="play-label">${escapeHtml(label)}</span>`;
  return `<button type="button" class="${className}" data-play data-state="idle" aria-pressed="false" aria-label="${escapeHtml(accessibleName)}" ${attrs}><span class="play-icon" aria-hidden="true"></span>${text}</button>`;
}

/** Renders one riff card. Every interpolated value is escaped. */
export function riffCardHtml(riff) {
  const tags = Array.isArray(riff.tags) ? riff.tags : [];
  const extra = tags.length - MAX_VISIBLE_TAGS;
  const note = String(riff.note ?? '').trim();
  const date = formatDate(riff.recordedAt);
  const duration = formatDuration(riff.durationSeconds);
  const exercise = findPrompt(riff.promptId)?.title;
  const bpmText = Number.isInteger(riff.bpm) ? `${riff.bpm} bpm` : null;
  const practice = exercise && bpmText ? `${exercise} at ${bpmText}` : exercise ?? bpmText ?? '';
  return `
    <article class="riff-card">
      <div class="riff-header">
        <span class="riff-date">${escapeHtml(date)}</span>
        ${playButtonHtml({ label: duration, accessibleName: `Play riff from ${date}, ${duration}`, attrs: `data-filename="${escapeHtml(riff.filename)}"` })}
      </div>
      ${practice ? `<p class="riff-practice">♪ ${escapeHtml(practice)}</p>` : ''}
      ${tags.length ? `<div class="riff-tags">${tags.slice(0, MAX_VISIBLE_TAGS).map((t) => `<span class="tag" title="${escapeHtml(t)}">${escapeHtml(t)}</span>`).join('')}${extra > 0 ? `<span class="tag tag-more" title="${escapeHtml(tags.slice(MAX_VISIBLE_TAGS).join(', '))}">+${extra}</span>` : ''}</div>` : ''}
      ${note ? `<p class="riff-note">${escapeHtml(note)}</p>` : ''}
    </article>
  `;
}

/** The practice calendar grid (see shared/calendar.ts). */
export function calendarHtml(calendar) {
  const columns = calendar.weeks
    .map((week) => `<div class="cal-col">${week
      .map((d) => `<span class="cal-cell level-${d.isFuture ? 'future' : d.level}${d.isToday ? ' today' : ''}" title="${escapeHtml(d.day)}: ${plural(d.riffCount, 'riff', 'riffs')}"></span>`)
      .join('')}</div>`)
    .join('');
  return `
    <div class="cal-header">
      <span class="section-label">Last ${calendar.weeks.length} weeks</span>
      <span class="cal-summary">${formatCount(calendar.activeDays)} of ${formatCount(calendar.elapsedDays)} days</span>
    </div>
    <div class="cal-grid" role="img" aria-label="Practice calendar: recorded on ${calendar.activeDays} of the last ${calendar.elapsedDays} days">${columns}</div>
  `;
}
