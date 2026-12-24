// Deploys and releases go out from main exactly as it is on GitHub: never from another branch,
// uncommitted changes, or commits that haven't been through a pull request.
// Used by web/deploy.mjs and app/scripts/build.mjs.
import { spawnSync } from 'node:child_process';

/** What stops this checkout from being deployed or released, or null. Pure, so it is unit-tested. */
export function releaseProblem({ branch, dirty, head, remote }) {
  if (branch !== 'main') {
    return `This folder is on "${branch}", not main. Merge your pull request, then: git switch main && git pull`;
  }
  if (dirty) return 'There are uncommitted changes or untracked files. Put them through a pull request, or stash them.';
  if (!remote) return "Couldn't read main from origin to compare. Check your connection and that the remote is called origin.";
  if (head !== remote) return "main here isn't the same as main on origin. Run git pull, or merge your pull request first.";
  return null;
}

/** Exits with a message unless `cwd` is a clean checkout of origin's main. */
export function assertReleasable(cwd, what) {
  const git = (...args) => spawnSync('git', args, { cwd, encoding: 'utf8' });
  const out = (r) => (r.status === 0 ? r.stdout.trim() : '');
  if (out(git('rev-parse', '--is-inside-work-tree')) !== 'true') {
    console.log(`Not a git checkout, so ${what} can't be compared with main. Carrying on.`);
    return;
  }
  const fetched = git('fetch', '--quiet', 'origin', 'main').status === 0;
  const problem = releaseProblem({
    branch: out(git('rev-parse', '--abbrev-ref', 'HEAD')),
    dirty: out(git('status', '--porcelain')) !== '',
    head: out(git('rev-parse', 'HEAD')),
    remote: fetched ? out(git('rev-parse', 'origin/main')) : '',
  });
  if (problem) {
    console.error(`\n✗ ${what} only runs from main as it is on origin.\n  ${problem}`);
    process.exit(1);
  }
}
