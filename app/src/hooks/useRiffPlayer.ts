import { useCallback, useEffect, useRef } from 'react';
import { useFocusEffect } from 'expo-router';
import { createAudioPlayer, type AudioPlayer } from 'expo-audio';
import { getRiffUrl } from '../services/api';
import { enterPlaybackMode } from '../services/audio';
import type { Riff } from '../services/metadata';
import { fileExists } from '../utils/files';
import { useMachine } from '../state/useMachine';
import {
  initialPlaybackState,
  playbackOf,
  playbackReducer,
  type PlaybackEvent,
  type PlaybackState,
  type RiffPlayback,
} from '../state/playbackMachine';

/**
 * Plays riffs one at a time (see state/playbackMachine.ts). Riffs still waiting to upload play
 * from the copy on this phone; the rest stream from a presigned URL fetched on tap, so nothing
 * loads until it is played. Playback stops when the screen loses focus.
 */
export function useRiffPlayer(localUris: Record<string, string> = {}) {
  const [state, send, stateRef] = useMachine<PlaybackState<Riff>, PlaybackEvent<Riff>>(
    playbackReducer,
    initialPlaybackState
  );
  const playerRef = useRef<AudioPlayer | null>(null);
  const localUrisRef = useRef(localUris);
  localUrisRef.current = localUris;

  const release = useCallback(() => {
    const player = playerRef.current;
    playerRef.current = null;
    try {
      player?.remove();
    } catch {
      // already released
    }
  }, []);

  // Whenever the machine enters `loading`, fetch and start that riff. Leaving `playing` or
  // `loading` for any reason releases the native player.
  useEffect(() => {
    if (state.kind !== 'loading') {
      if (state.kind !== 'playing') release();
      return;
    }
    const { item, seq } = state;
    release();
    let cancelled = false;
    (async () => {
      try {
        const local = localUrisRef.current[item.id];
        const uri = local && fileExists(local) ? local : await getRiffUrl(item.filename);
        if (cancelled) return;
        if (!uri) {
          send({ type: 'LOAD_FAILED', seq });
          return;
        }
        await enterPlaybackMode();
        if (cancelled) return;
        const player = createAudioPlayer({ uri });
        playerRef.current = player;
        player.addListener('playbackStatusUpdate', (status) => {
          if (status.didJustFinish) send({ type: 'FINISHED', seq });
        });
        player.play();
        send({ type: 'LOADED', seq });
      } catch (err) {
        console.warn('[player] could not play', err);
        if (!cancelled) send({ type: 'LOAD_FAILED', seq });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [state, send, release]);

  useEffect(() => release, [release]);

  useFocusEffect(
    useCallback(() => () => send({ type: 'STOP' }), [send])
  );

  /** Tap on a riff: plays it, or stops it if it is the one playing. */
  const toggle = useCallback(
    (riff: Riff) => {
      const current = playbackOf(stateRef.current, riff.id);
      if (current === 'playing' || current === 'loading') send({ type: 'STOP' });
      else send({ type: 'PLAY', items: [riff] });
    },
    [send, stateRef]
  );

  /** Plays several riffs back to back (Then vs now). Tapping again while they play stops them. */
  const playInOrder = useCallback(
    (riffs: Riff[]) => {
      const s = stateRef.current;
      const ids = riffs.map((r) => r.id);
      if ((s.kind === 'playing' || s.kind === 'loading') && ids.includes(s.item.id) && s.queue.length + 1 <= ids.length) {
        send({ type: 'STOP' });
      } else {
        send({ type: 'PLAY', items: riffs });
      }
    },
    [send, stateRef]
  );

  const stop = useCallback(() => send({ type: 'STOP' }), [send]);
  const statusOf = useCallback((id: string): RiffPlayback => playbackOf(state, id), [state]);

  return { state, toggle, playInOrder, stop, statusOf };
}
