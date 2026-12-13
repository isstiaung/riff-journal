export const Colors = {
  background: '#1a1a1a',
  surface: '#2a2a2a',
  surfaceLight: '#3a3a3a',
  accent: '#e8912d',
  accentDim: '#b8711f',
  text: '#f0f0f0',
  textSecondary: '#a0a0a0',
  textMuted: '#707070',
  success: '#4caf50',
  error: '#ef5350',
  white: '#ffffff',
  black: '#000000',
  streakFire: '#ff6b35',
  recording: '#ef5350',
  cardBorder: '#333333',
  /** Text on accent-coloured surfaces. White on this amber is 2.5:1; near-black is 7:1. */
  onAccent: '#1a1a1a',
  ripple: 'rgba(255, 255, 255, 0.16)',
  /** Practice calendar levels: none, 1 riff, 2 riffs, 3+ riffs */
  calendar: ['#2a2a2a', '#6b4417', '#b8711f', '#e8912d'],
};

/** Motion tokens (see the Design Notes in CLAUDE.md). */
export const Motion = {
  pressScale: 0.97,
  pressMs: 120,
  releaseMs: 180,
  /** Strong ease-out, for anything responding to the user */
  easeOut: [0.23, 1, 0.32, 1] as [number, number, number, number],
};

export const Spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 48,
};

export const FontSize = {
  xs: 12,
  sm: 14,
  md: 16,
  lg: 20,
  xl: 28,
  xxl: 48,
  giant: 64,
};

export const TAGS = [
  'chords',
  'scales',
  'song',
  'fingerpicking',
  'strumming',
  'noodling',
  'riff',
  'exercise',
] as const;

export type RiffTag = (typeof TAGS)[number] | string;
