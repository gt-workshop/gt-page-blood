// Random rules as assistants wrote them, and texts for them. Some rules have mistakes.
import { below, once, pick, some } from './chance.mjs';

const WORDS = [
  ...'very really however utilize just the The river mill was written by it’s its'.split(
    ' '
  ),
  ...['café', 'İstanbul', 'straße', 'naïve', 'e\u0301te', '你好', 'ĳs', 'ǅ'],
  ...['in order to', 'a lot of', '😀', '👩‍🚀', '42', '3.5', 'a—b', '“quoted”'],
];
const BETWEEN = [' ', ' ', ' ', ' ', ' ', ' ', ' ', ', ', '; ', '  ', '\u00a0'];
const ENDS = ['. ', '. ', '. ', '! ', '? ', '.\n', '\n', '\n\n', '…', ' - '];
const RARE = [
  '\r\n',
  '\r',
  '\t',
  '\0',
  '\u2028',
  '\u200b',
  '\ufeff',
  '\\',
  '/',
];

/** A few sentences, and once in a while many. */
export function text() {
  if (once(40)) return '';
  const sentences = once(30) ? 1500 : 12;
  return some(sentences, () => {
    const words = some(9, () => pick(WORDS) + pick(once(40) ? RARE : BETWEEN));
    return words.join('').trimEnd() + pick(ENDS);
  }).join('');
}

const escape = (word) =>
  word.replaceAll(/[.*+?^${}()|[\]\\/]/g, String.raw`\$&`);
const either = () => some(4, () => escape(pick(WORDS))).join('|');
/** What a rule looks for: the pattern, and the flags that it needs besides `g`. */
const PATTERNS = [
  () => [either(), ''],
  () => [String.raw`\b(?:${either()})\b`, 'i'],
  () => [String.raw`\b(${either()})\s+(${either()})\b`, ''],
  () => [String.raw`\b(\w+)\s+\1\b`, 'i'],
  () => [String.raw`[\p{L}\p{N}’']+`, 'u'],
  () => [String.raw`\p{Lu}\p{Ll}*`, 'u'],
  () => [String.raw`(?<word>\w{${1 + below(4)},})(?<end>[.,!?])`, ''],
  () => [String.raw`(?<=${escape(pick(WORDS))} )\S+`, ''],
  () => [String.raw`\b\w+(?! ${escape(pick(WORDS))})(?=\s)`, ''],
  () => [String.raw`(?<!\w)${escape(pick(WORDS))}`, 'i'],
  () => [String.raw`[^.!?\n]+[.!?]`, ''],
  () => [String.raw`\b(?:is|are|was|were)\s+(\w+(?:ed|en))\b`, 'i'],
  () => ['“[^”]*”', ''],
  () => [String.raw`[^\S\n]{2,}`, ''],
  () => [String.raw`^.*$`, 'm'],
  () => [String.raw`^\s*$`, 'm'],
  () => [String.raw`\d+(?:\.\d+)?`, ''],
  () => ['.', pick(['', 'u', 's', 'su'])],
  () => ['(a|b|é)*?', pick(['', 'u', 'i'])],
  () => [String.raw`[\p{L}--[a-z]]+`, 'v'],
  () => [String.raw`\p{Emoji_Presentation}`, 'u'],
  () => [String.raw`\u{1F600}|\u00e9`, pick(['', 'u'])],
];
function regex(global = true) {
  const [pattern, flags] = pick(PATTERNS)();
  const more = once(12) ? pick(['i', 'd', 'y', 'm']) : '';
  const all = new Set((global ? 'g' : '') + flags + more);
  return `/${pattern}/${[...all].join('')}`;
}
const list = () => `[${some(5, () => JSON.stringify(pick(WORDS))).join(', ')}]`;

/** With types, or without them. */
let typed = true;
const t = (type) => (typed ? type : '');
const index = () =>
  typed ? pick(['m.index!', 'm.index', '(m.index ?? 0)']) : 'm.index';
const span = (at) => `{ start: ${at}, end: ${at} + m[0].length }`;
const SPANS = 'Array<{ start: number; end: number }>';

const KINDS = [
  // Generators and lists.
  () => `
function* detect(text${t(': string')}) {
  for (const m of text.matchAll(${regex()})) yield ${span(index())};
}`,
  () => `
${t('type Span = { start: number; end: number };\n')}const detect = (text${t(': string')})${t(': Span[]')} =>
  [...text.matchAll(${regex()})]
    .filter((m) => m[0].length ${pick(['>', '<', '>=', '!=='])} ${below(8)})
    .map((m) => (${span(index())}));`,
  () => `
function detect(text${t(': string')})${t(`: ${SPANS}`)} {
  const found${t(`: ${SPANS}`)} = [];
  const pattern = ${regex()};
  let m${t(': RegExpExecArray | null')};
  while ((m = pattern.exec(text)) !== null) {
    found.push({ start: m.index, end: pattern.lastIndex });
    ${once(20) ? '' : "if (m[0] === '') pattern.lastIndex++;"}
  }
  return found;
}`,
  // A list of words.
  () => `
const WORDS = ${list()};
function* detect(text${t(': string')}) {
  const lower = text.${pick(['toLowerCase', 'toUpperCase', 'toString', 'normalize'])}();
  for (const word of WORDS) {
    let at = lower.indexOf(word);
    while (at !== -1) {
      yield { start: at, end: at + word.length };
      at = lower.indexOf(word, at + ${pick([1, 1, 1, 'word.length'])});
    }
  }
}`,
  () =>
    `
const words = new Set(${list()});
const pattern = new RegExp(\`\\\\b(?:\${[...words].join('|')})\\\\b\`, 'g${pick(['', 'i', 'u', 'iu'])}');
export const detect = undefined;
`.replace(
      'export const detect = undefined;',
      `
function detect(text${t(': string')}) {
  return Array.from(text.matchAll(pattern), ({ 0: word, index: start = 0 }) => ({ start, end: start + word.length }));
}`
    ),
  // Long sentences and lines.
  () => `
function* detect(text${t(': string')}) {
  let offset = 0;
  for (const sentence of text.split(${pick([String.raw`/(?<=[.!?])\s+/`, String.raw`/\n+/`, String.raw`/[.!?]/`])})) {
    const start = text.indexOf(sentence, offset);
    offset = start + sentence.length;
    if (sentence.trim().split(/\\s+/).length > ${below(10)}) yield { start, end: offset };
  }
}`,
  () => `
function detect(text${t(': string')}) {
  let at = 0;
  return text.split('\\n').flatMap((line, number) => {
    const start = at;
    at += line.length + 1;
    return line.length > ${below(60)} && number % ${1 + below(3)} === 0 ? [{ start, end: start + line.length }] : [];
  });
}`,
  // Words that come again.
  () => `
function* detect(text${t(': string')}) {
  const seen = new Map${t('<string, number>')}();
  for (const m of text.matchAll(/[\\p{L}\\p{N}']+/gu)) {
    const word = m[0].toLowerCase();
    const last = seen.get(word);
    if (last !== undefined && m.index${t('!')} - last < ${below(80)}) yield ${span(index())};
    seen.set(word, m.index${t('!')});
  }
}`,
  () => `
function detect(text${t(': string')}) {
  const counts${t(': Record<string, number>')} = {};
  const words = text.match(/\\w+/g) ?? [];
  for (const word of words) counts[word] = (counts[word] || 0) + 1;
  const [most] = Object.entries(counts).sort(([a, x], [b, y]) => y - x || (a < b ? -1 : 1));
  if (!most) return [];
  const start = text.indexOf(most[0]);
  return [{ start, end: start + most[0].length }];
}`,
  // Character by character.
  () => `
function* detect(text${t(': string')}) {
  let at = 0;
  for (const char of text) {
    if (${pick(['char.length > 1', "char === 'é'", 'char.toUpperCase() !== char && char.toLowerCase() === char && at % 3 === 0', 'char.codePointAt(0) > 0x2000'])}) yield { start: at, end: at + char.length };
    at += char.length;
  }
}`,
  () => `
const detect = function (text${t(': string')}) {
  const spans = [];
  let start = -1;
  for (let i = 0; i <= text.length; i++) {
    const code = text.charCodeAt(i);
    const isUpper = code >= 65 && code <= 90;
    if (isUpper && start < 0) start = i;
    if (!isUpper && start >= 0) {
      if (i - start >= ${1 + below(3)}) spans.push({ start, end: i });
      start = -1;
    }
  }
  return spans;
};`,
  // Classes, and types that leave code behind.
  () => `
${t('interface Span { start: number; end: number }\n')}class Finder {
  ${t('private ')}spans${t(': Span[]')} = [];
  #count = 0;
  constructor(${typed ? 'private readonly text: string' : 'text'}) {${typed ? '' : ' this.text = text; '}}
  find(pattern${t(': RegExp')})${t(': this')} {
    for (const m of this.text.matchAll(pattern)) {
      this.#count++;
      this.spans.push(${span(index())});
    }
    return this;
  }
  get all() { return this.#count > ${below(4)} ? this.spans : []; }
}
function detect(text${t(': string')}) { return new Finder(text).find(${regex()}).find(${regex()}).all; }`,
  () => `
${typed ? 'enum Kind { Short = 2, Long = 6 }' : 'const Kind = { Short: 2, Long: 6 };'}
function* detect(text${t(': string')}) {
  const limit${t(': number')} = Kind.${pick(['Short', 'Long'])};
  for (const m of text.matchAll(/\\S+/g)) {
    switch (true) {
      case m[0].length < limit: continue;
      case m[0].length === limit: yield ${span('m.index')}; break;
      default: if (m.index > ${below(60)}) return;
    }
  }
}`,
  // Groups and their places.
  () => `
function* detect(text${t(': string')}) {
  for (const m of text.matchAll(/(?<first>\\w+) (?<second>\\w+)/dg)) {
    const [start, end] = m.indices${t('!')}.groups${t('!')}.${pick(['first', 'second', 'second', 'third'])};
    yield { start, end };
  }
}`,
  () => `
function detect(text${t(': string')}) {
  const spans${t(': any[]')} = [];
  text.replace(${regex()}, (...args) => {
    const at = args.findIndex((arg) => typeof arg === 'number');
    spans.push({ start: args[at], end: args[at] + args[0].length });
    return '$&';
  });
  return spans.sort((a, b) => ${pick(['a.start - b.start', 'b.start - a.start', 'a.end - a.start - (b.end - b.start)', '0'])});
}`,
  // Overlapping ones become one.
  () => `
function detect(text${t(': string')}) {
  const all = [${regex()}, ${regex()}].flatMap((pattern) =>
    [...text.matchAll(pattern)].map((m) => [m.index, m.index + m[0].length]${t(' as [number, number]')}));
  all.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const out${t(': number[][]')} = [];
  for (const [start, end] of all) {
    const last = out.at(-1);
    if (last && start <= last[1]) last[1] = Math.max(last[1], end);
    else if (end > start) out.push([start, end]);
  }
  return out.map(([start, end]) => ({ start, end }));
}`,
  // Things that go wrong, and passages that aren't.
  () => `
function* detect(text${t(': string')}) {
  yield { start: 0, end: 1 };
  const [start, end] = [${number()}, ${number()}];
  yield { start, end };
}`,
  () => `
function detect(text${t(': string')}) {
  try {
    ${pick(['null.length', 'text.nothing()', 'missing', "throw new TypeError('no')", 'throw { start: 0 }', "JSON.parse('{')", 'text.length'])};
  } catch (error) {
    ${pick(['return []', 'throw error', `return [{ start: 0, end: String(error).length }]`, 'return [{ start: 0, end: (error.name ?? "x").length }]'])};
  } finally {
    ${pick(['', '', 'text = null;', 'if (text.length < 20) return [];'])}
  }
}`,
  () => `const detect = (text${t(': string')}) => ${pick(OTHERS)};`,
  () =>
    `${pick(['', "'use strict';\n", 'const detect = 1;\n', 'var text;\n'])}${pick(HEADS)} { ${pick(['return []', 'yield 1', 'yield* []', 'return [{ start: 0, end: 1 }]', 'return this === undefined ? [] : 1', 'return arguments.length === 1 ? [] : 1', 'return new.target ? 1 : []'])} }`,
];
const HEADS = [
  'function detect(text)',
  'function* detect()',
  'async function detect(text)',
  'async function* detect(text)',
  'class detect',
  'let detect = function named(text)',
  'var detect = function* (text)',
  'globalThis.detect = function ()',
  'if (true) function detect()',
  'const { detect } = { detect()',
];
const OTHERS = [
  'new Set([{ start: 0, end: 1 }])',
  'new Map([[{ start: 0 }, 1]])',
  'text',
  'null',
  'undefined',
  '{}',
  '1',
  'Promise.resolve([])',
  '[null]',
  '[undefined, { start: 0, end: 1 }]',
  '[[0, 1]]',
  '[{ start: 0, end: 1, extra: text }]',
  '[Object.create({ start: 0, end: 1 })]',
  '[{ get start() { return 0 }, get end() { return 1 } }]',
  '[{ get start() { throw 1 } }]',
  '({ *[Symbol.iterator]() { yield { start: 0, end: 1 } } })',
  '({ [Symbol.iterator]: () => ({ next: () => ({ done: true }) }) })',
  '({ [Symbol.iterator]: () => ({ next: () => 1 }) })',
  '({ [Symbol.iterator]: () => 1 })',
  '({ length: 1, 0: { start: 0, end: 1 } })',
  'Array(501).fill({ start: 0, end: 1 })',
  'Array(500).fill({ start: 0, end: 1 })',
  '[, { start: 0, end: 1 }]',
  '[...text].map((char, i) => ({ start: i, end: i + 1 }))',
  '[...text].map((char, i) => ({ start: i, end: i + char.length })).slice(0, 2)',
  "Reflect.ownKeys(globalThis).includes('emit') ? 1 : []",
];
const number = () =>
  pick([
    ...['0', '1', '2', '3', '-1', '-0', '0.5', 'NaN', 'Infinity', '1e21', '1n'],
    ...[
      "'1'",
      'null',
      'undefined',
      '[1]',
      '{ valueOf() { return 1 } }',
      'true',
    ],
    ...['text.length', 'text.length + 1', 'text.length - 1', 'new Number(1)'],
    ...['text.indexOf(" ")', 'text.search(/[.]/)', 'text.length / 2 | 0'],
  ]);

/** A letter or two are gone, come twice or stand elsewhere. */
function damage(source) {
  const at = below(source.length);
  const size = 1 + below(once(4) ? 12 : 2);
  const [before, part, rest] = [
    source.slice(0, at),
    source.slice(at, at + size),
    source.slice(at + size),
  ];
  return pick([
    before + rest,
    before + part + part + rest,
    before + rest + part,
  ]);
}

/** What TypeScript has besides the types in the rules above. Nobody needs it, but it has to go or to work. */
const DECLARATIONS = [
  'type Pair<T> = readonly [first: T, second?: T];',
  'type Name = `rule-${string}`;',
  'type Keys = keyof typeof LIMITS;\nconst LIMITS = { short: 2, long: 6 } as const;',
  'type Found = { [key in "start" | "end"]+?: number } & Partial<{ text: string }>;',
  'type Answer<T> = T extends (infer U)[] ? (item: U) => void : never;',
  'interface Options<T = {}> extends Object { limit?: number; readonly words: T[]; [key: string]: unknown; (x: T): void }',
  'declare const version: string;\ndeclare function outside(x: number): void;',
  'declare global { interface Array<T> { last(): T } }',
  'const limits = { short: 2 } satisfies Record<string, number>;',
  'const size = <number>(5 as unknown), half = size! / 2;',
  'let later: string, sure!: number;',
  'function isWord(x: unknown): x is string { return typeof x === "string"; }',
  'function check(x: unknown): asserts x is string {}',
  'function first<T extends { length: number }>(list: T[], fallback?: T): T | undefined { return list[0] ?? fallback; }',
  'const identity = <T,>(value: T): T => value, two = identity<number>(2);',
  'const make = async <T>(x: T, ...rest: T[]): Promise<T[]> => [x, ...rest];',
  'function over(a: string): string;\nfunction over(a: number): number;\nfunction over(a: any) { return a; }',
  'function bound(this: void, { a, b = 1 }: { a?: number; b?: number } = {}) { return a ?? b; }',
  'abstract class Base<T> { protected abstract run(text: T): void; static count = 0; declare name: string; size!: number; override: any = 1 }',
  'class Child extends Map<string, number> implements Iterable<any> { constructor(public a = 1, protected readonly b?: string) { super(); } get c(): number { return this.a } }',
  'enum Level { Low, Mid = 5, High, Top = "top", Both = Low | Mid }',
  'const enum Size { S = 1 << 1, M, "L-size" }',
  'declare enum Gone { A }',
  'type of = string;\nvar type = 1, as = 2, is = type < as;',
  'export type Other = string;\nexport interface More {}',
  'import type { Thing } from "thing";',
  'import { Thing } from "thing";',
  'export const other: number = 1;',
  'const ask = (x?: number) => x ? (y: number): number => y : (z) => z;',
  'for (const x of [1, 2] as number[]) { if (x! > 1) break; }',
  'const big: bigint = 10n, text2: string = `${big as any}`, re = /<T>(a)/ as RegExp;',
];

/** The source of a rule. */
export function rule() {
  typed = !once(3);
  const source = pick(KINDS)().trim();
  const more = typed && once(3) ? some(3, () => pick(DECLARATIONS)) : [];
  const all = [...more, source].join('\n');
  // With half of an emoji in it, a program would lose its end on the way to the engine of the original.
  return (once(5) ? damage(all) : all).toWellFormed();
}
