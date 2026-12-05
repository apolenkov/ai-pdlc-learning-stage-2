// The contract of the exercise: scenario names per step, input format, payment formula, reset values.

import { flat } from './markdown.ts';
import type { Row } from './types.ts';

export const SPEC = 'specification.md';

/** The scenarios a late starter receives on `main`, in order. */
export const BASELINE_NAMES = ['Обычная ставка', 'Нулевая ставка', 'Недопустимая сумма', 'Недопустимый срок'];
/** Step 1 adds this scenario. */
export const STEP1_NAME = 'Успешный расчёт, затем ошибка';
/** Step 2 adds these reset scenarios, each with its own precondition in the input column. */
export const RESET_SCENARIOS: readonly [name: string, precondition: RegExp][] = [
  ['Сброс после успешного расчёта', /рассчитать/i],
  ['Сброс после ошибки', /ошибк/i],
  ['Повторный сброс', /дважды|повторно/i],
];
export const NUMBER_WORDS: Record<number, string> = { 3: 'три', 4: 'четыре', 5: 'пять', 8: 'восемь' };
/** Case forms of the numbers a document may put before «сценари…»: «пять», «пяти», «пятью». */
export const NUMBER_FORMS: Record<number, string[]> = {
  1: ['один', 'одного', 'одному', 'одним', 'одном'],
  2: ['два', 'две', 'двух', 'двум', 'двумя'],
  3: ['три', 'трёх', 'трех', 'трём', 'трем', 'тремя'],
  4: ['четыре', 'четырёх', 'четырех', 'четырём', 'четырем', 'четырьмя'],
  5: ['пять', 'пяти', 'пятью'],
  6: ['шесть', 'шести', 'шестью'],
  7: ['семь', 'семи', 'семью'],
  8: ['восемь', 'восьми', 'восемью'],
  9: ['девять', 'девяти', 'девятью'],
  10: ['десять', 'десяти', 'десятью'],
};

/** The number that digits or a number word in any case stand for; undefined for any other word. */
export function countOf(token: string): number | undefined {
  if (/^\d+$/.test(token)) return Number(token);
  const word = token.toLowerCase();
  const found = Object.entries(NUMBER_FORMS).find(([, forms]) => forms.includes(word));
  return found ? Number(found[0]) : undefined;
}

/** `3 000 000 ₽; 16%; 240 месяцев` → [3000000, 16, 240]; undefined for inputs that are not three plain values. */
export function plainInput(input: string): [amount: number, ratePct: number, months: number] | undefined {
  const m = /^([\d ]+(?:,\d+)?) ₽; ([\d ]+(?:,\d+)?)%; ([\d ]+(?:,\d+)?) месяц\p{L}*$/u.exec(flat(input));
  if (!m) return undefined;
  const value = (text: string) => Number(text.replace(/ /g, '').replace(',', '.'));
  return [value(m[1]), value(m[2]), value(m[3])];
}

/**
 * Monthly annuity payment rounded half up to a rouble, as the specification asks («округляется до целого рубля»);
 * a zero rate divides the amount evenly. Floating point is enough here: the check compares whole roubles.
 */
export function annuityPayment(amount: number, yearlyRatePct: number, months: number): number {
  if (yearlyRatePct === 0) return Math.round(amount / months);
  const r = yearlyRatePct / 100 / 12;
  return Math.round((amount * r) / (1 - (1 + r) ** -months));
}

/**
 * Applies the rules of the specification to rows with plain inputs: a valid input (positive amount,
 * non-negative rate, positive whole months) expects the formula payment, an invalid one expects an error.
 */
export function contractProblems(rows: Row[]): string[] {
  const problems: string[] = [];
  for (const row of rows) {
    const input = plainInput(row.input);
    if (!input) continue;
    const [amount, rate, months] = input;
    const valid = amount > 0 && rate >= 0 && Number.isInteger(months) && months > 0;
    const paid = /платёж ([\d ]+) ₽$/.exec(row.expected);
    if (valid && !paid) problems.push(`«${row.name}»: the input is valid, but no payment is expected`);
    if (!valid && (paid || !/ошибк/i.test(row.expected))) problems.push(`«${row.name}»: the input is invalid, but no error is expected`);
    if (valid && paid) {
      const want = annuityPayment(amount, rate, months);
      if (Number(paid[1].replace(/ /g, '')) !== want) problems.push(`«${row.name}»: ${row.expected}, by the formula ${want} ₽`);
    }
  }
  return problems;
}

/** Reset values = inputs of the first baseline scenario; the month word is cut to its stem for any case form. */
export function resetValues(rows: Row[]): string[] {
  const first = rows.find((row) => row.name === BASELINE_NAMES[0]);
  if (!first) return [];
  return first.input.split(';').map((part) => flat(part).replace(/месяц\p{L}*$/u, 'месяц'));
}
