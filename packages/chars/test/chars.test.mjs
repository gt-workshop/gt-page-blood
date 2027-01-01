// Compares `chars` with V8 for every character, in both kinds of JavaScript build. The checked one
// runs the Blood code that native builds run, and the fast one its JavaScript twins.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const compiler = fileURLToPath(
  new URL('../../../tools/bloodjs/bloodjs', import.meta.url)
);
const dir = mkdtempSync(join(tmpdir(), 'chars-'));
after(() => rmSync(dir, { recursive: true }));

async function build(name, ...flags) {
  const out = join(dir, name);
  execFileSync(
    compiler,
    ['build', 'chars', '--emit', 'js', ...flags, '-o', out],
    { stdio: ['ignore', 'ignore', 'inherit'] }
  );
  return import(pathToFileURL(join(out, 'chars.js')).href);
}
const builds = {
  checked: await build('checked'),
  fast: await build('fast', '--fast'),
};

const classes = {
  isLetter: /^\p{L}$/u,
  isUpper: /^\p{Lu}$/u,
  isLower: /^\p{Ll}$/u,
  isCapital: /^[\p{Lu}\p{Lt}]$/u,
  isMark: /^\p{M}$/u,
  isDigit: /^\p{Nd}$/u,
  isNumber: /^\p{N}$/u,
  isSpace: /^\s$/u,
  isLineBreak: /^[\r\n\v\f\u0085\u2028\u2029]$/u,
  // What `.` leaves out.
  isJsLineEnd: /^(?!.)[^]$/u,
  isControl: /^\p{Cc}$/u,
  isAsciiDigit: /^[0-9]$/,
  isAsciiLetter: /^[A-Za-z]$/,
  isAsciiAlnum: /^[A-Za-z0-9]$/,
  isAsciiWord: /^\w$/,
  isTabOrSpace: /^[ \t]$/,
  isHexDigit: /^[0-9A-Fa-f]$/,
};
const characters = Array.from({ length: 0x110000 }, (_, c) => c).filter(
  (c) => c < 0xd800 || c > 0xdfff
);

for (const [kind, chars] of Object.entries(builds)) {
  for (const [name, pattern] of Object.entries(classes))
    test(`${kind}: ${name}`, () => {
      const wrong = characters.filter(
        (c) => chars[name](c) !== pattern.test(String.fromCodePoint(c))
      );
      assert.deepEqual(
        wrong.map((c) => c.toString(16)),
        []
      );
      assert.equal(chars[name](chars.END), false);
    });

  test(`${kind}: digitValue`, () => {
    // `parseInt` would skip spaces and signs, but it gives nothing for any of them alone.
    const worth = (c) => parseInt(String.fromCodePoint(c), 36);
    const wrong = characters.filter(
      (c) => chars.digitValue(c) !== (Number.isNaN(worth(c)) ? 99 : worth(c))
    );
    assert.deepEqual(wrong, []);
    assert.equal(chars.digitValue(chars.END), 99);
  });

  // The checked build is slow, so it gets the characters that change and one in 50 of the others.
  const texts = characters
    .map((c) => String.fromCodePoint(c))
    .filter(
      (text, i) =>
        kind === 'fast' ||
        i % 50 === 0 ||
        text.normalize('NFKD') !== text ||
        text.normalize('NFC') !== text
    );
  const compare = (name, wanted, all) => {
    const wrong = all.filter((text) => chars[name](text) !== wanted(text));
    assert.deepEqual(
      wrong.map((text) =>
        [...text].map((c) => c.codePointAt(0).toString(16)).join(' ')
      ),
      []
    );
  };

  test(`${kind}: normal forms`, () => {
    // Marks in every order around letters that combine with some of them.
    const marks = [
      '\u0301',
      '\u0323',
      '\u0302',
      '\u05ae',
      '\u0345',
      '\u3099',
      '\u093c',
      '\u1161',
      '\u11a8',
    ];
    const joined = [];
    for (const base of [
      'a',
      'e',
      '\u1100',
      '\u30ab',
      '\u0915',
      '\u1ea1',
      '\u0344',
      '',
    ])
      for (const x of marks)
        for (const y of marks)
          for (const z of ['', ...marks]) joined.push(base + x + y + z + base);
    compare('composed', (text) => text.normalize('NFC'), [...texts, ...joined]);
    compare('decomposed', (text) => text.normalize('NFD'), [
      ...texts,
      ...joined,
    ]);
    compare('compatible', (text) => text.normalize('NFKC'), [
      ...texts,
      ...joined,
      // Each by itself, and beside a letter that it may compose with.
      ...texts.flatMap((text) => [`\u30ab${text}`, `${text}\u0301`]),
    ]);
  });

  test(`${kind}: white space around a text`, () => {
    const around = [...texts, ...texts.map((text) => `${text}a b${text}`)];
    compare('trimmed', (text) => text.trim(), around);
    compare('isAllSpace', (text) => text.trim() === '', ['', ' \n', ...around]);
  });

  test(`${kind}: lower case`, () => {
    // Blood's tables come from a newer Unicode, with a few letters V8 doesn't know yet.
    const known = texts.filter((text) => !/\p{Cn}/u.test(text));
    compare('lower', (text) => text.toLowerCase(), [
      ...known,
      'ΟΔΟΣ ΣΟΦΙΑ',
      'aΣ\u0301 b',
      'Σ',
      "aΣ's",
      'aΣ.',
      '1Σ',
      'İİΣ',
      'Α.Σ. Ο.Σ.Ε. Α:Σ 가Σ ªΣ ⅣΣ ʰΣ Σ\u00adα',
    ]);
  });

  test(`${kind}: a sigma beside other characters`, () => {
    // The first and the last of every run of characters that count the same.
    const kindOf = (c) =>
      [/\p{Cased}/u, /\p{Case_Ignorable}/u].map((p) => p.test(c)).join();
    const all = characters.map((c) => String.fromCodePoint(c));
    const edges = all.filter(
      (c, i) =>
        kindOf(c) !== kindOf(all[i - 1]) || kindOf(c) !== kindOf(all[i + 1])
    );
    compare(
      'lower',
      (text) => text.toLowerCase(),
      edges
        .filter((c) => !/\p{Cn}/u.test(c))
        .flatMap((c) => [`${c}Σ`, `αΣ${c}`, `α${c}Σ`, `αΣ${c}α`])
    );
  });
}

test('fast: parts and edges of a text', () => {
  const { find, findOrEnd, hasAt, hasAtAnyCase, hasUnits, isEdge } =
    builds.fast;
  const text = 'n\u00e9 \u{1f600}!';
  const edges = Array.from({ length: text.length + 3 }, (_, i) => i).filter(
    (i) => isEdge(text, i)
  );
  assert.deepEqual(edges, [0, 1, 2, 3, 5, 6]);
  assert(hasAt(text, 0, 'n') && hasAt(text, 1, '\u00e9 '));
  assert(hasAt(text, 6, '') && !hasAt(text, 5, '!!') && !hasAt('', 0, 'n'));
  assert(hasUnits(text, 3, 5, 2) && !hasUnits(text, 3, 5, 3));
  assert(hasAtAnyCase('\u{1f600}Md', 2, 'md'));
  assert(!hasAtAnyCase('\u212a\u017f', 0, 'ks'));
  assert.deepEqual([find(text, '!', 0), find(text, 'n', 1)], [5, undefined]);
  assert.deepEqual([findOrEnd(text, ' ', 1), findOrEnd(text, 'n', 1)], [2, 6]);
});

/**
 * In code that has run often, V8 can put half a character where it still needs the position, and reads past the end of a part
 * of a text. Which code that is depends on everything around it, so no test finds it for sure.
 */
test("fast: nothing uses V8's codePointAt, which is wrong now and then", () => {
  const code = readFileSync(join(dir, 'fast/chars.js'), 'utf8');
  assert.match(code, /charCodeAt/);
  assert.doesNotMatch(code, /codePointAt/);
});

test('fast: half a character at the end of a part of a text stays half', () => {
  const { at, before, isEdge, skip } = builds.fast;
  const text = 'somebody writes \u{1f600} and more';
  const end = text.indexOf('\u{1f600}') + 1;
  let wrong = 0;
  // V8 only gets it wrong in code that has run often, and in parts that aren't very short.
  for (let i = 0; i < 300_000; i++) {
    const part = text.slice(0, end);
    if (at(part, end - 1) !== 0xd83d || before(part, end) !== 0xd83d) wrong++;
    if (skip(part, 0, (c) => c < 0x110000) !== end || !isEdge(part, end))
      wrong++;
  }
  assert.equal(wrong, 0);
});

test('fast: between the halves of a character, the first half ends', () => {
  const { before, END, skipBack } = builds.fast;
  const isAny = (c) => c !== END;
  const face = '\u{1f600}';
  for (const text of [
    `a${face}b`,
    face + face,
    '\ud83d',
    `\ude00\ud83d${face}`,
  ])
    for (let i = 0; i <= text.length; i++) {
      const last = [...text.slice(0, i)].at(-1);
      assert.equal(before(text, i), last?.codePointAt(0) ?? END);
      // Steps of a wrong width would go past the start and never end.
      assert.equal(skipBack(text, i, isAny), 0);
    }
});
