// The fast build asks the browser, and a native program has to say the same.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { build } from '../../../tools/bloodjs/test/build.mjs';
import { native } from '../../../tools/bloodjs/test/native.mjs';
import { seedOr } from '../../../tools/bloodjs/test/seeds.mts';

const ask = native(
  `
/// For every kind a line with the end of each segment, and \`w\` after that of a word. A \`!\` says that looking one up
/// gives something else.
pub fn answer(text: str) -> str {
    let out = ""
    for kind in [segments.Kind.Character, .Word, .Sentence] {
        for s in segments.all(text, kind) {
            out.push("\${s.to}")
            if s.is_word { out.push("w") }
            for i in s.from..s.to { if segments.at(text, i, kind) != .Some(s) { out.push("!") } }
            out.push(" ")
        }
        out.push("\\n")
    }
    out
}
`,
  ['chars', 'segments']
);

const KINDS = ['grapheme', 'word', 'sentence'].map(
  (granularity) => new Intl.Segmenter('en-US', { granularity })
);

// ICU divides these with dictionaries, and our code guesses.
const UNSPACED =
  /[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\u3031-\u3035\u309b\u309c\u30a0\u30fc\uff70\p{sc=Thai}\p{sc=Lao}\p{sc=Khmer}\p{sc=Myanmar}]/u;
const isGuess = (text, end) =>
  UNSPACED.test(String.fromCodePoint(text.codePointAt(end) ?? 32)) &&
  UNSPACED.test([...text.slice(Math.max(end - 2, 0), end)].at(-1));

/** The ends of the segments of each kind, as the browser and as native code has them. */
function ends(texts) {
  return ask(texts).map((answer, n) => {
    const text = texts[n];
    const places = new Map([[0, 0]]);
    let [bytes, units] = [0, 0];
    for (const c of text)
      places.set((bytes += Buffer.byteLength(c)), (units += c.length));
    const lines = answer.split('\n');
    return KINDS.map((kind, k) => ({
      real: Array.from(
        kind.segment(text),
        (s) => `${s.index + s.segment.length}${s.isWordLike ? 'w' : ''}`
      ),
      ours: lines[k]
        .split(' ')
        .slice(0, -1)
        .map((end) => end.replace(/^\d+/, (n) => places.get(Number(n)))),
    }));
  });
}

function compare(texts, note) {
  ends(texts).forEach((kinds, n) =>
    kinds.forEach(({ real, ours }, k) => {
      const sure = (list) =>
        k === 1
          ? list.filter((end) => !isGuess(texts[n], parseInt(end)))
          : list.filter((end) => end);
      assert.deepEqual(
        sure(ours),
        sure(real),
        `${['characters', 'words', 'sentences'][k]} of ${JSON.stringify(texts[n])}, ${note}`
      );
    })
  );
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

test('every character joins its neighbors as in the browser', () => {
  // Of Chinese and Korean characters, which are many, a few.
  const some = assigned.filter(
    (c, n) => n % 50 === 0 || !/[\p{sc=Han}\uac00-\ud7a3]/u.test(c)
  );
  compare(
    some.map(
      (c) => `a${c}b 1${c}${c}2. ${c}\u0301A? ${c}\u200d${c} ${c}'${c} a.${c}a`
    ),
    'every character'
  );
});

const seed = seedOr(1);
let state = seed;
function random(n) {
  state = (Math.imul(state, 1103515245) + 12345) >>> 0;
  return Math.floor((state / 2 ** 32) * n);
}
const pick = (list) => list[random(list.length)];

const those = (pattern) => assigned.filter((c) => pattern.test(c));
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
  Array.from('aAéÉяß1٣ \n\r\t.,:;!?…。\'"’“”()«»_-–/@\u00a0\u2028\u0085\u0301'),
  ['a.b', 'U.S.', '3.14', 'don’t', 'צה"ל', '👩‍🚀', '🇫🇷', '\r\n', '한국'],
  ['我们', 'ไทย', '. ', '.) A', '? b', '...', ' “', '1,000', 'a_b'],
];

test('random texts divide as in the browser', () => {
  const texts = Array.from({ length: 20_000 }, () => {
    const few = Array.from({ length: 1 + random(3) }, () => pick(pools));
    return Array.from({ length: 1 + random(24) }, () =>
      pick(random(6) ? pick(few) : pick(pools))
    ).join('');
  });
  compare(texts, `seed ${seed}`);
});

test('most guesses about scripts without spaces are right', () => {
  // The first article of the Universal Declaration of Human Rights.
  const texts = {
    Chinese:
      '人人生而自由，在尊严和权利上一律平等。他们赋有理性和良心，并应以兄弟关系的精神相对待。',
    Japanese:
      'すべての人間は、生れながらにして自由であり、かつ、尊厳と権利とについて平等である。人間は、理性と良心とを授けられており、互いに同胞の精神をもって行動しなければならない。',
    Thai: 'มนุษย์ทั้งหลายเกิดมามีอิสระและเสมอภาคกันในเกียรติศักดิ์และสิทธิ ต่างมีเหตุผลและมโนธรรม และควรปฏิบัติต่อกันด้วยเจตนารมณ์แห่งภราดรภาพ',
  };
  const found = ends(Object.values(texts)).map(([, { real, ours }]) => {
    const right = ours.filter((end) => real.includes(end)).length;
    return (2 * right) / (ours.length + real.length);
  });
  for (const [n, name] of Object.keys(texts).entries())
    assert.ok(found[n] > 0.8, `${name}: ${found[n]}`);
});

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
