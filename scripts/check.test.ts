import assert from 'node:assert/strict';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import {
  type Repo,
  annuityPayment,
  checkContent,
  checkReference,
  gitRepo,
  githubSlug,
  headingSlugs,
  links,
  resetValues,
  scenarioRows,
  SPEC,
} from './check.ts';

const repo = gitRepo(join(import.meta.dirname, '..'));

/** The kit with some files replaced, as a learner or a careless edit could leave it. */
function changed(edits: Record<string, (text: string) => string>, added: Record<string, string> = {}): Repo {
  return {
    files: [...repo.files, ...Object.keys(added)],
    read: (path) => added[path] ?? (edits[path] ?? ((text: string) => text))(repo.read(path)),
  };
}

const failing = (r: Repo) => [...checkContent(r)].filter(([, problems]) => problems.length).map(([check]) => check);

const row = (name: string, input: string, expected: string) => `| ${name} | ${input} | ${expected} |`;
const table = (rows: string[]) => ['| Сценарий | Вход | Ожидаемый результат |', '| --- | --- | --- |', ...rows].join('\n');

describe('markdown helpers', () => {
  it('builds GitHub anchors from Cyrillic headings with punctuation', () => {
    assert.equal(githubSlug('Через терминал · точные команды и восстановление'), 'через-терминал--точные-команды-и-восстановление');
    assert.equal(githubSlug('Шаг 2. Проверяем и согласуем: поздний старт'), 'шаг-2-проверяем-и-согласуем-поздний-старт');
  });

  it('numbers repeated headings like GitHub', () => {
    assert.deepEqual([...headingSlugs('## A\n## A\n```\n## not a heading\n```')], ['a', 'a-1']);
  });

  it('reads links in prose but not in code', () => {
    const md = 'See [a](a.md) and <https://x.test/p>.\n`[b](b.md)`\n```\n[c](c.md)\n```';
    assert.deepEqual(links(md), ['a.md', 'https://x.test/p']);
  });
});

describe('contract arithmetic', () => {
  it('matches the payments of the baseline', () => {
    assert.equal(annuityPayment(3_000_000, 16, 240), 41_738);
    assert.equal(annuityPayment(120_000, 0, 12), 10_000);
  });

  it('takes the reset values from the first baseline scenario', () => {
    assert.deepEqual(resetValues(scenarioRows(repo.read(SPEC))), ['3 000 000 ₽', '16%', '240 месяц']);
  });
});

describe('checkContent', () => {
  it('passes on the committed kit', () => {
    assert.deepEqual(failing(repo), []);
  });

  it('rejects a baseline with the step 1 solution in it', () => {
    const solved = changed({
      [SPEC]: (s) => s.replace(/(\| Недопустимый срок .*\n)/, '$1| Успешный расчёт, затем ошибка | x | y |\n'),
    });
    assert.deepEqual(failing(solved), ['baseline-scenarios']);
  });

  it('rejects a payment that does not follow the formula', () => {
    assert.deepEqual(failing(changed({ [SPEC]: (s) => s.replace('41 738 ₽', '41 739 ₽') })), ['payments']);
  });

  it('rejects learner work committed to the kit', () => {
    assert.deepEqual(failing(changed({}, { 'intents/clear-calculation-result.md': '# Замысел' })), ['baseline-state']);
  });

  it('rejects a document that names other reset values', () => {
    assert.deepEqual(failing(changed({ 'ai/request.md': (s) => s.replace(/240\s+месяцев/, '120 месяцев') })), ['reset-values']);
  });

  it('rejects a document that promises another number of scenarios', () => {
    assert.deepEqual(failing(changed({ 'review/request.md': (s) => s.replaceAll('восемь сценариев', 'семь сценариев') })), ['scenario-counts']);
  });

  it('rejects a lost rule on human approval', () => {
    assert.deepEqual(failing(changed({ 'AGENTS.md': (s) => s.replace('ИИ и автоматическая проверка одобрение не заменяют', '') })), ['human-approval']);
  });

  it('rejects a broken file link and a broken anchor', () => {
    const broken = changed({
      'README.md': (s) => s.replace('(transfer.md)', '(transfers.md)'),
      'review/request.md': (s) => s.replace('#дальше-по-курсу', '#дальше'),
    });
    const problems = checkContent(broken).get('local-links') ?? [];
    assert.equal(problems.length, 2);
    assert.match(problems[0], /transfers\.md does not exist/);
    assert.match(problems[1], /no heading #дальше/);
  });
});

describe('checkReference', () => {
  const baseline = scenarioRows(repo.read(SPEC));
  const reset = resetValues(baseline);
  const base = baseline.map((r) => row(r.name, r.input, r.expected));
  const step1Row = row('Успешный расчёт, затем ошибка', '120 000 ₽; 0%; 12 месяцев, затем 1,5 месяца', 'Ошибка у поля срока и «—»');
  const state = 'Сумма 3 000 000 ₽, ставка 16%, срок 240 месяцев; ошибок нет, результат «—»';
  const resets = ['Сброс после успешного расчёта', 'Сброс после ошибки', 'Повторный сброс'].map((n) => row(n, 'Нажать «Сбросить»', state));
  const closed = '\n\nДля данного упражнения открытых вопросов нет.';
  const rule = 'Действие «Сбросить» возвращает сумму к 3 000 000 ₽, ставку к 16%, срок к 240 месяцам. Сброс не запускает расчёт автоматически.\n\n';
  const step1 = table([...base, step1Row]) + closed;
  const step2 = rule + table([...base, step1Row, ...resets]) + closed;

  it('accepts references that extend the baseline 4 → 5 → 8', () => {
    assert.deepEqual(checkReference(baseline, reset, step1, step2), []);
  });

  it('rejects a step 2 reference without the repeated reset', () => {
    const problems = checkReference(baseline, reset, step1, rule + table([...base, step1Row, ...resets.slice(0, 2)]) + closed);
    assert.ok(problems.some((p) => p.includes('7 scenarios, expected 8')));
    assert.ok(problems.some((p) => p.includes('«Повторный сброс»')));
  });

  it('rejects a reference whose baseline drifted from main', () => {
    const drifted = step1.replace('41 738 ₽', '41 700 ₽');
    assert.ok(checkReference(baseline, reset, drifted, step2).some((p) => p.includes('baseline scenarios differ')));
  });
});
