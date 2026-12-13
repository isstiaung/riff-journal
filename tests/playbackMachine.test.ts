import { test } from 'node:test';
import assert from 'node:assert/strict';
import { playbackReducer, initialPlaybackState, playbackOf, isGroupActive, type PlaybackState } from '../app/src/state/playbackMachine';

type R = { id: string };
const a = { id: 'a' }, b = { id: 'b' };
const start = initialPlaybackState<R>();

test('play, load, finish', () => {
  const loading = playbackReducer(start, { type: 'PLAY', items: [a] });
  assert.equal(loading.kind, 'loading');
  const playing = playbackReducer(loading, { type: 'LOADED', seq: loading.seq });
  assert.equal(playing.kind, 'playing');
  assert.equal(playbackReducer(playing, { type: 'FINISHED', seq: playing.seq }).kind, 'idle');
});

test('a late LOADED from an earlier tap is ignored', () => {
  const first = playbackReducer(start, { type: 'PLAY', items: [a] });
  const second = playbackReducer(first, { type: 'PLAY', items: [b] });
  assert.equal(playbackReducer(second, { type: 'LOADED', seq: first.seq }), second);
  const stopped = playbackReducer(second, { type: 'STOP' });
  assert.equal(playbackReducer(stopped, { type: 'LOADED', seq: second.seq }), stopped);
});

test('then -> now plays both in order', () => {
  let s: PlaybackState<R> = playbackReducer(start, { type: 'PLAY', items: [a, b] });
  assert.equal(playbackOf(s, 'b'), 'queued');
  s = playbackReducer(s, { type: 'LOADED', seq: s.seq });
  s = playbackReducer(s, { type: 'FINISHED', seq: s.seq });
  assert.equal(s.kind === 'loading' && s.item.id, 'b');
  s = playbackReducer(s, { type: 'LOADED', seq: s.seq });
  assert.equal(playbackOf(s, 'b'), 'playing');
  assert.equal(playbackOf(s, 'a'), 'idle');
  assert.equal(playbackReducer(s, { type: 'FINISHED', seq: s.seq }).kind, 'idle');
});

test('a failed load shows on that riff only and clears on the next play', () => {
  const loading = playbackReducer(start, { type: 'PLAY', items: [a] });
  const failed = playbackReducer(loading, { type: 'LOAD_FAILED', seq: loading.seq });
  assert.equal(playbackOf(failed, 'a'), 'failed');
  assert.equal(playbackOf(failed, 'b'), 'idle');
  assert.equal(playbackOf(playbackReducer(failed, { type: 'PLAY', items: [b] }), 'a'), 'idle');
});

test('STOP from idle is a no-op', () => {
  assert.equal(playbackReducer(start, { type: 'STOP' }), start);
  assert.equal(playbackReducer(start, { type: 'PLAY', items: [] }), start);
});

test('a group stays active across the queue, and a single play is not part of it', () => {
  let s: PlaybackState<R> = playbackReducer(start, { type: 'PLAY', items: [a] });
  assert.equal(isGroupActive(s, 'pair'), false);
  s = playbackReducer(s, { type: 'PLAY', items: [a, b], group: 'pair' });
  s = playbackReducer(s, { type: 'LOADED', seq: s.seq });
  s = playbackReducer(s, { type: 'FINISHED', seq: s.seq });
  assert.equal(isGroupActive(s, 'pair'), true); // now loading b, still the pair
  s = playbackReducer(s, { type: 'LOADED', seq: s.seq });
  s = playbackReducer(s, { type: 'FINISHED', seq: s.seq });
  assert.equal(isGroupActive(s, 'pair'), false);
});
