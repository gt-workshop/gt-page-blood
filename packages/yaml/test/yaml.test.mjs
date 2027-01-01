// What both builds make of YAML, against the npm package that the original reads it with.
import assert from 'node:assert/strict';
import { globSync, readFileSync, realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { readYaml } from '../../../apps/page/src/grading/yaml.ts';
import { build } from '../../../tools/bloodjs/test/build.mjs';
import { native } from '../../../tools/bloodjs/test/native.mjs';
import { seedOr } from '../../../tools/bloodjs/test/seeds.mts';

const apps = fileURLToPath(new URL('../../../apps', import.meta.url));
const npm = createRequire(join(apps, 'page/package.json'))('yaml');

const source = `
/// Everything about the documents of a source, and where the grader finds prose in them.
pub fn answer(source: str) -> str {
    let out = ""
    for document in yaml.read(source) {
        out.push("document ‹\${document.from}› ‹\${document.to}› ‹\${document.end}›\\n")
        for error in document.errors { out.push("\${error.code} ‹\${error.from}› ‹\${error.to}›\\n") }
        show(document.root, mut out)
        if document.errors.is_empty() { prose(document.root, source, mut out) }
        out.push("\\n")
    }
    out
}
/// Only the errors.
pub fn codes(source: str) -> str {
    let codes = [[error.code for error in document.errors] for document in yaml.read(source)]
    "$codes"
}
fn show(node: yaml.Node, mut out: str) {
    out.push("‹\${node.from}› ‹\${node.to}› ‹\${node.end}›")
    if node.anchor is .Some(name) { out.push(" &$name") }
    if node.tag is .Some(name) { out.push(" !$name") }
    match node.content {
        .Scalar { value, style } => {
            out.push(" $style ")
            match value {
                .Null => out.push("null")
                .Bool(is_true) => out.push("$is_true")
                .Number(number) => out.push("number \${if number.is_nan() { 0 } else { number.to_bits() }}")
                .Date(time) => out.push("date \${if time.is_nan() { 0 } else { time.to_bits() }}")
                .Text(text) => out.push("'$text'")
            }
        }
        .Alias { name } => out.push(" *$name")
        .Map { pairs } => {
            out.push(" {")
            for pair in pairs {
                show(pair.key, mut out)
                if pair.value is .Some(value) {
                    out.push(": ")
                    show(value, mut out)
                }
                out.push(", ")
            }
            out.push("}")
        }
        .List { items } => {
            out.push(" [")
            for item in items {
                show(item, mut out)
                out.push(", ")
            }
            out.push("]")
        }
    }
}
fn prose(node: yaml.Node, source: str, mut out: str) {
    match node.content {
        .Map { pairs } => for pair in pairs { if pair.value is .Some(value) { prose(value, source, mut out) } }
        .List { items } => for item in items { prose(item, source, mut out) }
        .Scalar { value: .Text(text), style } => {
            if node.tag is .Some(_) || style is .Literal | .Folded && text.is_empty() { return }
            if node.inside(source) is .Some((from, to)) { out.push("\\nprose ‹$from› ‹$to›") }
            if style is .DoubleQuoted { out.push(" escaped") }
        }
        .Scalar { .. } | .Alias { .. } => {}
    }
}
`;
const ask = native(source, ['chars', 'urls', 'yaml']);
const { fast } = await build(source, ['yaml'], { onlyFast: true });

/** The same about a source as npm's package reads it. */
function real(source) {
  // It has some places in the middle of a character that is two units.
  const at = (place) => {
    const i = Math.min(place, source.length);
    return `‹${source.codePointAt(i - 1) > 0xffff ? i + 1 : i}›`;
  };
  const documents = npm.parseAllDocuments(source, {
    prettyErrors: false,
    uniqueKeys: false,
    resolveKnownTags: false,
  });
  // `readYaml` goes through all documents at once, and each part has a place.
  const parts = [];
  readYaml(source, (from, to, escaped) => parts.push({ from, to, escaped }));
  return documents
    .map((document) => {
      const [from, to, end] = document.range;
      const errors = document.errors.map(
        ({ code, pos }) => `${code} ${pos.map(at).join(' ')}\n`
      );
      const prose = parts
        .filter((part) => part.from >= from && part.to <= to)
        .map(
          (part) =>
            `\nprose ${at(part.from)} ${at(part.to)}${part.escaped ? ' escaped' : ''}`
        );
      return [
        `document ${[from, to, end].map(at).join(' ')}\n`,
        ...errors,
        showReal(document.contents, at),
        ...(errors.length ? [] : prose),
        '\n',
      ].join('');
    })
    .join('')
    .toWellFormed();
}
const STYLES = {
  PLAIN: 'Plain',
  QUOTE_SINGLE: 'SingleQuoted',
  QUOTE_DOUBLE: 'DoubleQuoted',
  BLOCK_LITERAL: 'Literal',
  BLOCK_FOLDED: 'Folded',
};
function bits(number) {
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, number);
  return Number.isNaN(number) ? 0 : view.getBigUint64(0);
}
function showReal(node, at) {
  let out = node.range.map(at).join(' ');
  if (node.anchor !== undefined) out += ` &${node.anchor}`;
  if (node.tag) out += ` !${node.tag}`;
  if (npm.isAlias(node)) return `${out} *${node.source}`;
  if (npm.isMap(node)) {
    const pairs = node.items.map(
      ({ key, value }) =>
        showReal(key, at) + (value ? `: ${showReal(value, at)}` : '')
    );
    return `${out} {${pairs.map((pair) => `${pair}, `).join('')}}`;
  }
  if (npm.isSeq(node))
    return `${out} [${node.items.map((item) => `${showReal(item, at)}, `).join('')}]`;
  let { value } = node;
  out += ` ${STYLES[node.type]} `;
  // `!!binary` and `<<`, which ours leaves as text.
  if (value instanceof Uint8Array || typeof value === 'symbol')
    value = node.source;
  if (typeof value === 'number') return `${out}number ${bits(value)}`;
  if (value instanceof Date) return `${out}date ${bits(value.getTime())}`;
  return out + (typeof value === 'string' ? `'${value}'` : value);
}

/** Our answer as the npm package would put it, with places in units. */
function even(answer, source, inBytes) {
  const places = new Map([[0, 0]]);
  if (inBytes) {
    let [bytes, units] = [0, 0];
    for (const c of source)
      places.set((bytes += Buffer.byteLength(c)), (units += c.length));
  }
  return answer
    .replace(/‹(\d+)›/g, (_, n) => `‹${inBytes ? places.get(Number(n)) : n}›`)
    .replace(/^Code\.(\w+)/gm, (_, code) =>
      code.replace(/(?<=.)[A-Z]|(?<=[a-z])\d/g, '_$&').toUpperCase()
    )
    .replaceAll(' Style.', ' ');
}
function compare(sources, note, same = (answer) => answer) {
  const wanted = sources.map(real);
  const answers = {
    natively: ask(sources).map((answer, n) => even(answer, sources[n], true)),
    'in JavaScript': sources.map((source) => even(fast.answer(source))),
  };
  for (const [how, ours] of Object.entries(answers))
    ours.forEach((answer, n) =>
      assert.equal(
        same(whole(answer)),
        same(whole(wanted[n])),
        `${how}, ${note}: ${JSON.stringify(sources[n].slice(0, 2000))}`
      )
    );
}
/** Without the half of an emoji that the npm package keeps where a quote or the `>` of a tag is missing. */
const whole = (answer) => answer.replace(/\ufffd(?=[' ])/g, '');
/**
 * Without what the npm package itself gets wrong: some places in a source with an error, an emoji where a quote is
 * missing, and the end of a document where it leaves out something after a key.
 */
const guessed = (answer) =>
  /^[A-Z_]+ /m.test(answer)
    ? answer.replace(/ ?‹\d+›|[\ufffd\u{10000}-\u{10ffff}](?=[' ])/gu, '')
    : answer.replace(/^(document .*) .*/gm, '$1');
const inCrlf = (source) => source.replace(/\r?\n/g, '\r\n');

test('the files of this repository', () => {
  const cwd = dirname(realpathSync(apps));
  const files = globSync(['*.yaml', '.github/**/*.yml'], { cwd }).map((path) =>
    readFileSync(join(cwd, path), 'utf8')
  );
  assert.ok(files.some((file) => file.length > 200_000));
  compare([...files, ...files.map(inCrlf)], 'whole files');
});

const SNIPPETS = [
  'title: "A note: \\"x\\"" # why\ntags: [one, \'it\'\'s\', {a: b, c}]\n\nend: here\n',
  '- a\n-\n  - b\n  - - c\n- k: v\n  l:\n  - m\n-   # nothing\n- ? x\n  : y\n  ? z\n',
  'one: |\n  a\n   b\n\n  c\n\ntwo: >-\n  a\n  b\n\n   c\n  d\n\n\nthree: |+ # all\n  x\n\n',
  'a: |2\n    two\n   one\nb: >1+\n  x\n\nc: >\n\n\n d\n e\n\t\n f\n',
  'a: "one\n  two\\\n   three\\n\n\n  \\x41\\u00e9\\U0001F600 \\ud83d\\ude00\\t\\/\\\t"\nb: \'x\n\n  y  \n  z\'\n',
  '&a key: &b !!str 12\n*a : *b\n!t k: !<tag:x,1:y> [ !!int 3, &c d ]\n!!map\n? &x\n: !u\n',
  '%YAML 1.2\n%TAG !e! tag:e.org,2000:\n# c\n---\n!e!x%21 a\n...\n%TAG ! tag:f:\n--- !y\n- b\n--- |\n c\n...\n',
  'plain text # comment\n  goes: nowhere\n',
  'a #b: c:d\nhttp://x.y/#z: -1\n- x\n? [a, b]: c\n',
  '{a: [1, {b: c}], "d":e, ? f, : g, h: , i}: [a: b, ? c : d, , e]\n',
  '[\n  a,\n  # c\n  b: "x\n  y", "q"\n  : z\n]\n',
  '\ufeff# mark\n漢字: "😀 é"\n😀: \'ß\' # 😀\n- 😀\n',
  'a:\n  b: c\n d: e\n   f: g\n',
  'a:\tb\n\t- c\nd: [\n\te ]\n-\tf\n',
  'a: b: c\n"x\n  y": 1\n[a,\nb]: 2\n@x\n`y\n%z\n',
  'a: "b\n---\nc: \'d\n...\ne: [f, {g\n---\n}]\n',
  '--- a\n--- # b\n...\n...\n# c\n---\n---\nd\n',
  '"a" b\n"\\q \\x1 \\u12 \\U00110000"\n!x!y z\n! w\n&\n*\n!<u\n',
  'k: >\n  a\r\n  b\r\n\r\n  c\r\nl: "x\r\n  y"\r\n- \r\n',
];

test('snippets, whole and cut off anywhere', () => {
  compare(SNIPPETS, 'snippets');
  compare(SNIPPETS.map(inCrlf), 'snippets with CRLF');
  compare(
    SNIPPETS.flatMap((text) => {
      const characters = Array.from(text);
      return characters.map((_, n) => characters.slice(0, n).join(''));
    }),
    'cut off'
  );
});

const PLAIN =
  `null Null NULL nULL ~ ~~ true True TRUE tRUE false False FALSE yes Yes no NO on Off y N
0 -0 +0 00 010 08 -12 +12 1_000 12: 1:30 -1:30:59.5 1:60 0b101 -0b1 0b2 0o17 -0o17 0o8 0x1F -0xff 0xg 0x
1. .5 -.5 +1.5e3 1e5 1E+5 1e-400 1e400 .e1 e1 1e 1.2.3 1,000 . - + -. +. .inf -.Inf +.INF .iNf .nan .NaN -.nan
9007199254740993 0x20000000000001 0x20000000000003 0xfffffffffffffc00 0xfffffffffffffbff 0o7777777777777777777777
123456789012345678901234567890 0.1234567890123456789012345 << = 2001-12-14 2001-2-4 2001-13-41 1970-01-01
2001-12-14t21:59:43.10-05:00 2001-12-14T21:59:43Z 0099-01-01 2001-12-14T21:59:43+30 2001-12-14T1:59:43.1234567`
    .split(/\s/)
    .concat(
      '2001-12-14 21:59:43.10 -5',
      '2001-12-14 21:59:43 +05:30',
      'a b',
      ''
    );
const TAGS = [
  '',
  '! ',
  '!!str ',
  '!!int ',
  '!!float ',
  '!!bool ',
  '!!null ',
  '!!timestamp ',
  '!!x ',
  '!x ',
];

test('what text without quotes stands for', () => {
  const list = (tag) => PLAIN.map((text) => `- ${tag}${text}\n`).join('');
  compare(
    ['', '%YAML 1.1\n---\n', '%YAML 1.2\n---\n'].flatMap((version) =>
      TAGS.map((tag) => version + list(tag))
    ),
    'plain scalars'
  );
  compare(
    [
      'a: 1',
      '? a\n? b',
      'a:\n? a',
      '- a: 1\n- b: 2',
      '- a\n- b: 1\n  c: 2',
      '{}',
      '[]',
      '[{a: 1}]',
      'a',
      '"1"',
      '1',
    ].flatMap((text) =>
      ['!!set', '!!map', '!!seq', '!!str', '!!binary'].map(
        (tag) => `%YAML 1.1\n--- ${tag}\n${text}\n`
      )
    ),
    'tagged collections of YAML 1.1'
  );
});

const seed = seedOr(1);
let state = seed;
function random(n) {
  state = (Math.imul(state, 1103515245) + 12345) >>> 0;
  return Math.floor((state / 2 ** 32) * n);
}
const pick = (list) => list[random(list.length)];
const some = (most, make) =>
  Array.from({ length: random(most + 1) }, make).join('');

const SIGNS = [
  ...'-?:,[]{}#&*!%|>"\'\\@`',
  ...[
    '- ',
    '? ',
    ': ',
    ', ',
    ' # ',
    '\n- ',
    '\n? ',
    '\n: ',
    '\n---\n',
    '\n--- ',
    '\n...\n',
    '---',
    '...',
  ],
  ...[
    '&a ',
    '*a ',
    '!t ',
    '!!str ',
    '!<x> ',
    '!a%21 ',
    '%YAML 1.1\n',
    '%TAG !a! b:\n',
    '|\n',
    '>-\n',
    '|2\n',
    '>1+\n',
  ],
  ...[
    '\\n',
    '\\\n',
    '\\x41',
    '\\u12',
    '\\ud83d',
    '""',
    "''",
    '"a b" ',
    "'it''s' ",
  ],
];
const SPACES = [
  '\n',
  '\n ',
  '\n  ',
  '\n    ',
  '\n\n',
  '\r\n',
  '\r',
  ' ',
  '  ',
  '\t',
  '\n\t',
  ' \t',
];
const WORDS = [
  'a',
  'key',
  'two words',
  'a: b',
  'x#y',
  'x:y',
  '-x',
  '1',
  '0x1f',
  'true',
  '~',
  'é',
  '漢字',
  '😀',
  '\ufeff',
  '\u00a0',
  '\u2028',
];
const piece = () => pick(pick([SIGNS, SPACES, SPACES, WORDS, WORDS]));

/** A tree in blocks, mostly valid. */
function tree(depth, indent) {
  const pad = ' '.repeat(indent);
  const scalar = () =>
    pick([
      ...[
        'a',
        'two words',
        '12',
        '"q\\n x"',
        "'s'",
        '',
        '# c',
        '*a',
        '&a x',
        '!!str 1',
        '!t',
        '[a, b: c, {d, e: f}]',
      ],
      `|\n${pad}  a\n${pad}   b\n\n`,
      `>-\n${pad}  a\n${pad}  b\n${pad}\n`,
      `a\n${pad}  b\n\n${pad}  c`,
      `"a\n${pad}  b\n\n${pad}  c"`,
      `[\n${pad}  a,\n${pad}  b ]`,
    ]);
  const inner = () =>
    depth === 0 || random(3) === 0
      ? ` ${scalar()}\n`
      : pick(['\n', ' &x\n', ' !t # c\n', '\n\n']) +
        tree(depth - 1, indent + random(3));
  const isList = random(3) === 0;
  return `${pad}${some(3, () => pick(['', '', '# c\n', '\n']) + (isList ? `-${inner()}${pad}` : pick([`${pick(['a', '"q"', '[a, b]', '&a k', '*a ', ''])}:${inner()}`, `?${inner()}${pad}:${inner()}`]) + pad))}`;
}
function changed(text) {
  const characters = Array.from(text);
  for (let n = random(4); n >= 0; n--)
    characters.splice(random(characters.length), random(3), piece());
  return characters.join('');
}

/** How often the random tests run: more with `MANY=100`. */
const times = 1000 * Number(process.env.MANY ?? 1);

test(`random texts, with SEED=${seed}`, () => {
  const sources = Array.from({ length: times }, () => [
    some(30, piece),
    tree(3, 0),
    changed(tree(3, 0)),
    changed(pick(SNIPPETS)),
  ]).flat();
  compare(sources, `SEED=${seed}`, guessed);
});

test('collections can be 1000 deep', () => {
  const nested = (open, close, depth) =>
    `${open.repeat(depth)}x${close.repeat(depth)}`;
  const sources = [1000, 1001, 100_000].flatMap((depth) => [
    nested('[', ']', depth),
    nested('{a: ', '}', depth),
    nested('- ', '', depth),
    nested('? ', '', depth),
  ]);
  const ours = sources.map(fast.codes);
  assert.deepEqual(ours, [
    ...Array(4).fill('[[]]'),
    ...Array(8).fill('[[Code.ResourceExhaustion]]'),
  ]);
});
