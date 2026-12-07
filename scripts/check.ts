// Maintainer checks for the late-start kit of course step 2 (ai-pdlc-learning-stage-2).
// The kit is Markdown only and learners never run this. The check has no dependencies: Node.js 26 runs
// TypeScript directly by stripping the types. scripts/package.json only pins the packages of the tsc type check.
//
//   node scripts/check.ts            baseline contract, facts shared by the step documents, local links
//   node scripts/check.ts --online   also the course pages, the step 1 reference branches, links to other steps
//
// The checks live in scripts/check/: markdown.ts reads documents, contract.ts holds the exercise rules,
// content.ts and reference.ts check offline, online.ts reaches the network through an injectable Net.

import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { checkContent } from './check/content.ts';
import { checkOnline, realNet } from './check/online.ts';
import type { Repo } from './check/types.ts';

export * from './check/content.ts';
export * from './check/contract.ts';
export * from './check/markdown.ts';
export * from './check/online.ts';
export * from './check/reference.ts';
export type * from './check/types.ts';

/** Tracked files of a checkout; outside Git (an unpacked archive) every file but .git and node_modules. */
export function localRepo(root: string): Repo {
  const git = (args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  let files: string[];
  try {
    files = git(['ls-files']).split('\n').filter(Boolean);
  } catch {
    files = readdirSync(root, { recursive: true, withFileTypes: true })
      .filter((d) => d.isFile())
      .map((d) => relative(root, join(d.parentPath, d.name)).split(sep).join('/'))
      .filter((f) => !/(^|\/)(\.git|node_modules)\//.test(f));
  }
  // A clone without origin still lists only tracked files; the online checks then report the missing slug.
  let slug = process.env.GITHUB_REPOSITORY ?? '';
  if (!slug) {
    try {
      slug = /github\.com[/:]([\w.-]+\/[\w.-]+?)(?:\.git)?\s*$/.exec(git(['remote', 'get-url', 'origin']))?.[1] ?? '';
    } catch {
      slug = '';
    }
  }
  // Checkouts with CRLF line ends (Windows) are read as LF, like the files in Git.
  return { slug, files, read: (path) => readFileSync(join(root, path), 'utf8').replace(/\r\n/g, '\n') };
}

if (import.meta.main) {
  const repo = localRepo(join(import.meta.dirname, '..'));
  const report = checkContent(repo);
  if (process.argv.includes('--online')) {
    const online = await checkOnline(repo, realNet);
    for (const [check, problems] of online.report) report.set(check, problems);
    for (const note of online.notes) console.log(`note ${note}`);
  }
  let failed = 0;
  for (const [check, problems] of report) {
    console.log(`${problems.length ? 'FAIL' : 'ok  '} ${check}`);
    for (const problem of problems) console.log(`     ${problem}`);
    if (problems.length) failed++;
  }
  console.log(failed ? `\n${failed} of ${report.size} checks failed` : `\nall ${report.size} checks passed`);
  process.exitCode = failed ? 1 : 0;
}
