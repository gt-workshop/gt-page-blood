// What `\p{..}` matches in native code, beside JavaScript's own, which a JavaScript build uses. Each run tries some of the
// properties, and TIMES=50 all of them.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { native } from '../../../tools/bloodjs/test/native.mjs';
import { Chance, seed } from './random.mjs';

const chance = new Chance();
const more = Number(process.env.TIMES ?? 1);
const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
/** The pieces of a long text in a file of Blood. */
const pieces = (source, name) =>
  new RegExp(`const ${name}: str = """([^]*?)"""`)
    .exec(source)[1]
    .trim()
    .split(/\s+/);

const ask = native(
  String.raw`
/// A property, and for one of texts the texts to try.
pub fn answer(question: str) -> str {
    let q = question.split("\u{1}")
    if q.len() == 1 { return edges(q[0]) }
    let p = script.search.find_property_of_texts(q[0])
    let out = ""
    for text in q[1..] { out.push(if p.has(script.Text.from_str(text)) { "1" } else { "0" }) }
    out
}
/// Where the characters with a property start and end.
priv fn edges(property: str) -> str {
    let parts = property.split("=")
    let p = script.search.find_property(parts[0], if parts.len() > 1 { parts[1] } else { "" })
    let (out, was) = ("", false)
    for c: u32 in 0..0x110000 {
        if p.has(c) == was { continue }
        was = !was
        out.push("$c ")
    }
    out
}`,
  ['script']
);

const names = read('../pattern/property.blood');
const properties = [
  ...pieces(names, 'CATEGORIES').flatMap((name) => [
    name,
    `gc=${name}`,
    `General_Category=${name}`,
  ]),
  ...pieces(names, 'SCRIPTS').flatMap((name) =>
    ['sc', 'Script', 'scx', 'Script_Extensions'].map((of) => `${of}=${name}`)
  ),
  ...pieces(names, 'BINARY'),
];
const all = Array.from({ length: 0x110000 }, (_, c) => String.fromCodePoint(c));
/** The same by JavaScript. It doesn't know the name of a script that no character has. */
function edges(property) {
  let pattern;
  try {
    pattern = new RegExp(`\\p{${property}}`, 'u');
  } catch {
    return '';
  }
  let out = '';
  let was = false;
  for (const [c, text] of all.entries()) {
    if (pattern.test(text) === was) continue;
    was = !was;
    out += `${c} `;
  }
  return out;
}
test('characters with a property', () => {
  const asked = properties.filter(() => chance.is(0.02 * more));
  const answers = ask(asked);
  for (const [i, property] of asked.entries())
    assert.equal(answers[i], edges(property), `SEED=${seed}: ${property}`);
});

const emoji = all.filter((c) => /\p{Emoji}/u.test(c));
const tones = all.filter((c) => /\p{Emoji_Modifier}/u.test(c));
const letters = all.filter((c) => /\p{Regional_Indicator}/u.test(c));
/** All ways to write characters with tones, or with the sign that they are emoji. */
const written = (characters) =>
  characters.reduce(
    (ways, c, i) => {
      const after = ['', '\ufe0f'];
      if (i === 0 || i === characters.length - 1) after.push(...tones);
      const joiner = i ? '\u200d' : '';
      return ways.flatMap((way) => after.map((a) => way + joiner + c + a));
    },
    ['']
  );
test('texts that are emoji', () => {
  const groups = pieces(read('../search/table.blood'), 'JOINED');
  const joined = groups.map((group) => [...group.replace(/\d$/, '')]);
  for (let i = 0; i < 300 * more; i++) {
    const parts = [...chance.pick(joined)];
    parts[chance.below(parts.length)] = chance.pick(emoji);
    if (chance.is(0.2)) parts.reverse();
    joined.push(parts);
  }
  const texts = [
    ...emoji.flatMap((c) => written([c])),
    ...emoji.map((c) => `${c}\ufe0f\u20e3`),
    ...letters.flatMap((a) => letters.map((b) => a + b)),
    ...joined.flatMap(written),
    ...['gbeng', 'gbsct', 'gbwls', 'usca', 'gb'].map((land) =>
      [0x1f3f4, ...[...land].map((c) => 0xe0000 + c.charCodeAt(0)), 0xe007f]
        .map((c) => String.fromCodePoint(c))
        .join('')
    ),
    ...[...'abc1 \u200d\ufe0f'],
  ];
  const kinds = pieces(names, 'OF_TEXTS');
  const answers = ask(kinds.map((kind) => [kind, ...texts].join('\u{1}')));
  for (const [i, kind] of kinds.entries()) {
    const pattern = new RegExp(`^\\p{${kind}}$`, 'v');
    const wrong = texts.filter(
      (text, k) => pattern.test(text) !== (answers[i][k] === '1')
    );
    assert.deepEqual(wrong, [], `SEED=${seed}: ${kind}`);
  }
  const found = texts.filter((_, k) => answers.at(-1)[k] === '1');
  assert(new Set(found).size > 3900, `only ${found.length} emoji`);
});
