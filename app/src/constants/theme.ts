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
