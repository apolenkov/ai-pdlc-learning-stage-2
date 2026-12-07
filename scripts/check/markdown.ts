// Markdown reading: prose without code, links, GitHub anchors and the scenario table.

import type { Row } from './types.ts';

export const TABLE_HEADER = '| Сценарий | Вход | Ожидаемый результат |';

/** Collapses every kind of whitespace (including no-break spaces in amounts) and drops inline-code backticks. */
export const flat = (text: string): string => text.replace(/`/g, '').replace(/\s+/g, ' ').trim();

export const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** decodeURIComponent that returns undefined for a malformed escape instead of throwing. */
export const decode = (text: string): string | undefined => {
  try {
    return decodeURIComponent(text);
  } catch {
    return undefined;
  }
};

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

/** Targets of inline links, autolinks and reference definitions outside code; footnotes (`[^1]: text`) are not links. */
export function links(md: string): string[] {
  const text = outsideFences(md)
    .map((line) => line.replace(/`[^`]*`/g, ''))
    .join('\n');
  const inline = [...text.matchAll(/\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g)].map((m) => m[1]);
  const auto = [...text.matchAll(/<(https?:\/\/[^>\s]+)>/g)].map((m) => m[1]);
  const defined = [...text.matchAll(/^ {0,3}\[(?!\^)[^\]]+\]:\s*<?([^>\s]+)>?/gm)].map((m) => m[1]);
  return [...inline, ...auto, ...defined];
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
    const [name = '', input = '', expected = ''] = line.split('|').slice(1, -1).map(flat);
    rows.push({ name, input, expected });
  }
  return rows;
}
