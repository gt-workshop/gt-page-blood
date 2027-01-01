// Texts in lower and upper case and in Unicode's normal forms in native code, beside JavaScript's own, which a JavaScript
// build uses.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { native } from '../../../tools/bloodjs/test/native.mjs';
import { Chance, seed } from './random.mjs';

const ways = {
  lower: (text) => text.toLowerCase(),
  upper: (text) => text.toUpperCase(),
  NFC: (text) => text.normalize('NFC'),
  NFD: (text) => text.normalize('NFD'),
  NFKC: (text) => text.normalize('NFKC'),
  NFKD: (text) => text.normalize('NFKD'),
};
const ask = native(
  String.raw`
/// What becomes of a text in one of the ways. Between its parts is half a character.
pub fn answer(question: str) -> str {
    let q = question.split("\u{1}")
    let parts = q[1].split("\u{2}")
    let t = script.Text.from_str(parts[0])
    for part in parts[1..] { t = t.plus_char(0xd83d).plus_str(part) }
    let out = match q[0] {
        "lower" => t.lower()
        "upper" => t.upper()
        "NFC" => t.normalized(.NFC)
        "NFD" => t.normalized(.NFD)
        "NFKC" => t.normalized(.NFKC)
        _ => t.normalized(.NFKD)
    }
    out.to_str()
}`,
  ['script']
);
/** Compares texts in every way. Blood knows a later Unicode than Node, where a few letters got their other case. */
function compare(texts) {
  for (const [name, way] of Object.entries(ways)) {
    const answers = ask(texts.map((text) => `${name}\u{1}${text}`));
    for (const [i, text] of texts.entries()) {
      const right = way(text.replaceAll('\u{2}', '\ud83d')).toWellFormed();
      if (answers[i] === right || /\p{Cn}/u.test(answers[i])) continue;
      const [given, wanted] = [[...answers[i]], [...right]];
      const at = wanted.findIndex((c, k) => c !== given[k]);
      const near = (all) => JSON.stringify(all.slice(at - 5, at + 5).join(''));
      assert.fail(
        `SEED=${seed}: ${name} gives ${near(given)} for ${near(wanted)}`
      );
    }
  }
}

// What parts the questions can't be in them.
const all = Array.from({ length: 0x10ffff }, (_, c) =>
  String.fromCodePoint(c)
).filter((c) => c > '\u{2}' && !/[\p{Cn}\p{Cs}]/u.test(c));
test('every character', () => compare(all));

test('random texts', () => {
  const chance = new Chance();
  const changing = all.filter(
    (c) =>
      c.normalize('NFKD') !== c ||
      c.toLowerCase() !== c ||
      c.toUpperCase() !== c
  );
  const marks = all.filter((c) => /\p{M}/u.test(c));
  const few = [...'aAeEiIoOuUσΣςßİıǆ ᄀ각ᅡᆨ\u0301\u0323\u0345ΐά½ﬁ１\u{2}.'];
  const texts = Array.from({ length: 5000 }, () =>
    Array.from({ length: 1 + chance.below(12) }, () =>
      chance.pick(chance.pick([few, few, few, changing, marks, all]))
    ).join('')
  );
  compare(texts);
});
