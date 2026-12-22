// The Record screen's lifecycle. One-tap recording: Record on Home opens the screen in `starting`,
// so it goes straight to recording. A practice-plan exercise opens it in `idle` instead (read the
// exercise, set the tempo, then Start), and its takes begin with a count-in. `idle` with a notice
// is reached after something stopped the take (too short, no mic permission, mic busy).
//
// From `idle` an exercise can also be played along to without the microphone: PRACTISE, then
// PRACTISE_DONE goes back to `idle`. It has no time limit and leaves nothing to review.
//
//   starting ──STARTED──▶ recording ──STOP──▶ stopping ──STOPPED (long enough)──▶ review ──SAVE──▶ saving
//      │  │                   ▲                   │                                ▲            │
//      │  └─COUNT_IN─▶ countIn┘ (BEAT ×n, then STARTED)                            └─SAVE_FAILED─┘
//      │                  │                       │
//      └──START_FAILED────┴──▶ idle ◀──STOPPED (too short)
//                               │
//                               └──START──▶ starting
//
// Saving ends by leaving the screen, so it has no "saved" state. Events that don't apply to the
// current state return the same object, which useMachine reports as "not accepted".

import { MAX_RECORDING_SECONDS, MIN_RECORDING_SECONDS } from '../constants/config';

export const MAX_RECORDING_MS = MAX_RECORDING_SECONDS * 1000;
export const MIN_RECORDING_MS = MIN_RECORDING_SECONDS * 1000;

export type RecordNotice =
  | { kind: 'tooShort'; seconds: number }
  | { kind: 'permissionDenied' }
  | { kind: 'micUnavailable' };

export type RecordState =
  | { kind: 'starting' }
  /** Mic ready, metronome counting in; `beat` is 1-based */
  | { kind: 'countIn'; beat: number }
  | { kind: 'idle'; notice: RecordNotice | null }
  /** Playing along to the click and cues; the microphone is off */
  | { kind: 'practising' }
  | { kind: 'recording' }
  | { kind: 'stopping' }
  | { kind: 'review'; uri: string; durationMs: number }
  | { kind: 'saving'; uri: string; durationMs: number };

export type RecordEvent =
  | { type: 'START' }
  | { type: 'PRACTISE' }
  | { type: 'PRACTISE_DONE' }
  | { type: 'COUNT_IN' }
  | { type: 'BEAT' }
  | { type: 'STARTED' }
  | { type: 'START_FAILED'; reason: 'permissionDenied' | 'micUnavailable' }
  | { type: 'STOP' }
  | { type: 'STOPPED'; uri: string | null; durationMs: number }
  | { type: 'SAVE' }
  | { type: 'SAVE_FAILED' };

export const initialRecordState: RecordState = { kind: 'starting' };
/** For a practice-plan exercise: show it first, start on tap. */
export const readyRecordState: RecordState = { kind: 'idle', notice: null };

export function recordReducer(state: RecordState, event: RecordEvent): RecordState {
  switch (state.kind) {
    case 'idle':
      if (event.type === 'START') return { kind: 'starting' };
      if (event.type === 'PRACTISE') return { kind: 'practising' };
      return state;

    case 'practising':
      return event.type === 'PRACTISE_DONE' ? { kind: 'idle', notice: null } : state;

    case 'starting':
      if (event.type === 'STARTED') return { kind: 'recording' };
      if (event.type === 'COUNT_IN') return { kind: 'countIn', beat: 1 };
      if (event.type === 'START_FAILED') return { kind: 'idle', notice: { kind: event.reason } };
      return state;

    case 'countIn':
      if (event.type === 'BEAT') return { kind: 'countIn', beat: state.beat + 1 };
      if (event.type === 'STARTED') return { kind: 'recording' };
      if (event.type === 'START_FAILED') return { kind: 'idle', notice: { kind: event.reason } };
      return state;

    case 'recording':
      return event.type === 'STOP' ? { kind: 'stopping' } : state;

    case 'stopping': {
      if (event.type !== 'STOPPED') return state;
      const durationMs = Math.min(Math.max(0, event.durationMs), MAX_RECORDING_MS);
      if (!event.uri || durationMs < MIN_RECORDING_MS) {
        return { kind: 'idle', notice: { kind: 'tooShort', seconds: Math.round(durationMs / 1000) } };
      }
      return { kind: 'review', uri: event.uri, durationMs };
    }

    case 'review':
      return event.type === 'SAVE' ? { kind: 'saving', uri: state.uri, durationMs: state.durationMs } : state;

    case 'saving':
      return event.type === 'SAVE_FAILED' ? { kind: 'review', uri: state.uri, durationMs: state.durationMs } : state;
  }
}

/** The microphone is (or is about to be) live. */
export function isCapturing(state: RecordState): boolean {
  return state.kind === 'starting' || state.kind === 'countIn' || state.kind === 'recording' || state.kind === 'stopping';
}
