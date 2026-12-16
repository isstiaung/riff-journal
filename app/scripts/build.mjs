// Local release build (APK) with this copy's settings from app/.env.
//   npm run build
// EAS CLI doesn't read .env files, and a local build only sees the shell's environment, so they
// are loaded here first. Only .env is read: never .env.local or other test overrides, so a test
// setup can't end up in a release. Variables already set in the shell win.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const app = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const envFile = path.join(app, '.env');
if (!fs.existsSync(envFile)) {
  console.error('app/.env is missing. Copy app/.env.example to app/.env and fill it in.');
  process.exit(1);
}
process.loadEnvFile(envFile);

const missing = ['EXPO_PUBLIC_API_URL', 'EXPO_PUBLIC_API_PASSWORD', 'EAS_PROJECT_ID'].filter((k) => !process.env[k]?.trim());
if (missing.length) {
  console.error(`Set ${missing.join(', ')} in app/.env (see app/.env.example).`);
  process.exit(1);
}

const args = ['eas-cli', 'build', '--platform', 'android', '--profile', 'preview', '--local', ...process.argv.slice(2)];
const result = spawnSync('npx', args, { cwd: app, stdio: 'inherit', env: process.env });
process.exit(result.status ?? 1);
