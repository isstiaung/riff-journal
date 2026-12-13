// Playback of riffs from the Timeline and the Home "Then vs now" card. Only one riff plays at a
// time; `queue` holds what plays next (Then vs now plays two in a row).
//
//   idle ──PLAY──▶ loading ──LOADED──▶ playing ──FINISHED──▶ loading (next in queue) … ▶ idle
//                     │                   │
//                     └──LOAD_FAILED──▶ failed (shown on that riff until the next PLAY)
//   any ──STOP──▶ idle
//
// PLAY may name a `group` (Then vs now uses 'pair'), so a "play both" button can tell whether
// its own run is the one playing.
//
// Every PLAY bumps `seq`. LOADED / LOAD_FAILED / FINISHED carry the seq they belong to, so a slow
// URL fetch or a late "finished" from an old player can never touch a newer playback.

export interface Playable {
  id: string;
}

export type PlaybackState<T extends Playable> =
  | { kind: 'idle'; seq: number }
  | { kind: 'loading'; item: T; queue: T[]; group: string | null; seq: number }
  | { kind: 'playing'; item: T; queue: T[]; group: string | null; seq: number }
  | { kind: 'failed'; item: T; seq: number };

export type PlaybackEvent<T extends Playable> =
  | { type: 'PLAY'; items: T[]; group?: string }
  | { type: 'LOADED'; seq: number }
  | { type: 'LOAD_FAILED'; seq: number }
  | { type: 'FINISHED'; seq: number }
  | { type: 'STOP' };

export function initialPlaybackState<T extends Playable>(): PlaybackState<T> {
  return { kind: 'idle', seq: 0 };
}

export function playbackReducer<T extends Playable>(state: PlaybackState<T>, event: PlaybackEvent<T>): PlaybackState<T> {
  switch (event.type) {
    case 'PLAY': {
      const [item, ...queue] = event.items;
      if (!item) return state;
      return { kind: 'loading', item, queue, group: event.group ?? null, seq: state.seq + 1 };
    }
    case 'STOP':
      return state.kind === 'idle' ? state : { kind: 'idle', seq: state.seq + 1 };
    case 'LOADED':
      return state.kind === 'loading' && state.seq === event.seq ? { ...state, kind: 'playing' } : state;
    case 'LOAD_FAILED':
      return state.kind === 'loading' && state.seq === event.seq ? { kind: 'failed', item: state.item, seq: state.seq } : state;
    case 'FINISHED': {
      if (state.kind !== 'playing' || state.seq !== event.seq) return state;
      const [next, ...rest] = state.queue;
      return next
        ? { kind: 'loading', item: next, queue: rest, group: state.group, seq: state.seq + 1 }
        : { kind: 'idle', seq: state.seq + 1 };
    }
  }
}

/** True while a run started with this group is loading or playing. */
export function isGroupActive<T extends Playable>(state: PlaybackState<T>, group: string): boolean {
  return (state.kind === 'loading' || state.kind === 'playing') && state.group === group;
}

/** What a riff's play button should show. */
export type RiffPlayback = 'idle' | 'loading' | 'playing' | 'failed' | 'queued';

export function playbackOf<T extends Playable>(state: PlaybackState<T>, id: string): RiffPlayback {
  if (state.kind === 'idle') return 'idle';
  if (state.item.id === id) return state.kind;
  if (state.kind !== 'failed' && state.queue.some((q) => q.id === id)) return 'queued';
  return 'idle';
}
