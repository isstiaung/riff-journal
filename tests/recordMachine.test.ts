import { test } from 'node:test';
import assert from 'node:assert/strict';
import { recordReducer, initialRecordState, readyRecordState, isCapturing, type RecordState, type RecordEvent } from '../app/src/state/recordMachine';

const run = (events: RecordEvent[], from: RecordState = initialRecordState) => events.reduce(recordReducer, from);

test('one tap: opens in starting and goes straight to recording', () => {
  assert.equal(initialRecordState.kind, 'starting');
  assert.deepEqual(run([{ type: 'STARTED' }]), { kind: 'recording' });
});

test('a long enough take goes to review, and saving keeps the take', () => {
  const s = run([{ type: 'STARTED' }, { type: 'STOP' }, { type: 'STOPPED', uri: 'file:///a.m4a', durationMs: 12_400 }]);
  assert.deepEqual(s, { kind: 'review', uri: 'file:///a.m4a', durationMs: 12_400 });
  const saving = recordReducer(s, { type: 'SAVE' });
  assert.equal(saving.kind, 'saving');
  assert.deepEqual(recordReducer(saving, { type: 'SAVE_FAILED' }), s);
});

test('too short goes to idle with the measured seconds', () => {
  const s = run([{ type: 'STARTED' }, { type: 'STOP' }, { type: 'STOPPED', uri: 'file:///a.m4a', durationMs: 3_200 }]);
  assert.deepEqual(s, { kind: 'idle', notice: { kind: 'tooShort', seconds: 3 } });
  assert.deepEqual(recordReducer(s, { type: 'START' }), { kind: 'starting' });
});

test('exactly the minimum is accepted; durations are capped at 30 s', () => {
  assert.equal(run([{ type: 'STARTED' }, { type: 'STOP' }, { type: 'STOPPED', uri: 'u', durationMs: 5_000 }]).kind, 'review');
  const s = run([{ type: 'STARTED' }, { type: 'STOP' }, { type: 'STOPPED', uri: 'u', durationMs: 30_450 }]);
  assert.equal(s.kind === 'review' && s.durationMs, 30_000);
});

test('no file means too short, never a review of nothing', () => {
  assert.equal(run([{ type: 'STARTED' }, { type: 'STOP' }, { type: 'STOPPED', uri: null, durationMs: 20_000 }]).kind, 'idle');
});

test('permission and mic failures land in idle with the reason', () => {
  assert.deepEqual(run([{ type: 'START_FAILED', reason: 'permissionDenied' }]), { kind: 'idle', notice: { kind: 'permissionDenied' } });
  assert.deepEqual(run([{ type: 'START_FAILED', reason: 'micUnavailable' }]), { kind: 'idle', notice: { kind: 'micUnavailable' } });
});

test('events that do not apply are ignored (same object), which is how double taps are guarded', () => {
  const recording = run([{ type: 'STARTED' }]);
  const stopping = recordReducer(recording, { type: 'STOP' });
  assert.equal(recordReducer(stopping, { type: 'STOP' }), stopping); // double stop / auto-stop at 30 s
  assert.equal(recordReducer(recording, { type: 'SAVE' }), recording);
  const review = recordReducer(stopping, { type: 'STOPPED', uri: 'u', durationMs: 9000 });
  const saving = recordReducer(review, { type: 'SAVE' });
  assert.equal(recordReducer(saving, { type: 'SAVE' }), saving); // double tap on Save
  assert.equal(recordReducer(initialRecordState, { type: 'START' }), initialRecordState);
});

test('isCapturing is true only while the mic is live', () => {
  assert.equal(isCapturing({ kind: 'starting' }), true);
  assert.equal(isCapturing({ kind: 'recording' }), true);
  assert.equal(isCapturing({ kind: 'stopping' }), true);
  assert.equal(isCapturing({ kind: 'idle', notice: null }), false);
  assert.equal(isCapturing({ kind: 'review', uri: 'u', durationMs: 6000 }), false);
});

test('practice exercise: opens ready, then counts in before recording', () => {
  let s: RecordState = readyRecordState;
  assert.equal(isCapturing(s), false);
  s = recordReducer(s, { type: 'START' });
  assert.equal(s.kind, 'starting');
  s = recordReducer(s, { type: 'COUNT_IN' });
  assert.deepEqual(s, { kind: 'countIn', beat: 1 });
  assert.equal(isCapturing(s), true); // the mic is prepared: closing must release it
  s = recordReducer(s, { type: 'BEAT' });
  s = recordReducer(s, { type: 'BEAT' });
  assert.deepEqual(s, { kind: 'countIn', beat: 3 });
  const counting = s;
  assert.equal(recordReducer(counting, { type: 'STOP' }), counting); // no stopping a take that hasn't started
  assert.equal(recordReducer(counting, { type: 'COUNT_IN' }), counting);
  s = recordReducer(s, { type: 'STARTED' });
  assert.equal(s.kind, 'recording');
  assert.equal(recordReducer(counting, { type: 'START_FAILED', reason: 'micUnavailable' }).kind, 'idle');
  // BEAT outside a count-in is ignored
  assert.equal(recordReducer(s, { type: 'BEAT' }), s);
});

test('playing along: from ready, no microphone, back to ready, nothing to review', () => {
  const practising = recordReducer(readyRecordState, { type: 'PRACTISE' });
  assert.equal(practising.kind, 'practising');
  assert.equal(isCapturing(practising), false);
  assert.equal(recordReducer(practising, { type: 'STARTED' }), practising);
  assert.equal(recordReducer(practising, { type: 'STOP' }), practising);
  assert.deepEqual(recordReducer(practising, { type: 'PRACTISE_DONE' }), readyRecordState);
  const recording = run([{ type: 'STARTED' }]);
  assert.equal(recordReducer(recording, { type: 'PRACTISE' }), recording);
});
