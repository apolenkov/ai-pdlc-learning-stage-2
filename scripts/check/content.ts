// Offline checks of the kit: baseline contract, facts shared by the step documents, local links.

import { dirname, join, normalize, sep } from 'node:path';
import { BASELINE_NAMES, contractProblems, NUMBER_WORDS, plainInput, RESET_SCENARIOS, resetValues, SPEC } from './contract.ts';
import { decode, flat, headingSlugs, links, scenarioRows } from './markdown.ts';
import type { Repo, Report } from './types.ts';

export const add = (report: Report, check: string, problems: string[]) =>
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
  const scenarios = names.join('|') === BASELINE_NAMES.join('|') ? [] : [`${SPEC}: scenarios ${JSON.stringify(names)}, expected ${JSON.stringify(BASELINE_NAMES)}`];
  for (const row of rows) if (!plainInput(row.input)) scenarios.push(`${SPEC}: «${row.name}» input is not «amount ₽; rate%; N месяцев»`);
  add(report, 'baseline-scenarios', scenarios);
  add(report, 'payments', contractProblems(rows).map((p) => `${SPEC}: ${p}`));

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

  // The learner documents are read one at a time (the PR template is pasted into GitLab, ai/request.md into
  // an agent), so they repeat the facts on purpose. These checks keep the copies equal.
  const reset = resetValues(rows);
  const resetFiles = ['README.md', 'request-and-answers.md', 'examples/clear-calculation-result.md', 'review/request.md', '.github/pull_request_template.md', 'ai/request.md'];
  const resetProblems = resetFiles.flatMap((f) => reset.filter((v) => !has(f, v)).map((v) => `${f}: reset value «${v}» is missing`));
  for (const [name] of RESET_SCENARIOS) if (!has('README.md', name)) resetProblems.push(`README.md: reset scenario «${name}» is not named`);
  add(report, 'reset-values', resetProblems);

  const repeat = 'Повторный сброс не меняет состояние, не запускает расчёт и не показывает ошибку';
  const repeatFiles = ['README.md', 'AGENTS.md', 'review/request.md', '.github/pull_request_template.md', 'ai/request.md'];
  add(report, 'repeat-reset', repeatFiles.filter((f) => !has(f, repeat)).map((f) => `${f}: «${repeat}» is missing`));

  // Scenario counts the documents promise: baseline, then step 1, then step 2.
  const step1 = BASELINE_NAMES.length + 1;
  const step2 = step1 + RESET_SCENARIOS.length;
  const word = (n: number) => NUMBER_WORDS[n] ?? String(n);
  const counts: [string, string][] = [
    ['README.md', `${word(BASELINE_NAMES.length)} исходных сценария`],
    ['README.md', `${word(step1)} сценариев шага 1`],
    ['transfer.md', `ровно ${word(step1)} сценариев`],
    ...['review/request.md', '.github/pull_request_template.md'].map((f): [string, string] => [f, `${word(step1)} сценариев шага 1`]),
    ['review/request.md', `${word(RESET_SCENARIOS.length)} новых сценария`],
    ['AGENTS.md', `${word(RESET_SCENARIOS.length)} сценария сброса`],
    ...['README.md', 'review/request.md', '.github/pull_request_template.md', 'ai/request.md'].map(
      (f): [string, string] => [f, `${word(step2)} сценариев`],
    ),
  ];
  // Each document must keep its phrase with the number at least once; a number changed in every copy removes it.
  const countProblems = counts.filter(([f, p]) => !has(f, p)).map(([f, p]) => `${f}: «${p}» is missing`);
  add(report, 'scenario-counts', countProblems);

  // Only the product owner approves; automation and AI do not replace a human review.
  const approval = /одобрени[ея] не заменя|не заменяет человеческое одобрение/i;
  add(report, 'human-approval', ['README.md', 'AGENTS.md', 'review/request.md', 'ai/request.md'].filter((f) => !approval.test(flat(repo.read(f)))).map((f) => `${f}: the rule that automation does not replace approval is missing`));

  // Step labels of the old route (R1–R4) were replaced by «шаг N»; they must not come back into the documents.
  const oldLabel = /(?<![\p{L}\d])R[1-4](?![\p{L}\d])/gu;
  add(report, 'old-step-labels', authoredMarkdown(repo).flatMap((file) =>
    [...new Set(repo.read(file).match(oldLabel))].map((label) => `${file}: the old step label «${label}», write «шаг N»`),
  ));

  const exists = (path: string) => repo.files.includes(path) || repo.files.some((f) => f.startsWith(`${path}/`));
  const local: string[] = [];
  for (const file of authoredMarkdown(repo)) {
    for (const target of links(repo.read(file))) {
      if (/^[a-z][a-z\d+.-]*:/i.test(target)) continue;
      const [rawPath = '', rawAnchor] = target.split('#');
      const path = decode(rawPath);
      const anchor = rawAnchor === undefined ? undefined : decode(rawAnchor);
      if (path === undefined || anchor === undefined && rawAnchor !== undefined) {
        local.push(`${file}: ${target} has a malformed %-escape`);
        continue;
      }
      const resolved = path ? normalize(join(dirname(file), path)).split(sep).join('/') : file;
      if (resolved.startsWith('..') || !exists(resolved)) local.push(`${file}: ${target} → ${resolved} does not exist`);
      else if (anchor && resolved.endsWith('.md') && !headingSlugs(repo.read(resolved)).has(anchor))
        local.push(`${file}: ${target} → no heading #${anchor} in ${resolved}`);
    }
  }
  add(report, 'local-links', local);
  return report;
}
