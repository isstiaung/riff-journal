// Release APK, built on this machine with Gradle. No Expo account or online build service.
//   npm run build          → app/dist/riff-journal.apk (+ .sha256), only from main as it is on origin
//   npm run build:test     → app/dist/riff-journal-test.apk, from any branch, to try before merging
// Needs: JDK 17+, the Android SDK (ANDROID_HOME) and your signing key in
// ~/.config/riff-journal/keystore.properties (or RIFF_SIGNING). Without the key the APK comes out
// unsigned and won't install (plugins/withReleaseSigning.js).
//
// The APK holds no journal address or password: each person enters theirs on the phone, so one
// public release works for everyone. EXPO_PUBLIC_API_URL / _PASSWORD are blanked here and
// EXPO_NO_DOTENV stops Expo CLI from loading any .env file, and the finished bundle is checked
// for every address and password found in app/.env*. Only ANDROID_PACKAGE is taken from app/.env.
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertReleasable } from '../../tools/release-guard.mjs';

const app = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const fail = (msg) => {
  console.error(`\n✗ ${msg}`);
  process.exit(1);
};
const run = (cmd, args, opts = {}) => {
  console.log(`\n$ ${cmd} ${args.join(' ')}`);
  const r = spawnSync(cmd, args, { stdio: 'inherit', ...opts });
  if (r.status !== 0) fail(`${cmd} failed`);
};
const capture = (cmd, args) => spawnSync(cmd, args, { encoding: 'utf8' });

// A release is built from main only. A test build can come from anywhere, under a name the release
// steps never use.
const testBuild = process.argv.includes('--test');
if (!testBuild) assertReleasable(app, 'npm run build');
const apkName = testBuild ? 'riff-journal-test.apk' : 'riff-journal.apk';

// 1. Settings: only ANDROID_PACKAGE from app/.env; never a journal address or password.
const parseEnv = (file) => {
  const out = {};
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (m && !line.trim().startsWith('#')) out[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  return out;
};
const envFiles = fs.readdirSync(app).filter((f) => /^\.env(\..+)?$/.test(f) && f !== '.env.example');
const dotenv = envFiles.map((f) => parseEnv(path.join(app, f)));
const mainEnv = fs.existsSync(path.join(app, '.env')) ? parseEnv(path.join(app, '.env')) : {};
const env = {
  ...process.env,
  ...(mainEnv.ANDROID_PACKAGE ? { ANDROID_PACKAGE: mainEnv.ANDROID_PACKAGE } : {}),
  EXPO_PUBLIC_API_URL: '',
  EXPO_PUBLIC_API_PASSWORD: '',
  EXPO_NO_DOTENV: '1',
  NODE_ENV: 'production',
};
// Values that must never be in a release: every journal address and password on this machine.
const secrets = dotenv
  .flatMap((e) => [e.EXPO_PUBLIC_API_URL, e.EXPO_PUBLIC_API_PASSWORD])
  .concat([process.env.EXPO_PUBLIC_API_URL, process.env.EXPO_PUBLIC_API_PASSWORD])
  .filter((v) => typeof v === 'string' && v.replace(/\/+$/, '').length >= 6)
  .map((v) => v.replace(/\/+$/, ''));

const signing = process.env.RIFF_SIGNING || path.join(os.homedir(), '.config/riff-journal/keystore.properties');
if (!fs.existsSync(signing)) console.warn(`\n! No signing key at ${signing}: the APK will be UNSIGNED and won't install.`);

// 2. Generate android/ from app.json + plugins, then build.
run('npx', ['expo', 'prebuild', '--platform', 'android', '--clean', '--no-install'], { cwd: app, env });
run('./gradlew', [':app:assembleRelease'], { cwd: path.join(app, 'android'), env });

// 3. Copy it to a fixed name.
const built = path.join(app, 'android/app/build/outputs/apk/release');
const apkIn = ['app-release.apk', 'app-release-unsigned.apk'].map((f) => path.join(built, f)).find((f) => fs.existsSync(f));
if (!apkIn) fail(`No APK in ${built}`);
const dist = path.join(app, 'dist');
fs.mkdirSync(dist, { recursive: true });
const apk = path.join(dist, apkName);
fs.copyFileSync(apkIn, apk);
const sha = crypto.createHash('sha256').update(fs.readFileSync(apk)).digest('hex');
fs.writeFileSync(`${apk}.sha256`, `${sha}  ${apkName}\n`);

// 4. Checks: no journal address or password inside; version; signature.
const bundle = spawnSync('unzip', ['-p', apk, 'assets/index.android.bundle'], { maxBuffer: 256 * 1024 * 1024 }).stdout;
if (!bundle || bundle.length === 0) fail('Could not read the JS bundle from the APK.');
const leaked = secrets.filter((v) => bundle.includes(Buffer.from(v)));
if (leaked.length) {
  fs.rmSync(apk);
  fail(`The bundle contains ${leaked.length} journal address/password value(s) from app/.env*: deleted the APK.`);
}
console.log(`\n✓ No journal address or password inside (checked ${secrets.length} value(s) from ${envFiles.join(', ') || 'no .env files'}).`);

const sdk = process.env.ANDROID_HOME || path.join(os.homedir(), 'Library/Android/sdk');
const tools = path.join(sdk, 'build-tools');
const latest = fs.existsSync(tools) ? fs.readdirSync(tools).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).pop() : null;
console.log(`\n✓ Built app/dist/${apkName}${testBuild ? ' (a test build: not for release)' : ''}`);
console.log(`  SHA-256 ${sha}`);
if (latest) {
  const badging = capture(path.join(tools, latest, 'aapt2'), ['dump', 'badging', apk]).stdout || '';
  const pkg = /package: name='([^']+)' versionCode='([^']+)' versionName='([^']+)'/.exec(badging);
  if (pkg) console.log(`  ${pkg[1]} ${pkg[3]} (versionCode ${pkg[2]})`);
  if (badging.includes("application-debuggable")) fail('The APK is debuggable: not a release build.');
  const certs = capture(path.join(tools, latest, 'apksigner'), ['verify', '--print-certs', apk]);
  const cert = /certificate SHA-256 digest: ([0-9a-f]+)/.exec(certs.stdout || '');
  console.log(cert ? `  Signing certificate SHA-256 ${cert[1]}` : '  UNSIGNED: set up your signing key (README, "Build your own APK").');
}
