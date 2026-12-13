// Rosewood and pearl: the warm dark of a fretboard, inlay-white text, amber for the one thing to do.
export const Colors = {
  background: '#17120F', // rosewood
  surface: '#231C17', // ebony: tiles, inputs, the tab bar
  surfaceLight: '#3A2F27', // raised controls, empty dots
  line: '#3A2F27', // hairline dividers
  accent: '#E8912D', // amber
  accentDim: '#9A5F1F',
  text: '#F2EADC', // pearl
  textSecondary: '#B3A595',
  textMuted: '#8F8274', // 4.6:1 on the background
  success: '#8DBF6A',
  error: '#EF6A55',
  white: '#ffffff',
  black: '#000000',
  streakFire: '#E8912D',
  recording: '#E5533D',
  cardBorder: '#3A2F27',
  /** Text on amber. White on this amber is 2.5:1; this is 8:1. */
  onAccent: '#1A120B',
  ripple: 'rgba(242, 234, 220, 0.14)',
  /** Practice calendar levels: none, 1 riff, 2 riffs, 3+ riffs */
  calendar: ['#2B231D', '#6b4417', '#b8711f', '#e8912d'],
};

/**
 * Two faces, embedded at build time (app.json, expo-font plugin; on Android the family is the file name).
 * Big Shoulders Display: condensed gig-poster numerals and titles, readable at 120pt across a room.
 * Atkinson Hyperlegible Next: everything you read, designed for legibility at a distance.
 * Never set fontWeight with these: pick the family for the weight.
 */
export const Fonts = {
  display: 'BigShouldersDisplay_800ExtraBold',
  displayBold: 'BigShouldersDisplay_700Bold',
  body: 'AtkinsonHyperlegibleNext_400Regular',
  bodyItalic: 'AtkinsonHyperlegibleNext_400Regular_Italic',
  bodyBold: 'AtkinsonHyperlegibleNext_700Bold',
};

/** Type scale (12 · 14 · 17 · 24 · 36 · 48 · 72 · 120). */
export const Type = {
  giant: { fontFamily: Fonts.display, fontSize: 120, lineHeight: 120, color: Colors.text },
  display: { fontFamily: Fonts.display, fontSize: 72, lineHeight: 72, color: Colors.text },
  number: { fontFamily: Fonts.display, fontSize: 48, lineHeight: 50, color: Colors.text },
  title: { fontFamily: Fonts.displayBold, fontSize: 36, lineHeight: 38, color: Colors.text },
  heading: { fontFamily: Fonts.displayBold, fontSize: 24, lineHeight: 28, color: Colors.text },
  body: { fontFamily: Fonts.body, fontSize: 17, lineHeight: 25, color: Colors.text },
  bodyBold: { fontFamily: Fonts.bodyBold, fontSize: 17, lineHeight: 25, color: Colors.text },
  small: { fontFamily: Fonts.body, fontSize: 14, lineHeight: 20, color: Colors.textSecondary },
  smallBold: { fontFamily: Fonts.bodyBold, fontSize: 14, lineHeight: 20, color: Colors.text },
  caption: { fontFamily: Fonts.body, fontSize: 12, lineHeight: 16, color: Colors.textMuted },
} as const;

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
