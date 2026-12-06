// The solved step 1 and step 2 branches in the step 1 repository, compared with this kit.

import { contractProblems, RESET_SCENARIOS, STEP1_NAME } from './contract.ts';
import { flat, scenarioRows, TABLE_HEADER } from './markdown.ts';
import type { Row } from './types.ts';

/**
 * The compared reference of step 2 lives in the step 1 repository: base = solved step 1, head = solved step 2.
 * Both must keep the baseline rows of this kit verbatim and add exactly the scenarios this kit promises.
 */
export function checkReference(baseline: Row[], reset: string[], step1Md: string, step2Md: string): string[] {
  const problems: string[] = [];
  const step1 = scenarioRows(step1Md);
  const step2 = scenarioRows(step2Md);
  const same = (a: Row[], b: Row[]) => JSON.stringify(a) === JSON.stringify(b);

  if (!same(step1.slice(0, baseline.length), baseline)) problems.push('step 1 reference: the baseline scenarios differ from specification.md on main');
  const added = step1.slice(baseline.length);
  if (added.length !== 1 || added[0].name !== STEP1_NAME) problems.push(`step 1 reference: expected one added scenario «${STEP1_NAME}», got ${JSON.stringify(added.map((r) => r.name))}`);
  else if (!added[0].expected.includes('«—»') || !/ошибк/i.test(added[0].expected)) problems.push(`step 1 reference: «${STEP1_NAME}» must end with an error and «—»`);

  if (!same(step2.slice(0, step1.length), step1)) problems.push('step 2 reference: the step 1 scenarios changed');
  const resets = step2.slice(step1.length);
  const wanted = RESET_SCENARIOS.map(([name]) => name);
  if (JSON.stringify(resets.map((r) => r.name)) !== JSON.stringify(wanted))
    problems.push(`step 2 reference: reset scenarios ${JSON.stringify(resets.map((r) => r.name))}, expected ${JSON.stringify(wanted)}`);
  for (const [i, row] of resets.entries()) {
    const precondition = RESET_SCENARIOS[i]?.[1];
    if (precondition && !(precondition.test(row.input) && row.input.includes('«Сбросить»')))
      problems.push(`step 2 reference: «${row.name}» input lacks its precondition or the «Сбросить» action`);
    const missing = reset.filter((v) => !row.expected.includes(v));
    if (missing.length) problems.push(`step 2 reference: «${row.name}» lacks reset values ${missing.join(', ')}`);
    if (!row.expected.includes('«—»')) problems.push(`step 2 reference: «${row.name}» does not clear the result to «—»`);
    if (!/ошибок нет|ошибка очищена/.test(row.expected)) problems.push(`step 2 reference: «${row.name}» leaves an error on screen`);
    if (!/расч[её]т не выполняется/.test(row.expected)) problems.push(`step 2 reference: «${row.name}» does not rule out a calculation`);
  }
  // The reset rule is a sentence of the prose above the scenario table, not a row that also names «Сбросить».
  const lines = step2Md.split('\n');
  const tableAt = lines.findIndex((line) => flat(line) === TABLE_HEADER);
  const rules = flat(lines.slice(0, tableAt < 0 ? lines.length : tableAt).join('\n'));
  const named = rules.split('. ').some((s) => s.includes('«Сбросить»') && reset.every((v) => s.includes(v)));
  if (!named) problems.push('step 2 reference: the reset rule does not name all initial values');
  if (!/не запускает расчёт/.test(flat(step2Md))) problems.push('step 2 reference: the rule that reset does not calculate is missing');
  problems.push(...contractProblems(step2).map((p) => `step 2 reference: ${p}`));
  for (const [label, md] of [['step 1', step1Md], ['step 2', step2Md]]) {
    if (!md.includes('Для данного упражнения открытых вопросов нет')) problems.push(`${label} reference: the open question is not closed`);
  }
  return problems;
}
