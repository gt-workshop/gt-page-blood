// The fast build asks the browser, and a native program has to say the same as Chrome. Electron has the same ICU.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, test } from 'node:test';
import { build } from '../../../tools/bloodjs/test/build.mjs';
import { CHROME, playwright } from '../../../tools/bloodjs/test/chrome.mts';
import { native } from '../../../tools/bloodjs/test/native.mjs';
import { Chance } from '../../../tools/bloodjs/test/chance.mts';
import { seedOr } from '../../../tools/bloodjs/test/seeds.mts';
import { wordsOf } from './dictionary.mjs';

const ask = native(
  `
/// For every kind a line with the end of each segment, and \`w\` after that of a word. A \`!\` says that looking one up
/// gives something else. In a long text that is asked for only some places.
pub fn answer(text: str) -> str {
    let out = ""
    let step = 1 + text.len() / 200
    for kind in [segments.Kind.Character, .Word, .Sentence] {
        let units: u64 = 0
        for s in segments.all(text, kind) {
            units += chars.units(text[s.from..s.to])
            out.push("$units")
            if s.is_word { out.push("w") }
            for i in s.from..s.to { if i % step == 0 && segments.at(text, i, kind) != .Some(s) { out.push("!") } }
            out.push(" ")
        }
        out.push("\\n")
    }
    out
}
`,
  ['chars', 'segments'],
  ['--release']
);

const browser = await playwright.chromium.launch({ executablePath: CHROME });
after(() => browser.close());
const page = await browser.newPage();

/** Runs in Chrome and says the same there. */
function answer(texts) {
  const kinds = ['grapheme', 'word', 'sentence'].map(
    (granularity) => new Intl.Segmenter('en-US', { granularity })
  );
  // Until it has needed the dictionary for Chinese once, ICU takes `ー` for a sign that no language has.
  kinds[1].segment('漢字').containing(0);
  const end = (s) => `${s.index + s.segment.length}${s.isWordLike ? 'w' : ''} `;
  return texts.map((text) =>
    kinds
      .map((kind) => `${Array.from(kind.segment(text), end).join('')}\n`)
      .join('')
  );
}

async function compare(texts, note) {
  for (let i = 0; i < texts.length; i += 20_000) {
    const some = texts.slice(i, i + 20_000);
    const real = await page.evaluate(answer, some);
    for (const [n, ours] of ask(some).entries()) {
      if (ours === real[n]) continue;
      const [mine, chrome] = [ours, real[n]].map((all) => all.split('\n'));
      const k = mine.findIndex((line, k) => line !== chrome[k]);
      assert.equal(
        mine[k],
        chrome[k],
        `${['characters', 'words', 'sentences'][k]} of ${JSON.stringify(some[n])}, ${note}`
      );
    }
  }
}

test('the table is of the Unicode version that Node has', () => {
  const table = readFileSync(
    new URL('../table.blood', import.meta.url),
    'utf8'
  );
  const [, version] = /from Unicode ([\d.]+)\./.exec(table);
  assert.equal(version, process.versions.unicode, 'Run scripts/table.mjs.');
});

const assigned = [];
for (let c = 1; c < 0x110000; c++) {
  const text = String.fromCodePoint(c);
  if (/[^\p{Cn}\p{Cs}\p{Co}]/u.test(text)) assigned.push(text);
}

test('every character joins its neighbors as in Chrome', async () => {
  // Of Chinese and Korean characters, which are many, a few.
  const some = assigned.filter(
    (c, n) => n % 50 === 0 || !/[\p{sc=Han}\uac00-\ud7a3]/u.test(c)
  );
  await compare(
    some.map(
      (c) => `a${c}b 1${c}${c}2. ${c}\u0301A? ${c}\u200d${c} ${c}'${c} a.${c}a`
    ),
    'every character'
  );
});

const seed = seedOr(1);
const r = new Chance(seed);
const TIMES = Number(process.env.TIMES ?? 1);

const those = (pattern) => assigned.filter((c) => pattern.test(c));
const SIGNS = Array.from(
  'aAéÉяß1٣ \n\r\t.,:;!?…。\'"’“”()«»_-–/@\u00a0\u2028\u0085\u0301'
);
const pools = [
  assigned,
  those(/[\p{M}\p{Cf}]/u),
  those(/[\p{Cc}\p{Z}\p{Cf}]/u),
  those(/[\p{Extended_Pictographic}\p{RI}\u200d\ufe0f\u20e3]/u),
  those(/\p{P}/u),
  those(/\p{Nd}/u),
  those(/[\u1100-\u11ff\ua960-\ua97f\ud7b0-\ud7ff\uac00-\uac40]/u),
  those(/[\p{sc=Devanagari}\p{sc=Bengali}\p{sc=Telugu}\u200c\u200d]/u),
  those(/\p{sc=Hebrew}/u),
  those(/[\p{sc=Hiragana}\p{sc=Katakana}\u3005\u3007\u30fc\u4e00-\u4e20]/u),
  SIGNS,
  ['a.b', 'U.S.', '3.14', 'don’t', 'צה"ל', '👩‍🚀', '🇫🇷', '\r\n', '한국'],
  ['我们', 'ไทย', '. ', '.) A', '? b', '...', ' “', '1,000', 'a_b'],
];
/** Up to `most` pieces of a few pools, and now and then of another one. */
function mix(pools, most) {
  const few = Array.from({ length: 1 + r.below(3) }, () => r.pick(pools));
  return Array.from({ length: 1 + r.below(most) }, () =>
    r.pick(r.pick(r.is(5 / 6) ? few : pools))
  ).join('');
}
const many = (count, make) => Array.from({ length: count * TIMES }, make);

/** Two accents for Chinese characters in old Vietnamese texts. ICU keeps them with their character, and we divide there. */
const READING_MARK = /[\u{16ff0}\u{16ff1}]/u;

test('random texts divide as in Chrome', () =>
  compare(
    many(20_000, () => mix(pools, 24)).filter((t) => !READING_MARK.test(t)),
    `seed ${seed}`
  ));

const chinese = wordsOf('chinese');
const unspaced = [
  ...['thai', 'lao', 'khmer', 'burmese'].map(wordsOf),
  chinese,
  chinese.filter((word) => /[\p{sc=Hiragana}\p{sc=Katakana}]/u.test(word)),
  those(/\p{sc=Thai}/u),
  those(/\p{sc=Lao}/u),
  those(/\p{sc=Khmer}/u),
  those(/\p{sc=Myanmar}/u),
  those(/[\u3400-\u3410\u4e00-\u4f00\u3005-\u3007\u{20000}-\u{20010}]/u),
  those(/[\u2e80-\u2fd5\u3021-\u303b\uf900-\uf940\u{2f800}-\u{2f810}]/u),
  those(/[\u3041-\u30ff\u31f0-\u31ff\uff66-\uff9f\u{1b000}-\u{1b002}]/u),
  those(/[\u30a1-\u30fc]/u),
  those(/[\u3300-\u3357\u32d0-\u32fe\u{1f200}-\u{1f202}]/u),
  those(/\p{sc=New_Tai_Lue}|\p{sc=Tai_Tham}/u),
  [...SIGNS, ...'\u200b\u200c\u200d\u2060・、「」한국', '𝒳', '👩‍🚀'],
];
/**
 * Where ICU meets one of these signs first, which no dictionary has, it passes over all other signs of several languages that
 * follow. We only know those that often do.
 */
const PASSED_OVER =
  /[\u3031-\u3035\u309b\u309c\u30a0][^\s。]*?[^\u3031-\u3035\u309b\u309c\u30a0\u30fc\uff70\uff9e\uff9f_][\u30fc\uff70\uff9e\uff9f]/u;

/**
 * Where letters in a row end with a part of a character that has an accent, ICU says of none of their words that it is one.
 * When we look up a single word we don't read on to there if that is far away.
 */
const PART_WITH_ACCENT = /(?=\p{sc=Han})\P{Ideographic}[\p{M}\uff9e\uff9f]/u;
const isFar = (text) => text.length > 40;

test('random texts without spaces divide as in Chrome', () =>
  compare(
    many(20_000, () => mix(unspaced, 24)).filter(
      (t) => !PASSED_OVER.test(t) && !(isFar(t) && PART_WITH_ACCENT.test(t))
    ),
    `seed ${seed}`
  ));

test('long texts without spaces divide as in Chrome', () =>
  compare(
    many(300, () => mix(unspaced, 2) + mix(unspaced.slice(0, 6), 400)),
    `seed ${seed}`
  ));

test('the fast build asks the browser', async () => {
  const { fast } = await build(
    `
pub fn all(text: str, kind: segments.Kind) -> Vec<segments.Segment> { segments.all(text, kind) }
pub fn at(text: str, i: u64, kind: segments.Kind) -> Option<segments.Segment> { segments.at(text, i, kind) }
`,
    ['chars', 'segments']
  );
  assert.deepEqual(fast.all('It is. Yes', 'Sentence'), [
    { from: 0, to: 7, isWord: false },
    { from: 7, to: 10, isWord: false },
  ]);
  assert.deepEqual(fast.at('one two', 5, 'Word'), {
    from: 4,
    to: 7,
    isWord: true,
  });
  assert.equal(fast.at('one', 3, 'Character'), undefined);
});
