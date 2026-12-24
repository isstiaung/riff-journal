// npm run deploy: build, then deploy to your own Cloudflare Pages project.
// The project's name is also its address (<name>.pages.dev), so it is not kept in the repo:
// put it in web/.env (gitignored) as PAGES_PROJECT=my-riffs, or set PAGES_PROJECT in the shell.
// It only deploys main as it is on origin (tools/release-guard.mjs).
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertReleasable } from '../tools/release-guard.mjs';

const here = dirname(fileURLToPath(import.meta.url));

function fromEnvFile(key) {
  const file = join(here, '.env');
  if (!existsSync(file)) return undefined;
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
    if (m && m[1] === key) return m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  return undefined;
}

const project = process.env.PAGES_PROJECT || fromEnvFile('PAGES_PROJECT');
if (!project) {
  console.error(
    'Which Pages project? Put its name in web/.env as PAGES_PROJECT=my-riffs (that file is gitignored),\n' +
      'or run PAGES_PROJECT=my-riffs npm run deploy.',
  );
  process.exit(1);
}

assertReleasable(here, 'npm run deploy');

const run = (cmd, args) =>
  execFileSync(cmd, args, { cwd: here, stdio: 'inherit', shell: process.platform === 'win32' });
run('node', ['build.js']);
run('npx', ['wrangler', 'pages', 'deploy', '--project-name', project, '--branch', 'main']);
