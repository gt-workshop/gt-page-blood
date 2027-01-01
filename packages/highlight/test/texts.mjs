// Code to color: a sample for every language, files from here and from node_modules, and random texts made of them.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const text = readFileSync(new URL('samples.txt', import.meta.url), 'utf8');
const parts = text.split(/^=== (\S+)\n/m).slice(1);
/** A sample for each language of Shiki, by its name. */
export const samples = new Map(
  Array.from({ length: parts.length / 2 }, (_, i) => [
    parts[2 * i],
    parts[2 * i + 1],
  ])
);

const ENDINGS = {
  bash: ['sh'],
  bat: ['bat'],
  blood: ['blood'],
  c: ['c', 'h'],
  coffee: ['coffee'],
  cpp: ['cc', 'cpp', 'hpp'],
  csharp: ['cs'],
  css: ['css'],
  flow: ['flow'],
  html: ['html'],
  javascript: ['js', 'mjs', 'cjs'],
  json: ['json', 'gypi'],
  jsonl: ['jsonl'],
  markdown: ['md', 'markdown'],
  nsis: ['nsh', 'nsi'],
  powershell: ['ps1'],
  python: ['py'],
  scss: ['scss'],
  toml: ['toml'],
  tsx: ['tsx'],
  typescript: ['ts', 'mts', 'cts'],
  xml: ['xml', 'svg', 'plist'],
  yaml: ['yml', 'yaml'],
};
/** Files of the repository and of the packages installed for it, by language: functions that read one. */
export function files() {
  const root = fileURLToPath(new URL('../../..', import.meta.url));
  const all = ['apps', 'packages', 'node_modules/.pnpm'].flatMap((folder) =>
    readdirSync(join(root, folder), { recursive: true }).map((file) =>
      join(root, folder, file)
    )
  );
  const found = new Map();
  for (const [lang, endings] of Object.entries(ENDINGS)) {
    const isOne = new RegExp(`\\.(?:${endings.join('|')})$`);
    found.set(
      lang,
      all.filter((file) => isOne.test(file))
    );
  }
  return found;
}
/** What is in a file, unless it is a folder or too big. */
export function read(file) {
  const stats = statSync(file, { throwIfNoEntry: false });
  if (!stats?.isFile() || stats.size > 1_000_000) return '';
  return readFileSync(file, 'utf8');
}

/** A part of a text with as many as `most` characters. */
export function cut(c, text, most) {
  const from = c.below(text.length);
  return text.slice(from, from + 1 + c.below(most));
}

const WORDS =
  '( ) [ ] { } < > " \' ` , ; : . .. ... = == => -> + - * / // /* */ \\ \\\\ | & ! ? # $ @ % ^ ~ _ a b x A Z foo Bar 0 1 42 3.14 0xFF 1e5 é Ж K 日本 😀 ſ ² \u00a0 true if end class'
    .split(' ')
    .concat(' ', ' ', ' ', '  ', '\t', '\r');
const ESCAPES = { s: ' ', d: '7', w: 'w', h: 'F', t: '\t', r: '\r', S: 'S' };
const SILENT = 'bBAZzGnpPgkRNO';

const character = (code) =>
  code < 0xd800 || (code > 0xdfff && code < 0x110000)
    ? String.fromCodePoint(code)
    : '';

/** Text that a pattern may match, or nearly: its own letters and signs. */
function words(c, pattern) {
  const out = [];
  const tokens =
    /\[:\^?\w+:\]|\(\?[<>=!:imx~-]*|\\x\{?([0-9A-Fa-f]+)\}?|\\(.)|[A-Za-z_]+|[0-9]+|[^]/gu;
  for (const [all, code, escaped] of pattern.matchAll(tokens)) {
    if (all.startsWith('(?') || SILENT.includes(escaped ?? '-')) continue;
    if (all.startsWith('[:')) out.push(c.pick(['a', 'Q', '5', '_', 'é']));
    else if (code) out.push(character(parseInt(code, 16)));
    else if (escaped) out.push(ESCAPES[escaped] ?? escaped);
    else if (!'()|*+?[]{}^$.'.includes(all) || c.once(12)) out.push(all);
  }
  return out;
}
/** A line made of the words in some patterns. */
export function line(c, patterns) {
  let out = c.once(3) ? ' '.repeat(c.below(5)) : '';
  for (let i = 1 + c.below(5); i > 0; i--) {
    for (let k = c.below(3); k > 0; k--) out += c.pick(WORDS);
    const all = words(c, c.pick(patterns));
    const from = c.once(3) ? c.below(all.length + 1) : 0;
    for (const word of all.slice(from, from + 1 + c.below(12))) {
      if (!c.once(6)) out += word;
      if (c.once(6)) out += ' ';
    }
  }
  // U+FFFF is no character, and stands for a pattern that matches nowhere. In ours that holds for a text with it too.
  return out.replace(/[\n\uffff]/g, '').slice(0, 300);
}
/** Lines made of the words in some patterns. */
export const made = (c, patterns) =>
  c.some(15, () => (c.once(12) ? '' : line(c, patterns))).join('\n');

/** A text with characters taken out, and others of it put in between. */
function damaged(c, text) {
  let out = cut(c, text, 800);
  for (let i = c.below(12); i >= 0; i--) {
    const at = c.below(out.length + 1);
    const more = c.once(2) ? cut(c, text, 6) : '';
    out = out.slice(0, at) + more + out.slice(at + c.below(4));
  }
  return out;
}

/** Lengths near those where a line counts as a long one, and where it is left as it is. */
const LENGTHS = [990, 998, 999, 1000, 1001, 2000, 4094, 4095, 4096, 4097, 9000];

/**
 * Random code. `sample` is of its language and `patterns` are those of its grammar. `others` are samples of languages
 * that it may hold too.
 */
export function code(c, sample, patterns, others) {
  const kinds = [
    () => cut(c, sample, 1500),
    () => damaged(c, sample),
    () => c.some(20, () => c.pick(sample.split('\n'))).join('\n'),
    () => c.some(8, () => cut(c, sample, 120)).join(''),
    () =>
      cut(c, sample, 300) + cut(c, c.pick(others), 200) + cut(c, sample, 300),
    ...Array(3).fill(() => made(c, patterns)),
  ];
  let out = c.pick(kinds)();
  if (c.once(8)) out = out.replaceAll('\n', '\r\n');
  if (c.once(12)) {
    const long = out.replace(/[\r\n]+/g, ' ').repeat(50);
    out = `${out}\n${long.padEnd(9000, 'x ').slice(0, c.pick(LENGTHS))}\n${out}`;
  }
  return out;
}
