import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canonicalRedirect } from '../web/functions/_canonical';

test('without CANONICAL_HOST nothing is redirected', () => {
  assert.equal(canonicalRedirect('https://my-riffs.pages.dev/', undefined), null);
  assert.equal(canonicalRedirect('https://my-riffs.pages.dev/', '  '), null);
});

test('other hostnames go to the canonical host, keeping path and query', () => {
  assert.equal(canonicalRedirect('https://my-riffs.pages.dev/timeline?tag=chords', 'riffs.example.com'), 'https://riffs.example.com/timeline?tag=chords');
  assert.equal(canonicalRedirect('https://abc123.my-riffs.pages.dev/api/metadata', 'riffs.example.com'), 'https://riffs.example.com/api/metadata');
  assert.equal(canonicalRedirect('http://my-riffs.pages.dev/', 'riffs.example.com'), 'https://riffs.example.com/');
});

test('the canonical host itself and local development are served as they are', () => {
  assert.equal(canonicalRedirect('https://riffs.example.com/api/auth', 'riffs.example.com'), null);
  assert.equal(canonicalRedirect('https://RIFFS.example.com/', 'riffs.example.com'), null);
  assert.equal(canonicalRedirect('http://localhost:8788/', 'riffs.example.com'), null);
  assert.equal(canonicalRedirect('http://127.0.0.1:8788/', 'riffs.example.com'), null);
});

test('a value pasted with a scheme or path still works', () => {
  assert.equal(canonicalRedirect('https://my-riffs.pages.dev/x', 'https://Riffs.example.com/'), 'https://riffs.example.com/x');
});
