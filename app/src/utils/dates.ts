import { format, isValid, parseISO } from 'date-fns';

/** Parses a riff's recordedAt. Returns null instead of an Invalid Date. */
export function parseRiffDate(value: string): Date | null {
  let date = parseISO(value);
  if (!isValid(date)) date = new Date(value);
  return isValid(date) ? date : null;
}

/** Formats a riff date, falling back to a placeholder instead of throwing. */
export function formatRiffDate(value: string, pattern: string): string {
  const date = parseRiffDate(value);
  return date ? format(date, pattern) : 'Unknown date';
}
