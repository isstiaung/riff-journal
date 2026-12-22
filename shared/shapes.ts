// Chord shapes and scale boxes for the practice plan's diagrams. Pure data plus a little pitch
// arithmetic, which tests/curriculum.test.ts uses to check that every shape really is its chord.

/** [string, fret]: string 6 is the low E, 1 the high e; fret 0 is open */
export type Note = [string: number, fret: number];

export interface ChordShape {
  /** Low E to high e: fret number, 0 = open, null = not played */
  frets: (number | null)[];
  /** Low E to high e: 1 index … 4 little finger, 0 = none */
  fingers: number[];
  /** Index finger laid across the strings `from` (lower) to `to` (higher) */
  barre?: { fret: number; from: number; to: number };
}

const x = null;

export const CHORDS: Record<string, ChordShape> = {
  G: { frets: [3, 2, 0, 0, 0, 3], fingers: [2, 1, 0, 0, 0, 3] },
  C: { frets: [x, 3, 2, 0, 1, 0], fingers: [0, 3, 2, 0, 1, 0] },
  D: { frets: [x, x, 0, 2, 3, 2], fingers: [0, 0, 0, 1, 3, 2] },
  Em: { frets: [0, 2, 2, 0, 0, 0], fingers: [0, 2, 3, 0, 0, 0] },
  Am: { frets: [x, 0, 2, 2, 1, 0], fingers: [0, 0, 2, 3, 1, 0] },
  A: { frets: [x, 0, 2, 2, 2, 0], fingers: [0, 0, 1, 2, 3, 0] },
  E: { frets: [0, 2, 2, 1, 0, 0], fingers: [0, 2, 3, 1, 0, 0] },
  'Small F': { frets: [x, x, 3, 2, 1, 1], fingers: [0, 0, 3, 2, 1, 1], barre: { fret: 1, from: 2, to: 1 } },
  F: { frets: [1, 3, 3, 2, 1, 1], fingers: [1, 3, 4, 2, 1, 1], barre: { fret: 1, from: 6, to: 1 } },
  Bm: { frets: [x, 2, 4, 4, 3, 2], fingers: [0, 1, 3, 4, 2, 1], barre: { fret: 2, from: 5, to: 1 } },
  'G barre': { frets: [3, 5, 5, 4, 3, 3], fingers: [1, 3, 4, 2, 1, 1], barre: { fret: 3, from: 6, to: 1 } },
  'A barre': { frets: [5, 7, 7, 6, 5, 5], fingers: [1, 3, 4, 2, 1, 1], barre: { fret: 5, from: 6, to: 1 } },
  A7: { frets: [x, 0, 2, 0, 2, 0], fingers: [0, 0, 2, 0, 3, 0] },
  D7: { frets: [x, x, 0, 2, 1, 2], fingers: [0, 0, 0, 2, 1, 3] },
  E7: { frets: [0, 2, 0, 1, 0, 0], fingers: [0, 2, 0, 1, 0, 0] },
  E5: { frets: [0, 2, x, x, x, x], fingers: [0, 1, 0, 0, 0, 0] },
  G5: { frets: [3, 5, x, x, x, x], fingers: [1, 3, 0, 0, 0, 0] },
  A5: { frets: [5, 7, x, x, x, x], fingers: [1, 3, 0, 0, 0, 0] },
};

export interface ScaleShape {
  title: string;
  /** Low to high */
  notes: Note[];
  /** Pitch class of the home note (0 = C), drawn differently */
  root: number;
}

const box = (...strings: number[][]): Note[] => strings.flatMap((frets, i) => frets.map((f): Note => [6 - i, f]));

export const SCALES: Record<string, ScaleShape> = {
  'c-major-open': { title: 'C major, open position', notes: [[5, 3], [4, 0], [4, 2], [4, 3], [3, 0], [3, 2], [2, 0], [2, 1]], root: 0 },
  'g-major-open': {
    title: 'G major, open position',
    notes: [[6, 3], [5, 0], [5, 2], [5, 3], [4, 0], [4, 2], [4, 4], [3, 0], [3, 2], [2, 0], [2, 1], [2, 3], [1, 0], [1, 2], [1, 3]],
    root: 7,
  },
  'am-pentatonic-1': { title: 'A minor pentatonic, box 1', notes: box([5, 8], [5, 7], [5, 7], [5, 7], [5, 8], [5, 8]), root: 9 },
  'am-pentatonic-2': { title: 'A minor pentatonic, box 2', notes: box([8, 10], [7, 10], [7, 10], [7, 9], [8, 10], [8, 10]), root: 9 },
};

/** MIDI numbers of the open strings, low E first */
const OPEN = [40, 45, 50, 55, 59, 64];

export function midi([string, fret]: Note): number {
  return OPEN[6 - string] + fret;
}
export function pitchClass(note: Note): number {
  return midi(note) % 12;
}
export function chordNotes(shape: ChordShape): Note[] {
  return shape.frets.flatMap((fret, i): Note[] => (fret === null ? [] : [[6 - i, fret]]));
}

export const STRING_NAMES: Record<number, string> = { 6: 'low E', 5: 'A', 4: 'D', 3: 'G', 2: 'B', 1: 'high e' };

/** "A string, fret 3", "D string, frets 5 then 7", "D string open, then B string, fret 1" */
export function describeNotes(notes: Note[]): string {
  const where = ([string, fret]: Note) => `${STRING_NAMES[string]} string${fret === 0 ? ' open' : `, fret ${fret}`}`;
  if (notes.length === 2 && notes[0][0] === notes[1][0]) {
    const [[string, a], [, b]] = notes;
    if (a === b) return where(notes[0]) + ', twice';
    if (a > 0 && b > 0) return `${STRING_NAMES[string]} string, frets ${a} then ${b}`;
  }
  const text = notes.map(where).join(', then ');
  return text;
}
