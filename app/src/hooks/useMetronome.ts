import { useCallback, useEffect, useRef } from 'react';
import { createAudioPlayer, type AudioPlayer } from 'expo-audio';
import { nextBeat } from '../utils/beatClock';

// A small metronome for count-ins and practice: beat 1 of each bar is accented. Beats are scheduled
// against the start time rather than chained intervals, so the tempo doesn't drift over a take.

const ACCENT = require('../../assets/click-accent.wav');
const CLICK = require('../../assets/click.wav');

export const BEATS_PER_BAR = 4;

export interface MetronomeRun {
  bpm: number;
  /** Called on every beat, 0-based from the first click */
  onBeat?: (beat: number) => void;
}

export function useMetronome() {
  const playersRef = useRef<{ accent: AudioPlayer; click: AudioPlayer } | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const runRef = useRef(0);
  const audibleRef = useRef(true);

  const stop = useCallback(() => {
    runRef.current += 1;
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
  }, []);

  useEffect(() => {
    playersRef.current = { accent: createAudioPlayer(ACCENT), click: createAudioPlayer(CLICK) };
    return () => {
      stop();
      playersRef.current?.accent.remove();
      playersRef.current?.click.remove();
      playersRef.current = null;
    };
  }, [stop]);

  const click = (accent: boolean) => {
    const players = playersRef.current;
    if (!players || !audibleRef.current) return;
    const player = accent ? players.accent : players.click;
    try {
      player.seekTo(0);
      player.play();
    } catch {
      // A missed click is better than a crashed take.
    }
  };

  const start = useCallback(
    ({ bpm, onBeat }: MetronomeRun) => {
      stop();
      audibleRef.current = true;
      const run = runRef.current;
      const interval = 60_000 / bpm;
      let startedAt = Date.now();
      let beat = 0;
      const tick = () => {
        if (runRef.current !== run) return;
        click(beat % BEATS_PER_BAR === 0);
        onBeat?.(beat);
        beat += 1;
        if (runRef.current !== run) return; // onBeat may have stopped it
        const next = nextBeat(startedAt, beat, interval, Date.now());
        startedAt = next.startedAt;
        timerRef.current = setTimeout(tick, next.delay);
      };
      tick();
    },
    [stop]
  );

  /** Keep the beat (for the visual pulse) but stop the clicks, or bring them back. */
  const setAudible = useCallback((audible: boolean) => {
    audibleRef.current = audible;
  }, []);

  return { start, stop, setAudible };
}
