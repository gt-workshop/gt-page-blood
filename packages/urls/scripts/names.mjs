// Writes names/table.blood from what the Node that runs it takes for a name of a server, so that native code and browsers
// agree on every character:
//
//   node packages/urls/scripts/names.mjs
import { writeFileSync } from 'node:fs';

/** Whether this is one or more parts of a name. */
const isName = (text) => URL.canParse(`https://${text}`);

// The number of each kind, as in `urls.Kind`.
const [LEFT, RIGHT, DIGIT, ARABIC_DIGIT, MARK, OTHER] = [0, 1, 2, 3, 4, 5];
// What a character is for the joiners, besides its kind.
const [JOINS_NEXT, JOINS_LAST, IS_CLEAR, KILLS_VOWEL] = [8, 16, 32, 64];

/** The kind of a character, if it can stand in a name at all. */
function kindOf(c) {
  if (!isName(`א${c}א`)) return isName(`a${c}a`) ? LEFT : undefined;
  // Beside a part that is written to the left, one that is written to the right follows the rules too.
  if (!isName(`a${c}a.א`)) return isName(`${c}א`) ? RIGHT : ARABIC_DIGIT;
  if (!isName(`א${c}`)) return OTHER;
  return isName(`א${c}٠`) ? MARK : DIGIT;
}
function joinsOf(c) {
  const kills = isName(`a${c}\u200da`) || isName(`א${c}\u200dא`);
  // Two letters that join on both sides, one for each direction.
  const beside = (test) => ['ب', 'ᠠ'].some((letter) => isName(test(letter)));
  const next = !kills && beside((letter) => `${c}\u200c${letter}`);
  const last = beside((letter) => `${letter}\u200c${c}`);
  const isClear = !last && beside((letter) => `${letter}\u200c${c}${letter}`);
  return (
    next * JOINS_NEXT +
    last * JOINS_LAST +
    isClear * IS_CLEAR +
    kills * KILLS_VOWEL
  );
}

const ranges = [];
let now = LEFT;
for (let c = 0x80; c < 0x110000; c++) {
  // Half of a surrogate pair is no character, and the joiners have rules of their own.
  if ((c >= 0xd800 && c <= 0xdfff) || c === 0x200c || c === 0x200d) continue;
  const text = String.fromCodePoint(c);
  const kind = kindOf(text);
  // Nothing has to be known of what never stands in a name.
  if (kind === undefined) continue;
  const next = kind + joinsOf(text);
  if (next !== now) ranges.push(c * 128 + next);
  now = next;
}

const lines = [];
let line = '   ';
for (const range of ranges) {
  const item = ` ${range},`;
  if (line.length + item.length > 120) {
    lines.push(line);
    line = '   ';
  }
  line += item;
}
lines.push(line);

writeFileSync(
  new URL('../names/table.blood', import.meta.url),
  `/// Written by \`scripts/names.mjs\` from Unicode ${process.versions.unicode}. Don't edit it.
namespace urls

/// Where each run of characters begins that count as the same in a name, times 128, plus what they are. See [[Kind]].
priv const RUNS: [u32; ${ranges.length}] = [
${lines.join('\n')}
]
`
);
console.log(`${ranges.length} runs`);
