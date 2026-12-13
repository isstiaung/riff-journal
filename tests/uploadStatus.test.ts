import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deriveUploadStatus, describeUploadStatus } from '../app/src/state/uploadStatus';
import { deriveReminderStatus, describeReminderStatus } from '../app/src/state/reminderStatus';

const base = { pendingCount: 0, pendingError: null, syncing: false, offline: false };

test('upload status covers every combination with one answer', () => {
  assert.deepEqual(deriveUploadStatus(base), { kind: 'synced' });
  assert.deepEqual(deriveUploadStatus({ ...base, offline: true }), { kind: 'offline' });
  assert.deepEqual(deriveUploadStatus({ ...base, pendingCount: 2, offline: true }), { kind: 'waiting', count: 2 });
  assert.deepEqual(deriveUploadStatus({ ...base, pendingCount: 1, syncing: true, pendingError: 'x' }), { kind: 'uploading', count: 1 });
  assert.deepEqual(deriveUploadStatus({ ...base, pendingCount: 1, pendingError: 'bad' }), { kind: 'rejected', count: 1, reason: 'bad' });
});

test('upload text pluralises and formats counts', () => {
  assert.equal(describeUploadStatus({ kind: 'uploading', count: 1 }), 'Uploading 1 riff…');
  assert.equal(describeUploadStatus({ kind: 'waiting', count: 1284 }), '1,284 riffs waiting to upload · Tap to retry');
  assert.equal(describeUploadStatus({ kind: 'synced' }), '');
  // Timeline's line isn't tappable, so it must not say "Tap"
  assert.doesNotMatch(describeUploadStatus({ kind: 'rejected', count: 2, reason: 'x' }, { tappable: false }), /Tap/);
  assert.doesNotMatch(describeUploadStatus({ kind: 'waiting', count: 2 }, { tappable: false }), /Tap/);
});

test('reminder status', () => {
  assert.equal(deriveReminderStatus(false, 'blocked', '9:00 PM IST').kind, 'off');
  assert.equal(deriveReminderStatus(true, null, '9:00 PM IST').kind, 'checking');
  assert.equal(deriveReminderStatus(true, 'denied', '9:00 PM IST').kind, 'blocked');
  assert.equal(deriveReminderStatus(true, 'unavailable', '9:00 PM IST').kind, 'unavailable');
  assert.match(describeReminderStatus(deriveReminderStatus(true, 'granted', '9:00 PM IST')), /9:00 PM IST on days you haven't recorded/);
});
