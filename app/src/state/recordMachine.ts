// The Record screen's lifecycle. One-tap recording: the screen opens in `starting`, so tapping
// Record on Home goes straight to recording. `idle` is only reached after something stopped
// the take (too short, no mic permission, mic busy) and waits for "Try again".
//
//   starting ──STARTED──▶ recording ──STOP──▶ stopping ──STOPPED (long enough)──▶ review ──SAVE──▶ saving
//      │                                          │                                ▲            │
//      └──START_FAILED──▶ idle ◀──STOPPED (too short)                              └─SAVE_FAILED─┘
//                          │
//                          └──START──▶ starting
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
  | { kind: 'idle'; notice: RecordNotice | null }
  | { kind: 'recording' }
  | { kind: 'stopping' }
  | { kind: 'review'; uri: string; durationMs: number }
  | { kind: 'saving'; uri: string; durationMs: number };

export type RecordEvent =
  | { type: 'START' }
  | { type: 'STARTED' }
  | { type: 'START_FAILED'; reason: 'permissionDenied' | 'micUnavailable' }
  | { type: 'STOP' }
  | { type: 'STOPPED'; uri: string | null; durationMs: number }
  | { type: 'SAVE' }
  | { type: 'SAVE_FAILED' };

export const initialRecordState: RecordState = { kind: 'starting' };

export function recordReducer(state: RecordState, event: RecordEvent): RecordState {
  switch (state.kind) {
    case 'idle':
      return event.type === 'START' ? { kind: 'starting' } : state;

    case 'starting':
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
  return state.kind === 'starting' || state.kind === 'recording' || state.kind === 'stopping';
}
