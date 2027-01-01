// Writes scripts_table.blood: which scripts every character is used in, as Blink asks ICU for them in
// script_run_iterator.cc. It reads the data files of the Unicode version that the Node running it has:
//
//   node packages/lines/scripts/writing.mjs            from unicode.org
//   node packages/lines/scripts/writing.mjs ~/ucd      from a folder that has the files
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const version = process.versions.unicode;
const folder = process.argv[2];
const text = (file) =>
  folder
    ? readFileSync(join(folder, file), 'utf8')
    : fetch(`https://www.unicode.org/Public/${version}.0/ucd/${file}`).then(
        (answer) => answer.text()
      );

// Blink prefers the script with the lower number in ICU, which are these first, and then the others by their short names.
const OLD =
  `Zyyy Zinh Arab Armn Beng Bopo Cher Copt Cyrl Dsrt Deva Ethi Geor Goth Grek
  Gujr Guru Hani Hang Hebr Hira Knda Kana Khmr Laoo Latn Mlym Mong Mymr Ogam Ital Orya Runr Sinh Syrc Taml Telu Thaa
  Thai Tibt Cans Yiii Tglg Hano Buhd Tagb Brai Cprt Limb Linb Osma Shaw Tale Ugar`.split(
    /\s+/
  );
const rank = (name) => {
  const place = OLD.indexOf(name);
  return place < 0 ? name : String.fromCharCode(1, place);
};
const byRank = (a, b) => (rank(a) < rank(b) ? -1 : rank(a) > rank(b) ? 1 : 0);

// The long names of Scripts.txt, by what ScriptExtensions.txt calls them.
const aliases = new Map(
  [
    ...(await text('PropertyValueAliases.txt')).matchAll(
      /^sc ; (\w+)\s*; (\w+)/gm
    ),
  ].map(([, short, long]) => [long, short])
);

/** Every line of a data file: the first and the last character, and what is said about them. */
function* lines(file) {
  for (const [, first, last, value] of file.matchAll(
    /^(\w+)(?:\.\.(\w+))?\s*;\s*([^#\n]+?)\s*(?:#|$)/gm
  ))
    yield {
      first: parseInt(first, 16),
      last: parseInt(last ?? first, 16),
      value,
    };
}

// Hiragana and Katakana count as one.
const joined = (name) => (name === 'Kana' || name === 'Hrkt' ? 'Hira' : name);
const primary = new Array(0x110000);
for (const { first, last, value } of lines(await text('Scripts.txt')))
  primary.fill(joined(aliases.get(value) ?? value), first, last + 1);
const extensions = new Map();
for (const { first, last, value } of lines(await text('ScriptExtensions.txt')))
  for (let c = first; c <= last; c++) extensions.set(c, value.split(/\s+/));

/** The scripts of a character, in the order in which Blink looks at them. */
function scripts(c) {
  const own = primary[c];
  const all = [...new Set((extensions.get(c) ?? [own]).map(joined))].sort(
    byRank
  );
  if (own === 'Hira' || all[0] === own) return own === 'Hira' ? [own] : all;
  if (own !== 'Zinh' && own !== 'Zyyy')
    return [own, ...all.filter((name) => name !== own)];
  // Latin is only preferred when there is no other.
  const [first, ...rest] = [
    ...all.filter((name) => name !== 'Latn'),
    ...all.filter((name) => name === 'Latn'),
  ];
  if (own === 'Zyyy') return all.length === 1 ? [own, first] : [first, ...rest];
  return [own, first, ...rest];
}

const names = ['Zyyy', 'Zinh', 'Latn', 'Hebr'];
const number = (name) => {
  if (!names.includes(name)) names.push(name);
  return names.indexOf(name);
};
// The sets of signs that belong to no script alone come first.
const isSign = (c) => primary[c] === 'Zyyy' || primary[c] === 'Zinh';
const found = { signs: [], letters: [] };
const places = [];
for (let c = 0; c < primary.length; c++) {
  // A character that doesn't exist yet counts as those before it.
  if (!primary[c]) continue;
  const list = isSign(c) ? found.signs : found.letters;
  const key = scripts(c).map(number).join(', ');
  if (!list.includes(key)) list.push(key);
  const last = places.at(-1);
  if (last?.list !== list || last.key !== key) places.push({ c, list, key });
}
const sets = [...found.signs, ...found.letters];
const runs = places.map(
  ({ c, list, key }) =>
    c * 512 +
    list.indexOf(key) +
    (list === found.letters ? found.signs.length : 0)
);
if (names.length > 255 || sets.length > 511) throw new Error('Too many.');

function rows(items) {
  const out = ['   '];
  for (const item of items) {
    if (out.at(-1).length + item.length + 2 > 120) out.push('   ');
    out[out.length - 1] += ` ${item},`;
  }
  return out.join('\n');
}
const starts = sets.map(
  (_, i) => sets.slice(0, i).join(', ').split(', ').filter(Boolean).length
);
const all = sets.join(', ').split(', ');
const numbers = (list) => list.split(' ').map(number).join(', ');

writeFileSync(
  new URL('../scripts_table.blood', import.meta.url),
  `/// Written by \`scripts/writing.mjs\` from Unicode ${version}. Don't edit it.
///
/// Every script has a number: 0 for what all use, 1 for what belongs to the letter before it, 2 is Latin, 3 is Hebrew.
/// \`SCRIPT_RUNS\` has where each run of characters with the same scripts starts, times 512, plus the number of these
/// scripts. \`SCRIPT_SETS\` has all of them, one after the other, and \`SCRIPT_STARTS\` where each one starts there.
namespace lines

priv const SCRIPT_RUNS: [u32; ${runs.length}] = [
${rows(runs.map(String))}
]

priv const SCRIPT_STARTS: [u16; ${sets.length + 1}] = [
${rows([...starts, all.length].map(String))}
]

priv const SCRIPT_SETS: [u8; ${all.length}] = [
${rows(all)}
]

/// What ISO 15924 calls each script, in four letters.
priv const SCRIPT_NAMES: str = "${names.join('')}"

/// How many of these sets are those of signs that belong to no script alone. They come first.
priv const SIGN_SETS: u64 = ${found.signs.length}

/// Those whose letters are joined, as Blink has them.
priv const JOINED: [u8; 7] = [${numbers('Arab Rohg Mand Mong Nkoo Phag Syrc')}]
/// Those in which digits and signs are drawn as they are in Latin.
priv const LIKE_LATIN: [u8; 7] = [${numbers('Grek Cyrl Hani Hira Bopo Hang Yiii')}]
/// Others whose letters look the same whatever stands beside them.
priv const PLAIN: [u8; 6] = [${numbers('Hebr Armn Geor Ethi Thai Laoo')}]
/// Those of Chinese and Japanese.
priv const HAN: [u8; 3] = [${numbers('Hani Hira Bopo')}]
/// All those that use the brackets of Chinese and Japanese.
priv const EASTERN: [u8; 5] = [${numbers('Bopo Hani Hang Hira Yiii')}]
`
);
console.log(
  `${runs.length} runs of characters, ${sets.length} sets of ${names.length} scripts`
);
