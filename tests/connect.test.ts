import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  connectReducer,
  initialConnectState,
  normalizeJournalAddress,
  journalHost,
  describeConnectProblem,
  type ConnectState,
} from '../app/src/state/connectMachine';

const run = (events: Parameters<typeof connectReducer>[1][], from: ConnectState = initialConnectState) =>
  events.reduce(connectReducer, from);

test('connect: a saved journal goes straight to connected; none asks for setup', () => {
  assert.deepEqual(run([{ type: 'LOADED', url: 'https://a.pages.dev' }]), { kind: 'connected', url: 'https://a.pages.dev' });
  assert.deepEqual(run([{ type: 'LOADED', url: null }]), { kind: 'setup', checking: false, problem: null });
});

test('connect: submit, fail with a problem, edit clears it, then succeed', () => {
  const setup = run([{ type: 'LOADED', url: null }]);
  const checking = connectReducer(setup, { type: 'SUBMIT' });
  assert.deepEqual(checking, { kind: 'setup', checking: true, problem: null });
  assert.equal(connectReducer(checking, { type: 'SUBMIT' }), checking); // double tap: no-op
  assert.equal(connectReducer(checking, { type: 'EDIT' }), checking); // fields are locked while checking
  const failed = connectReducer(checking, { type: 'FAILED', problem: 'wrong-password' });
  assert.deepEqual(failed, { kind: 'setup', checking: false, problem: 'wrong-password' });
  assert.deepEqual(connectReducer(failed, { type: 'EDIT' }), { kind: 'setup', checking: false, problem: null });
  const done = run([{ type: 'SUBMIT' }, { type: 'SUCCEEDED', url: 'https://b.pages.dev' }], failed);
  assert.deepEqual(done, { kind: 'connected', url: 'https://b.pages.dev' });
});

test('connect: events that do not apply return the same object', () => {
  const connected = run([{ type: 'LOADED', url: 'https://a.pages.dev' }]);
  for (const e of [{ type: 'SUBMIT' }, { type: 'EDIT' }, { type: 'LOADED', url: null }, { type: 'SUCCEEDED', url: 'x' }, { type: 'FAILED', problem: 'unreachable' }] as const) {
    assert.equal(connectReducer(connected, e), connected);
  }
  assert.equal(connectReducer(initialConnectState, { type: 'DISCONNECT' }), initialConnectState);
  const setup = run([{ type: 'LOADED', url: null }]);
  assert.equal(connectReducer(setup, { type: 'SUCCEEDED', url: 'x' }), setup); // only after a submit
  assert.equal(connectReducer(setup, { type: 'EDIT' }), setup);
  assert.deepEqual(connectReducer(connected, { type: 'DISCONNECT' }), { kind: 'setup', checking: false, problem: null });
});

test('journal address: tidied, https only except local test servers', () => {
  assert.equal(normalizeJournalAddress('  My-Riffs.pages.dev/ '), 'https://my-riffs.pages.dev');
  assert.equal(normalizeJournalAddress('https://riffs.example.com//'), 'https://riffs.example.com');
  assert.equal(normalizeJournalAddress('https://example.com/journal/'), 'https://example.com/journal');
  assert.equal(normalizeJournalAddress('http://localhost:8790'), 'http://localhost:8790');
  assert.equal(normalizeJournalAddress('http://10.0.2.2:8790/'), 'http://10.0.2.2:8790');
  for (const bad of ['', '   ', 'http://riffs.example.com', 'ftp://x.com', 'not an address', 'https://', 'https://user:pw@x.com', 'riffs', 'https://x.com?a=1']) {
    assert.equal(normalizeJournalAddress(bad), null, bad);
  }
  assert.equal(journalHost('https://my-riffs.pages.dev'), 'my-riffs.pages.dev');
  assert.match(describeConnectProblem('invalid-address'), /https:\/\//);
});
