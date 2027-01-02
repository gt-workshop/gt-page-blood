// Random paragraphs in Chrome and in ours: they have the same lines, every character is in the same place, and every point and
// part of the text gives the same answer. SEEDS=new tries others, and SEED=<the seed that was printed> tries those again.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { isNew, seedOr } from '../../../../tools/bloodjs/test/seeds.mts';
import { openChrome } from './chrome.mjs';
import { compare, describe } from './compared.mjs';
import { build } from './ours.mjs';
import {
  ALL,
  LANGUAGES,
  NONE,
  paragraphOf,
  randomFrom,
} from './paragraphs.mjs';

const seed = seedOr(1);
/**
 * Which part of the paragraphs that nobody has tried yet may differ. One of some thousands still has something rare, and the
 * log names it. A new mistake is in far more.
 */
const MAY_DIFFER = isNew ? 1 / 200 : 0;
/** How many pixels there are to a point. Windows has screens with parts of one. */
const scalesOf = ({ moves }) => (moves ? [1, 2] : [1, 1.25, 1.5, 2]);
const dir = mkdtempSync(join(tmpdir(), 'lines-'));
const chromes = {};
let program;

before(async () => {
  program = build('lines.native.trial.main', join(dir, 'trial'));
  for (const scale of scalesOf({})) chromes[scale] = await openChrome(scale);
});
after(async () => {
  for (const chrome of Object.values(chromes)) await chrome.close();
  rmSync(dir, { recursive: true });
});

async function expectSame(t, paragraphs, scale = 2, mayDiffer = 0) {
  const found = await compare(program, chromes[scale], paragraphs, scale);
  const differences = found.flatMap((difference, i) =>
    difference ? [`number ${i}: ${describe(paragraphs[i], difference)}`] : []
  );
  const same = paragraphs.length - differences.length;
  t.diagnostic(`${same} of ${paragraphs.length} are the same`);
  const said = differences.slice(0, 5).join('\n');
  assert.ok(differences.length <= paragraphs.length * mayDiffer, said);
  if (said) t.diagnostic(`with SEED=${seed}, ${said}`);
}

/** Their words have no spaces between them, so only a dictionary knows where most of their lines may end. */
const UNSPACED = ['chinese', 'japanese', 'thai', 'lao', 'khmer', 'burmese'];

const KINDS = {
  'our fonts': { ...ALL, languages: ['latin', 'greek', 'cyrillic'] },
  'other scripts': {
    ...NONE,
    languages: Object.keys(LANGUAGES),
    spans: true,
    spaces: true,
    aligns: true,
    breaks: true,
    rtl: true,
  },
  'words without spaces between them': {
    ...NONE,
    languages: UNSPACED,
    alone: true,
    spans: true,
    spaces: true,
  },
  'a cursor that moves': {
    ...NONE,
    languages: Object.keys(LANGUAGES),
    spans: true,
    boxes: true,
    breaks: true,
    spacing: true,
    aligns: true,
    rtl: true,
    moves: true,
  },
};
for (const [name, kinds] of Object.entries(KINDS))
  for (const scale of scalesOf(kinds))
    test(`200 paragraphs with ${name} and ${scale} pixels to a point, from seed ${seed}`, (t) => {
      const r = randomFrom(seed + scale);
      const list = Array.from({ length: 200 }, () => paragraphOf(r, kinds));
      return expectSame(t, list, scale, MAY_DIFFER);
    });

test('words without spaces between them, in every width', (t) => {
  const plain = paragraphOf(randomFrom(1), NONE);
  const look = {
    ...plain.look,
    ...{ family: 0, size: 16, weight: 400, spacing: 0, italic: false },
    ...{ height: 1.5, tabular: false, ligatures: true, forms: [] },
  };
  const list = UNSPACED.flatMap((language) => LANGUAGES[language]).flatMap(
    (text) =>
      Array.from({ length: 50 }, (_, i) => ({
        ...plain,
        ...{ width: i * 12, look, parts: [{ text }] },
        questions: [{ range: [0, text.length] }],
      }))
  );
  return expectSame(t, list);
});

test('names of documents in Arabic, Persian, Urdu, Hebrew, Armenian and Malayalam, as the screens show them', (t) => {
  const names = [
    'رسالة إلى آدا',
    'گزارش سالانه',
    'چند یادداشت کوتاه',
    'میری پہلی تحریر',
    'ٹوپی اور کتاب',
    'מכתב לעדה',
    'טיוטה ראשונה',
    'Նամակ ուսուցիչներին',
    'നിങ്ങൾക്കും ഒരു കുക്ക്',
    'സ്വന്തം കുറിപ്പുകളും മാറ്റം വരുത്തലും',
  ];
  // Sizes, weights and the space between letters, for lists and for titles.
  const looks = [
    [13, 450, 0],
    [13, 550, 0],
    [12, 500, 0],
    [13, 600, -0.13],
    [32, 600, -1.376],
    [40.6, 600, -1.7458],
    [48, 600, -2.064],
  ];
  const plain = paragraphOf(randomFrom(1), NONE);
  const list = names.flatMap((text) =>
    looks.map(([size, weight, spacing]) => ({
      ...plain,
      width: 1000,
      look: {
        ...plain.look,
        ...{ family: 0, size, weight, spacing, italic: false, height: 1.4 },
        ...{ tabular: false, ligatures: true, forms: [], wraps: false },
      },
      parts: [{ text }],
      questions: [{ range: [0, text.length] }],
    }))
  );
  return expectSame(t, list);
});
