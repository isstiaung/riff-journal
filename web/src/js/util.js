// Small helpers shared by the web pages.

export const DEFAULT_TAGS = ['chords', 'scales', 'song', 'fingerpicking', 'strumming', 'noodling', 'riff', 'exercise'];

/** Escapes text for use in HTML content and in quoted attribute values. */
export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatDate(iso) {
  const d = new Date(iso);
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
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

/** Renders one riff card. Every interpolated value is escaped. */
export function riffCardHtml(riff) {
  const tags = riff.tags || [];
  const label = `▶ ${Number(riff.durationSeconds) || 0}s`;
  return `
    <div class="riff-card">
      <div class="riff-header">
        <span class="riff-date">${escapeHtml(formatDate(riff.recordedAt))}</span>
        <button class="riff-play" data-filename="${escapeHtml(riff.filename)}" data-label="${escapeHtml(label)}">${escapeHtml(label)}</button>
      </div>
      ${tags.length ? `<div class="riff-tags">${tags.map((t) => `<span class="tag">${escapeHtml(t)}</span>`).join('')}</div>` : ''}
      ${riff.note ? `<div class="riff-note">${escapeHtml(riff.note)}</div>` : ''}
    </div>
  `;
}
