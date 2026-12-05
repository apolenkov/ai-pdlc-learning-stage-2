// Maintainer checks for the late-start kit of course step 2 (ai-pdlc-learning-stage-2).
// The kit is Markdown only and learners never run this. There are no dependencies and no
// package.json: Node.js 26 runs TypeScript directly by stripping the types.
//
//   node scripts/check.ts            baseline contract, facts shared by the step documents, local links
//   node scripts/check.ts --online   also the course pages, the step 1 reference branches, links to other steps

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';

export interface Row {
  name: string;
  input: string;
  expected: string;
}

export interface Repo {
  files: string[];
  read(path: string): string;
}

/** Check name → problems found. An empty list means the check passed. */
export type Report = Map<string, string[]>;

export const SPEC = 'specification.md';
const TABLE_HEADER = '| Сценарий | Вход | Ожидаемый результат |';

/** The scenarios a late starter receives on `main`, in order. Step 1 adds one, step 2 adds three reset scenarios. */
export const BASELINE_NAMES = ['Обычная ставка', 'Нулевая ставка', 'Недопустимая сумма', 'Недопустимый срок'];
const STEP1_ADDS = 1;
const STEP2_ADDS = 3;
const NUMBER_WORDS: Record<number, string> = { 3: 'три', 4: 'четыре', 5: 'пять', 8: 'восемь' };

/** Collapses every kind of whitespace (including no-break spaces in amounts) and drops inline-code backticks. */
export const flat = (text: string): string => text.replace(/`/g, '').replace(/\s+/g, ' ').trim();

// ---------- Markdown ----------

/** Lines of the document with fenced code blanked, so commands and placeholders are not read as prose. */
function outsideFences(md: string): string[] {
  let fenced = false;
  return md.split('\n').map((line) => {
    if (/^\s*(```|~~~)/.test(line)) {
      fenced = !fenced;
      return '';
    }
    return fenced ? '' : line;
  });
}

/** Targets of inline links and autolinks outside code. */
export function links(md: string): string[] {
  const text = outsideFences(md)
    .map((line) => line.replace(/`[^`]*`/g, ''))
    .join('\n');
  const inline = [...text.matchAll(/\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g)].map((m) => m[1]);
  const auto = [...text.matchAll(/<(https?:\/\/[^>\s]+)>/g)].map((m) => m[1]);
  return [...inline, ...auto];
}

/** GitHub heading anchor: lower case, punctuation removed, each space becomes a hyphen. */
export function githubSlug(heading: string): string {
  return heading
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, '')
    .replace(/ /g, '-');
}

export function headingSlugs(md: string): Set<string> {
  const seen = new Map<string, number>();
  const slugs = new Set<string>();
  for (const line of outsideFences(md)) {
    const m = /^#{1,6}\s+(.+?)\s*#*\s*$/.exec(line);
    if (!m) continue;
    const base = githubSlug(m[1]);
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    slugs.add(n === 0 ? base : `${base}-${n}`);
  }
  return slugs;
}

/** Rows of the scenario table; an empty list when the table is missing. */
export function scenarioRows(md: string): Row[] {
  const lines = md.split('\n');
  const start = lines.findIndex((line) => flat(line) === TABLE_HEADER);
  if (start < 0) return [];
  const rows: Row[] = [];
  for (const line of lines.slice(start + 2)) {
    if (!line.startsWith('|')) break;
    const [name, input, expected] = line.split('|').slice(1, -1).map(flat);
    rows.push({ name, input, expected });
  }
  return rows;
}

// ---------- Contract arithmetic ----------

const num = (text: string): number => Number(text.replace(/[^\d,.-]/g, '').replace(',', '.'));

/** Monthly annuity payment rounded to a rouble; a zero rate divides the amount evenly. */
export function annuityPayment(amount: number, yearlyRatePct: number, months: number): number {
  if (yearlyRatePct === 0) return Math.round(amount / months);
  const r = yearlyRatePct / 100 / 12;
  return Math.round((amount * r) / (1 - (1 + r) ** -months));
}

/** Rows whose expected payment differs from the formula. Rows without a payment are skipped. */
export function wrongPayments(rows: Row[]): string[] {
  const problems: string[] = [];
  for (const row of rows) {
    const paid = /платёж ([\d\s]+) ₽$/.exec(row.expected);
    const parts = row.input.split(';');
    if (!paid || parts.length !== 3) continue;
    const [amount, rate, months] = parts.map(num);
    const want = annuityPayment(amount, rate, months);
    if (num(paid[1]) !== want) problems.push(`«${row.name}»: ${row.expected}, by the formula ${want} ₽`);
  }
  return problems;
}

/** Reset values = inputs of the first baseline scenario; the month word is cut to its stem for any case form. */
export function resetValues(rows: Row[]): string[] {
  const first = rows.find((row) => row.name === BASELINE_NAMES[0]);
  if (!first) return [];
  return first.input.split(';').map((part) => flat(part).replace(/месяц\p{L}*$/u, 'месяц'));
}

// ---------- Offline checks ----------

const add = (report: Report, check: string, problems: string[]) =>
  report.set(check, [...(report.get(check) ?? []), ...problems]);

/** Authored Markdown: generated OpenSpec skills are excluded (see .gitattributes). */
export const authoredMarkdown = (repo: Repo) =>
  repo.files.filter((f) => f.endsWith('.md') && !f.startsWith('.agents/skills/'));

export function checkContent(repo: Repo): Report {
  const report: Report = new Map();
  const spec = repo.read(SPEC);
  const rows = scenarioRows(spec);
  const has = (file: string, phrase: string) => flat(repo.read(file)).toLowerCase().includes(flat(phrase).toLowerCase());

  const names = rows.map((row) => row.name);
  add(report, 'baseline-scenarios', names.join('|') === BASELINE_NAMES.join('|') ? [] : [`${SPEC}: scenarios ${JSON.stringify(names)}, expected ${JSON.stringify(BASELINE_NAMES)}`]);
  add(report, 'payments', wrongPayments(rows).map((p) => `${SPEC}: ${p}`));

  // main is the starting point of the exercise: the open question is still open and nothing of steps 1–2 is in.
  const baseline: string[] = [];
  const open = spec.split(/^## Открытые вопросы$/m)[1] ?? '';
  if (!/предыдущим успешным результатом/.test(open)) baseline.push(`${SPEC}: the open question about the previous result is missing`);
  if (/сброс/i.test(spec)) baseline.push(`${SPEC}: contains the reset that learners add in step 2`);
  if (/очищается/.test(spec)) baseline.push(`${SPEC}: contains the step 1 rule that learners add`);
  if (repo.files.some((f) => f.startsWith('intents/'))) baseline.push('intents/: learner work is committed to the kit');
  const transfer = repo.read('transfer.md');
  if (!transfer.includes('<40 символов из git rev-parse origin/main>') || /\b[0-9a-f]{40}\b/.test(transfer))
    baseline.push('transfer.md: the baseline SHA must stay a placeholder for the learner');
  add(report, 'baseline-state', baseline);

  const reset = resetValues(rows);
  const resetFiles = ['README.md', 'request-and-answers.md', 'examples/clear-calculation-result.md', 'review/request.md', '.github/pull_request_template.md', 'ai/request.md'];
  add(report, 'reset-values', resetFiles.flatMap((f) => reset.filter((v) => !has(f, v)).map((v) => `${f}: reset value «${v}» is missing`)));

  const repeat = 'Повторный сброс не меняет состояние, не запускает расчёт и не показывает ошибку';
  const repeatFiles = ['README.md', 'AGENTS.md', 'review/request.md', '.github/pull_request_template.md', 'ai/request.md'];
  add(report, 'repeat-reset', repeatFiles.filter((f) => !has(f, repeat)).map((f) => `${f}: «${repeat}» is missing`));

  // Scenario counts the documents promise: baseline → step 1 → step 2.
  const step1 = BASELINE_NAMES.length + STEP1_ADDS;
  const step2 = step1 + STEP2_ADDS;
  const word = (n: number) => NUMBER_WORDS[n] ?? String(n);
  const counts: [string, string][] = [
    ['README.md', `${word(BASELINE_NAMES.length)} исходных сценария`],
    ['README.md', `${word(step1)} сценариев шага 1`],
    ['transfer.md', `ровно ${word(step1)} сценариев`],
    ['AGENTS.md', `${word(STEP2_ADDS)} сценария сброса`],
    ...['README.md', 'review/request.md', '.github/pull_request_template.md', 'ai/request.md'].map(
      (f): [string, string] => [f, `${word(step2)} сценариев`],
    ),
  ];
  add(report, 'scenario-counts', counts.filter(([f, p]) => !has(f, p)).map(([f, p]) => `${f}: «${p}» is missing`));

  // Only the product owner approves; automation and AI do not replace a human review.
  const approval = /одобрени[ея] не заменя|не заменяет человеческое одобрение/i;
  add(report, 'human-approval', ['README.md', 'AGENTS.md', 'review/request.md', 'ai/request.md'].filter((f) => !approval.test(flat(repo.read(f)))).map((f) => `${f}: the rule that automation does not replace approval is missing`));

  const exists = (path: string) => repo.files.includes(path) || repo.files.some((f) => f.startsWith(`${path}/`));
  const local: string[] = [];
  for (const file of authoredMarkdown(repo)) {
    for (const target of links(repo.read(file))) {
      if (/^[a-z][a-z\d+.-]*:/i.test(target)) continue;
      const [path, anchor] = target.split('#');
      const resolved = path ? normalize(join(dirname(file), decodeURIComponent(path))) : file;
      if (resolved.startsWith('..') || !exists(resolved)) local.push(`${file}: ${target} → ${resolved} does not exist`);
      else if (anchor && resolved.endsWith('.md') && !headingSlugs(repo.read(resolved)).has(decodeURIComponent(anchor)))
        local.push(`${file}: ${target} → no heading #${anchor} in ${resolved}`);
    }
  }
  add(report, 'local-links', local);
  return report;
}

// ---------- Step 1 reference branches ----------

/**
 * The compared reference of step 2 lives in the step 1 repository: base = solved step 1, head = solved step 2.
 * Both must keep the baseline rows of this kit verbatim and add exactly the scenarios this kit promises.
 */
export function checkReference(baseline: Row[], reset: string[], step1Md: string, step2Md: string): string[] {
  const problems: string[] = [];
  const step1 = scenarioRows(step1Md);
  const step2 = scenarioRows(step2Md);
  const same = (a: Row[], b: Row[]) => JSON.stringify(a) === JSON.stringify(b);
  if (step1.length !== baseline.length + STEP1_ADDS) problems.push(`step 1 reference: ${step1.length} scenarios, expected ${baseline.length + STEP1_ADDS}`);
  if (!same(step1.slice(0, baseline.length), baseline)) problems.push('step 1 reference: the baseline scenarios differ from specification.md on main');
  if (step2.length !== step1.length + STEP2_ADDS) problems.push(`step 2 reference: ${step2.length} scenarios, expected ${step1.length + STEP2_ADDS}`);
  if (!same(step2.slice(0, step1.length), step1)) problems.push('step 2 reference: the step 1 scenarios changed');
  for (const row of step2.slice(step1.length)) {
    if (!/сброс/i.test(row.name)) problems.push(`step 2 reference: «${row.name}» is not a reset scenario`);
    const missing = reset.filter((v) => !row.expected.includes(v));
    if (missing.length) problems.push(`step 2 reference: «${row.name}» lacks reset values ${missing.join(', ')}`);
  }
  if (step2.at(-1)?.name !== 'Повторный сброс') problems.push('step 2 reference: the last scenario must be «Повторный сброс»');
  const rule = flat(step2Md).split('. ').find((s) => s.includes('«Сбросить»')) ?? '';
  if (!reset.every((v) => rule.includes(v))) problems.push('step 2 reference: the reset rule does not name all initial values');
  if (!/не запускает расчёт/.test(flat(step2Md))) problems.push('step 2 reference: the rule that reset does not calculate is missing');
  problems.push(...wrongPayments(step2).map((p) => `step 2 reference: ${p}`));
  for (const [label, md] of [['step 1', step1Md], ['step 2', step2Md]]) {
    if (!md.includes('Для данного упражнения открытых вопросов нет')) problems.push(`${label} reference: the open question is not closed`);
  }
  return problems;
}

// ---------- Online ----------

async function get(url: string): Promise<{ status: number; body: string }> {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(20_000) });
      const body = await res.text();
      if ((res.status === 429 || res.status >= 500) && attempt < 3) throw new Error(`HTTP ${res.status}`);
      return { status: res.status, body };
    } catch (error) {
      if (attempt >= 3) return { status: 0, body: String(error) };
      await new Promise((r) => setTimeout(r, 2_000 * attempt));
    }
  }
}

const remoteHeads = (repoUrl: string, branches: string[]): string[] =>
  execFileSync('git', ['ls-remote', '--heads', repoUrl, ...branches.map((b) => `refs/heads/${b}`)], { encoding: 'utf8' })
    .split('\n')
    .filter(Boolean)
    .map((line) => line.split('\trefs/heads/')[1]);

// Compare and blob links are checked by branch and raw file; other GitHub pages (Actions, Security) need a
// login or a merged workflow, so for them the repository is checked.
const GITHUB = /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:\/(compare|blob)\/(.+)|\/.*)?$/;

async function checkUrl(url: string): Promise<string | undefined> {
  const gh = GITHUB.exec(url.split('#')[0]);
  if (gh) {
    const [, owner, name, kind, rest] = gh;
    const repoUrl = `https://github.com/${owner}/${name}.git`;
    if (kind === 'compare') {
      const branches = rest.split('...');
      const found = remoteHeads(repoUrl, branches);
      const missing = branches.filter((b) => !found.includes(b));
      return missing.length ? `${url}: branches ${missing.join(', ')} do not exist` : undefined;
    }
    if (kind === 'blob') {
      const { status } = await get(`https://raw.githubusercontent.com/${owner}/${name}/${rest}`);
      return status === 200 ? undefined : `${url}: HTTP ${status}`;
    }
    execFileSync('git', ['ls-remote', '--exit-code', repoUrl, 'HEAD'], { stdio: 'ignore' });
    return undefined;
  }
  const [page, fragment] = url.split('#');
  let { status, body } = await get(page);
  // Course pages are language stubs that forward by <meta http-equiv="refresh"> and keep the fragment.
  for (let hop = 0, at = page; hop < 3 && status === 200; hop++) {
    const next = /<meta\s+http-equiv=["']refresh["']\s+content=["']\d+;\s*url=([^"']+)["']/i.exec(body)?.[1];
    if (!next) break;
    at = new URL(next, at).href;
    ({ status, body } = await get(at));
  }
  if (status !== 200) return `${url}: HTTP ${status}`;
  if (fragment && !new RegExp(`id=["']${fragment}["']`).test(body)) return `${url}: no element #${fragment}`;
  return undefined;
}

export async function checkOnline(repo: Repo): Promise<Report> {
  const report: Report = new Map();
  const urls = [...new Set(authoredMarkdown(repo).flatMap((f) => links(repo.read(f))).filter((t) => /^https?:/.test(t)))];
  const results = await Promise.all(urls.map((url) => checkUrl(url).catch((error) => `${url}: ${error.message}`)));
  add(report, 'external-links', results.filter((r): r is string => r !== undefined));

  // Follow the compare link the README shows the learner, so the check and the course point at the same branches.
  const compare = links(repo.read('README.md')).map((u) => GITHUB.exec(u)).find((m) => m?.[3] === 'compare');
  if (!compare) {
    add(report, 'step1-reference', ['README.md: the link to the solved step 2 comparison is missing']);
    return report;
  }
  const [, owner, name, , range] = compare;
  const raw = (branch: string) => `https://raw.githubusercontent.com/${owner}/${name}/refs/heads/${branch}/${SPEC}`;
  const [step1, step2] = await Promise.all(range.split('...').map((b) => get(raw(b))));
  const baseline = scenarioRows(repo.read(SPEC));
  add(
    report,
    'step1-reference',
    step1.status === 200 && step2.status === 200
      ? checkReference(baseline, resetValues(baseline), step1.body, step2.body)
      : [`${owner}/${name} ${range}: HTTP ${step1.status} / ${step2.status}`],
  );
  return report;
}

// ---------- CLI ----------

export function gitRepo(root: string): Repo {
  const files = execFileSync('git', ['ls-files'], { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean);
  return { files, read: (path) => readFileSync(join(root, path), 'utf8') };
}

if (import.meta.main) {
  const repo = gitRepo(join(import.meta.dirname, '..'));
  const report = checkContent(repo);
  if (process.argv.includes('--online')) for (const [k, v] of await checkOnline(repo)) report.set(k, v);
  let failed = 0;
  for (const [check, problems] of report) {
    console.log(`${problems.length ? 'FAIL' : 'ok  '} ${check}`);
    for (const problem of problems) console.log(`     ${problem}`);
    if (problems.length) failed++;
  }
  console.log(failed ? `\n${failed} of ${report.size} checks failed` : `\nall ${report.size} checks passed`);
  process.exitCode = failed ? 1 : 0;
}
