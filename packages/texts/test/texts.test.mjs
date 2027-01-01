// The order of names and the forms of dates and numbers, in every build, against the browser's own.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { build } from '../../../tools/bloodjs/test/build.mjs';
import { native } from '../../../tools/bloodjs/test/native.mjs';
import { seedOr } from '../../../tools/bloodjs/test/seeds.mts';

// Stands between two parts of a question, and is in no text.
const BETWEEN = '\u{10fffe}';
const shared = `
pub fn all(ms: f64) -> Vec<str> needs { std.sys.Clock } {
    let (t, u) = (texts.here(ms), texts.utc(ms))
    [texts.time(t), texts.short_moment(t), texts.exact_moment(t), texts.day_and_time(t), texts.long_date(u.date), texts.date(u.date)]
}
`;
const ask = native(
  `${shared}
pub fn answer(question: str) -> str needs { std.sys.Clock } {
    let parts: Vec<str> = [part.clone() for part in question.split("\\u{10fffe}")]
    match parts[0] {
        "compare" => "\${texts.compare(parts[1], parts[2])}"
        "number" => texts.number(std.num.parse_u64(parts[1]) ?? 0)
        _ => std.text.join(all(std.num.parse_f64(parts[1]) ?? 0.0), "\\u{10fffe}")
    }
}
`,
  ['chars', 'texts']
);
const { checked, fast } = await build(
  `${shared}
pub fn compare(a: str, b: str) -> std.Ordering { texts.compare(a, b) }
pub fn times(ms: f64) -> Vec<str> { provide { js.Clock } { all(ms) } }
pub fn now() -> f64 { provide { js.Clock } { texts.now() } }
`,
  ['chars', 'texts']
);

const seed = seedOr(1);
let state = seed;
function random(n) {
  state = (Math.imul(state, 1103515245) + 12345) >>> 0;
  return Math.floor((state / 2 ** 32) * n);
}
const pick = (list) => list[random(list.length)];

const { compare } = new Intl.Collator('en-US', { numeric: true });
const ORDER = ['Less', 'Equal', 'Greater'];
/**
 * What the browser says about two names, or nothing if it contradicts itself when their accents are apart, or when it
 * can't skip what they share at the start. That happens to about one in ten thousand with marks of several scripts.
 */
function expected(a, b) {
  const answers = ['NFC', 'NFD'].flatMap((form) => {
    const [x, y] = [a.normalize(form), b.normalize(form)];
    // These two characters don't count.
    return [compare(x, y), -compare(y, x), compare(`\u00ad${x}`, `\u200b${y}`)];
  });
  const all = new Set([compare(a, b), ...answers].map(Math.sign));
  return all.size === 1 ? [...all][0] : undefined;
}
/** Compares pairs of names natively, and the first of them in both JavaScript builds too. */
function sameOrder(pairs, inJavaScript = pairs.length) {
  const answers = ask(pairs.map((pair) => ['compare', ...pair].join(BETWEEN)));
  let unclear = 0;
  pairs.forEach(([a, b], i) => {
    const note = `${JSON.stringify([a, b])}, seed ${seed}`;
    const order = expected(a, b);
    if (order === undefined) return unclear++;
    assert.equal(answers[i], `Ordering.${ORDER[order + 1]}`, `native, ${note}`);
    if (i >= inJavaScript) return;
    assert.equal(checked.compare(a, b), order, `checked, ${note}`);
    assert.equal(fast.compare(a, b), order, `fast, ${note}`);
  });
  assert.ok(unclear <= pairs.length / 1000, `${unclear} unclear, seed ${seed}`);
}

// Node has Chinese characters in the order of their radicals, and Chrome and Firefox in that of their numbers, as we do.
const isChinese = (c) =>
  /[\p{Unified_Ideograph}\u2e80-\u2fdf\u3007\u3038-\u303a\u{17000}-\u{18dff}]/u.test(
    c.normalize('NFKD')
  );
const every = [];
for (let c = 1; c < 0x110000; c++) {
  const text = String.fromCodePoint(c);
  if (/[^\p{Cs}\p{Cn}\p{Co}]/u.test(text) && !isChinese(text)) every.push(text);
}

test('the table is of the CLDR version that Node has', () => {
  const table = readFileSync(
    new URL('../table.blood', import.meta.url),
    'utf8'
  );
  const [, version] = /from CLDR ([\d.]+)\./.exec(table);
  assert.equal(version, process.versions.cldr, 'Run scripts/table.mjs.');
});

test('names are in the order of the browser', () => {
  const parts = [
    ...'aAbBzZ019 _-./éÉüñ#(øŁßœ–’…ωЯ',
    '😀',
    '10',
    '02',
    'page',
    'Page',
    'docs/',
  ];
  const word = () =>
    Array.from({ length: random(6) }, () => pick(parts)).join('');
  sameOrder(Array.from({ length: 20_000 }, () => [word(), word()]));
});

test('every character is where the browser has it', () => {
  const sorted = every.toSorted(compare);
  sameOrder(sorted.slice(1).map((c, i) => [sorted[i], c]));
});

test('names of any script are in the order of the browser', () => {
  const those = (pattern) => every.filter((c) => pattern.test(c));
  const marks = those(/\p{M}/u);
  const digits = those(/\p{Nd}/u);
  const scripts =
    'Latin Greek Cyrillic Hebrew Arabic Devanagari Bengali Tamil Kannada Sinhala Thai Lao Tibetan Myanmar Khmer Hangul Hiragana Katakana Tai_Viet New_Tai_Lue Gurung_Khema Kirat_Rai'
      .split(' ')
      .map((name) => those(new RegExp(`\\p{scx=${name}}`, 'u')));
  const pools = [every, marks, digits, those(/[\p{P}\p{S}\p{Z}]/u), ...scripts];
  const word = (pool) =>
    Array.from({ length: random(7) }, () =>
      pick([pool, pool, pool, marks, digits, ['a', 'A', '1', '12', '007', ' ']])
    )
      .map(pick)
      .join('');
  /** The same with one change, because other texts already differ at the start. */
  const changed = (text, pool) => {
    const list = Array.from(text);
    const i = random(list.length + 1);
    const c = list[i] ?? 'a';
    const other = [
      c.toUpperCase(),
      c.normalize('NFKD'),
      pick(pool) + c,
      pick(marks) + c,
      pick(marks),
      '',
    ];
    return list.toSpliced(i, 1, pick(other)).join('');
  };
  const pairs = Array.from({ length: 100_000 }, () => {
    const pool = pick(pools);
    const a = word(pool);
    return [a, random(3) ? changed(a, pool) : word(pool)];
  });
  sameOrder(pairs, 20_000);
});

test('Chinese characters are in the order of their numbers', () => {
  const at = (c) => String.fromCodePoint(c);
  const pairs = [
    [at(0x9fff), at(0x3400)],
    [at(0x4dbf), at(0x20000)],
    ['𠮷', '𡈽'],
    ['한', '一'],
    ['ン', '一'],
  ];
  for (let i = 0; i < 2000; i++) {
    const c = 0x4e00 + random(0x51ff);
    pairs.push([at(c), at(c + 1)]);
  }
  for (const answer of ask(
    pairs.map((pair) => ['compare', ...pair].join(BETWEEN))
  ))
    assert.equal(answer, 'Ordering.Less');
});

test('dates read as the browser writes them', () => {
  const zone = process.env.TZ;
  for (const timeZone of [
    'UTC',
    'America/New_York',
    'Europe/Berlin',
    'Asia/Kolkata',
    'Australia/Lord_Howe',
    zone,
  ]) {
    if (timeZone) process.env.TZ = timeZone;
    else delete process.env.TZ;
    const forms = [
      { hour: 'numeric', minute: '2-digit' },
      { dateStyle: 'short', timeStyle: 'short' },
      { dateStyle: 'medium', timeStyle: 'medium' },
      { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' },
      { dateStyle: 'long', timeZone: 'UTC' },
      { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' },
    ].map((form) => new Intl.DateTimeFormat('en-US', form));
    const moments = Array.from(
      { length: 1000 },
      () => random(2 ** 32) * 800 + random(1000)
    );
    const answers = ask(moments.map((ms) => ['moment', ms].join(BETWEEN)));
    moments.forEach((ms, i) => {
      const note = `${ms} in ${timeZone}, seed ${seed}`;
      const real = forms.map((form) => form.format(ms));
      assert.deepEqual(answers[i].split(BETWEEN), real, `native, ${note}`);
      assert.deepEqual(checked.times(ms), real, `checked, ${note}`);
      assert.deepEqual(fast.times(ms), real, `fast, ${note}`);
    });
  }
  assert.ok(Math.abs(fast.now() - Date.now()) < 1000);
});

test('the browser says what stands before a time', () => {
  // Safari has a word there if the month has a name.
  const inSafari = (text) => text.replace(/^([A-Z].*), (?=\d+:)/, '$1 at ');
  const moment = Date.UTC(2026, 11, 31, 15, 4, 5);
  const expected = fast.times(moment).map(inSafari);
  assert.match(expected[2], /^Dec 31, 2026 at \d+:04:05/);
  const Own = Intl.DateTimeFormat;
  Intl.DateTimeFormat = class extends Own {
    // What is noted about the real one.
    static between;
    format(ms) {
      return inSafari(super.format(ms));
    }
  };
  try {
    assert.deepEqual(fast.times(moment), expected);
  } finally {
    Intl.DateTimeFormat = Own;
  }
});

test('numbers have commas', () => {
  const { format } = new Intl.NumberFormat('en-US');
  const numbers = Array.from(
    { length: 1000 },
    () =>
      (BigInt(random(2 ** 32)) * BigInt(random(2 ** 32))) >> BigInt(random(64))
  );
  const answers = ask(numbers.map((n) => ['number', n].join(BETWEEN)));
  numbers.forEach((n, i) => assert.equal(answers[i], format(n)));
});
