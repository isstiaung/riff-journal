import { test } from 'node:test';
import assert from 'node:assert/strict';
// @ts-ignore: a plain .mjs module shared by the deploy and build scripts
import { releaseProblem } from '../tools/release-guard.mjs';

const ok = { branch: 'main', dirty: false, head: 'abc', remote: 'abc' };

test('a clean checkout of origin/main can be deployed and released', () => {
  assert.equal(releaseProblem(ok), null);
});

test('another branch, unsaved work, or a main that differs from origin is refused, with what to do', () => {
  assert.match(releaseProblem({ ...ok, branch: 'practice-levels' }), /on "practice-levels", not main/);
  assert.match(releaseProblem({ ...ok, branch: 'HEAD' }), /not main/); // detached
  assert.match(releaseProblem({ ...ok, dirty: true }), /uncommitted changes or untracked files/);
  assert.match(releaseProblem({ ...ok, head: 'def' }), /isn't the same as main on origin/); // ahead or behind
  assert.match(releaseProblem({ ...ok, remote: '' }), /Couldn't read main from origin/); // offline: no guessing
});
