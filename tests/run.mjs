// Runs the unit tests for the pure logic (state machines, streaks, calendar, reminder plan).
//   node tests/run.mjs
// Each *.test.ts is bundled with esbuild (from web/node_modules) so TypeScript and extensionless
// imports work, then run with Node's built-in test runner. Nothing here may import React Native.
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.join(here, '..', 'web', 'package.json'));
const esbuild = require('esbuild');
const out = path.join(here, '.build');
fs.rmSync(out, { recursive: true, force: true });

const entries = fs.readdirSync(here).filter((f) => f.endsWith('.test.ts')).map((f) => path.join(here, f));
await esbuild.build({ entryPoints: entries, bundle: true, platform: 'node', format: 'esm', outdir: out, outExtension: { '.js': '.mjs' }, logLevel: 'error' });
const files = fs.readdirSync(out).map((f) => path.join(out, f));
const result = spawnSync(process.execPath, ['--test', ...files], { stdio: 'inherit', env: { ...process.env, TZ: process.env.TZ || 'America/Los_Angeles' } });
process.exit(result.status ?? 1);
