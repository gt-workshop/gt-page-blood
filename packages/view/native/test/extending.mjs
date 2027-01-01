// How Shift with the keys that move goes on with what somebody has selected of what the program says, as sessions with a name.
//
// Nobody will notice these differences from Chrome, so no page here shows them:
// - By letters, Chrome never gets over a picture in a line, and needs two keys for a field.
// - Where nothing but text comes that nobody can select, Chrome selects one more line break. Within a line it takes a key to get
//   over such text.
// - From below, Chrome passes over a whole text that ends with a line feed.
// - Back by words, Chrome doesn't get out of a button.
// - Two clicks on a word that goes on in a label without a space take both in Chrome, and only one of them in ours. Two clicks on
//   an emoji that is the first thing in an element take what is before it along.
// - When somebody has clicked behind a label at the end of a line, Chrome goes up and down from the right of its border, and
//   ours from the end of what it says.
// - In Khmer and Burmese, Chrome also stops inside of what ICU takes for one letter.
import { randomFrom } from '../../../lines/native/test/paragraphs.mjs';
import { key, mouse, show } from './pages.mjs';
import {
  block,
  DIALOG,
  drag,
  LIST,
  part,
  play,
  textOf,
  three,
  twice,
} from './selecting.mjs';

/** Presses the keys one after the other. With a number before it, one is pressed so many times. */
const keys = (...names) =>
  names.flatMap((name) =>
    typeof name === 'string'
      ? [key(name)]
      : Array.from({ length: name[0] }, () => key(name[1]))
  );
const [RIGHT, LEFT] = ['Shift+ArrowRight', 'Shift+ArrowLeft'];
const [DOWN, UP] = ['Shift+ArrowDown', 'Shift+ArrowUp'];
const [WORD, WORD_BACK] = ['Shift+Alt+ArrowRight', 'Shift+Alt+ArrowLeft'];
const [PART_DOWN, PART_UP] = ['Shift+Alt+ArrowDown', 'Shift+Alt+ArrowUp'];
const [LINE_END, LINE_START] = [
  'Shift+Meta+ArrowRight',
  'Shift+Meta+ArrowLeft',
];
const [LAST, FIRST] = ['Shift+Meta+ArrowDown', 'Shift+Meta+ArrowUp'];

const TEXTS = [
  block(0, 'h3', 'first', 'The first words '),
  part(1, 'b', 'are bold'),
  part(1, 'span', ' and more.'),
  block(0, 'div', 'nobody', 'Nobody selects this.', { class: 'none' }),
  block(0, 'h3', 'second', 'Second text here'),
  block(
    0,
    'h3',
    'long',
    'A long text that goes on and on, so that it takes more than one line here.',
    { class: 'narrow' }
  ),
  block(0, 'div', 'last', 'The end'),
];
const MIXED = [
  block(0, 'div', 'first', 'one two '),
  part(1, 'span', 'label', { class: 'letter' }),
  part(1, 'span', ' three'),
  block(0, 'button', 'press', 'Press'),
  block(0, 'div', 'row', '', { class: 'row' }),
  block(1, 'span', 'left', 'Left part'),
  block(1, 'span', 'right', 'Right part'),
  block(0, 'pre', 'code', 'code\n\nmore'),
  block(0, 'div', 'last', 'The end'),
];
const LABELS = [
  block(0, 'div', 'above', 'Above it all of this is one line.'),
  block(0, 'div', 'labels', 'one '),
  part(1, 'span', 'a label', { class: 'letter' }),
  part(1, 'span', ' two '),
  part(1, 'span', 'another', { class: 'letter' }),
  block(0, 'div', 'below', 'Below it all of this is one line.'),
];
const BREAKS = [
  block(0, 'div', 'first', 'one two'),
  part(1, 'br', ''),
  part(1, 'span', 'three four'),
  part(1, 'br', ''),
  part(1, 'br', ''),
  part(1, 'span', 'five'),
  part(1, 'br', ''),
  block(0, 'pre', 'code', 'six\n\n  seven eight'),
  block(0, 'div', 'last', 'nine'),
];
/** The lines are “one two   ”, “threethreethree ” and “fourfourfour end”. No space is gone where one goes on in the next. */
const KEPT = [
  block(0, 'pre', 'above', 'abcdefghijklmno'),
  block(0, 'pre', 'kept', 'one two   threethreethree fourfourfour end', {
    class: 'narrow',
  }),
  block(0, 'pre', 'below', 'ABCDEFGHIJKLMNO'),
];
export const sessions = () => [
  play(
    'letters to the right',
    TEXTS,
    twice('first', 40, 10),
    keys([8, RIGHT], [4, LEFT])
  ),
  play(
    'letters to the left',
    TEXTS,
    twice('first', 40, 10),
    keys([5, LEFT], [3, RIGHT])
  ),
  play(
    'letters after a drag to the right',
    TEXTS,
    drag([
      ['first', 40, 10],
      ['first', 90, 10],
    ]),
    keys([3, RIGHT], [3, LEFT])
  ),
  play(
    'letters after a drag to the left',
    TEXTS,
    drag([
      ['first', 90, 10],
      ['first', 40, 10],
    ]),
    keys([3, RIGHT], [3, LEFT])
  ),
  play(
    'letters after three clicks',
    TEXTS,
    three('first', 40, 10),
    keys([3, RIGHT], [4, LEFT])
  ),
  play('lines', TEXTS, twice('first', 40, 10), keys([6, DOWN], [8, UP])),
  play(
    'words',
    TEXTS,
    twice('second', 20, 10),
    keys([5, WORD], [7, WORD_BACK])
  ),
  play(
    'ends of a line and of everything',
    TEXTS,
    twice('first', 40, 10),
    keys(LINE_END, LINE_START, LAST, FIRST)
  ),
  play(
    'ends of a line that goes on in the next one',
    TEXTS,
    twice('long', 20, 30),
    keys(LINE_END, LINE_START, PART_DOWN, PART_DOWN, PART_UP, PART_UP, PART_UP)
  ),
  play(
    'down from where a line goes on in the next one',
    KEPT,
    drag([
      ['kept', 30, 10],
      ['kept', 0, 30],
    ]),
    keys(LINE_END, [2, DOWN], [3, UP])
  ),
  play(
    'up from where a line goes on in the next one',
    KEPT,
    drag([
      ['kept', 30, 50],
      ['kept', 149, 10],
    ]),
    keys(LINE_START, LEFT, RIGHT, DOWN, UP, [3, DOWN])
  ),
  play(
    'lines that are shorter than the one above',
    KEPT,
    drag([
      ['above', 100, 10],
      ['above', 120, 10],
    ]),
    keys([4, DOWN], [5, UP])
  ),
  play(
    'the keys for ends and pages',
    TEXTS,
    twice('first', 40, 10),
    keys('Shift+End', 'Shift+Home', 'Shift+PageDown', 'Shift+PageUp')
  ),
  play(
    'keys without Shift',
    TEXTS,
    twice('first', 40, 10),
    keys(
      'ArrowRight',
      RIGHT,
      'ArrowDown',
      DOWN,
      'Alt+ArrowRight',
      'Meta+ArrowRight',
      'Escape',
      'End',
      LEFT
    )
  ),
  play(
    'nothing is selected',
    TEXTS,
    [mouse('down', 'first', 40, 10), mouse('up', 'first', 40, 10)],
    keys(RIGHT, DOWN, LINE_END, WORD)
  ),
  play(
    'the keys with Control',
    TEXTS,
    twice('second', 20, 10),
    keys(
      ...['f', 'b', 'n', 'p', 'e', 'a', 'v'].map(
        (letter) => `Control+Shift+${letter}`
      )
    )
  ),
  play(
    'everything is selected',
    TEXTS,
    keys('Meta+a', RIGHT, DOWN, WORD, LEFT, UP, LINE_START, 'Shift+End')
  ),

  play(
    'letters through a label and a button',
    MIXED,
    twice('first', 10, 10),
    keys([26, RIGHT])
  ),
  play(
    'letters from within a label',
    MIXED,
    drag([
      ['first', 60, 10],
      ['first', 70, 10],
    ]),
    keys([12, RIGHT])
  ),
  play(
    'words through a label and a button',
    MIXED,
    twice('first', 10, 10),
    keys([8, WORD], [4, WORD_BACK])
  ),
  play(
    'lines of all kinds',
    MIXED,
    twice('first', 10, 10),
    keys([8, DOWN], [8, UP])
  ),
  play(
    'letters back into a row',
    MIXED,
    twice('code', 10, 10),
    keys([8, LEFT])
  ),
  play(
    'letters out of a part of a row',
    MIXED,
    twice('left', 10, 10),
    keys([12, RIGHT])
  ),
  play(
    'ends in a row',
    MIXED,
    twice('left', 10, 10),
    keys(LINE_END, LINE_END, DOWN, UP)
  ),

  play(
    'lines beside a label',
    LABELS,
    twice('above', 30, 10),
    keys([5, DOWN], [5, UP])
  ),
  play(
    'lines above a label',
    LABELS,
    twice('above', 50, 10),
    keys([3, DOWN], [3, UP])
  ),
  play(
    'lines from a label',
    LABELS,
    drag([
      ['above', 2, 10],
      ['labels', 60, 14],
    ]),
    keys([2, DOWN], [3, UP])
  ),
  play(
    'ends from a label',
    LABELS,
    drag([
      ['above', 2, 10],
      ['labels', 60, 14],
    ]),
    keys(LINE_END, LINE_START, 'Control+Shift+e', 'Control+Shift+a')
  ),
  play(
    'ends back from a label',
    LABELS,
    drag([
      ['below', 2, 10],
      ['labels', 60, 14],
    ]),
    keys(LINE_START, LINE_END)
  ),

  play(
    'letters over line breaks',
    BREAKS,
    twice('first', 40, 10),
    keys([4, RIGHT], [3, WORD], [6, RIGHT])
  ),
  play(
    'words over line breaks',
    BREAKS,
    twice('first', 40, 10),
    keys([14, WORD], [14, WORD_BACK])
  ),
  play(
    'lines with breaks',
    BREAKS,
    twice('first', 40, 10),
    keys([10, DOWN], [10, UP])
  ),
  play(
    'letters back over line breaks',
    BREAKS,
    drag([
      ['last', 10, 10],
      ['last', 2, 10],
    ]),
    keys([8, LEFT], [10, WORD_BACK])
  ),
  play(
    'paragraphs between breaks',
    BREAKS,
    twice('first', 10, 30),
    keys('Control+Shift+e', 'Control+Shift+a', [3, PART_DOWN], PART_UP)
  ),

  play(
    'lines of a list that scrolls',
    LIST,
    twice('row 0', 10, 10),
    keys([5, DOWN], [3, UP])
  ),
  play(
    'ends of a list that scrolls',
    LIST,
    twice('row 0', 10, 10),
    keys('Shift+End', 'Shift+Home')
  ),
  play(
    'back into a list that scrolls',
    LIST,
    twice('after', 10, 10),
    keys([3, UP], FIRST)
  ),

  play(
    'nothing behind a dialog',
    DIALOG,
    twice('words', 10, 10),
    keys([5, DOWN], LAST, [6, UP], FIRST)
  ),
  play(
    'after the page has changed',
    TEXTS,
    twice('second', 20, 10),
    show(TEXTS.filter(({ name }) => name !== 'second')),
    keys(RIGHT, DOWN)
  ),
];

const KEYS = [
  ...[RIGHT, RIGHT, LEFT, LEFT, DOWN, DOWN, UP, UP],
  ...[WORD, WORD, WORD_BACK, WORD_BACK, PART_DOWN, PART_UP],
  ...[LINE_END, LINE_START, LAST, FIRST, 'Shift+End', 'Shift+Home'],
  ...['Control+Shift+a', 'Control+Shift+e'],
];
/** See above for why there is no Khmer or Burmese. */
const words = (r, most) =>
  textOf(r, most).replace(/[\u1000-\u109f\u1780-\u17ff]+/g, 'word');
/** A text with labels and line breaks in it. Something always comes after a label in its line. */
function paragraph(r, depth, name) {
  const tag = r.of(['div', 'div', 'h3', 'h4', 'pre']);
  const text =
    tag === 'pre'
      ? `${words(r, 3)}\n${r.of(['', '\n'])}${words(r, 3)}`
      : words(r);
  const look = r.of(['', '', '', 'narrow', 'roomy', 'centered']);
  const out = [block(depth, tag, name, text, { class: look })];
  for (let n = r.below(4); n > 0; n--) {
    const isLabel = r.chance(0.25);
    const isBelow = r.chance(0.2);
    if (isBelow) out.push(part(depth + 1, 'br', ''));
    const before = isBelow ? 'below ' : isLabel ? ' ' : r.of(['', ' ']);
    if (isLabel && before === ' ') out.push(part(depth + 1, 'span', ' '));
    const said = `${isLabel ? before.trimStart() : before}${words(r, 3)}${r.of(['', ' '])}`;
    const tag = r.of(['b', 'span', 'code']);
    out.push(part(depth + 1, tag, said, { class: isLabel ? 'letter' : '' }));
    if (isLabel) out.push(part(depth + 1, 'span', ' on'));
  }
  return out;
}
/** Somebody who selects something on a page by chance, and goes on with the keys. */
export function randomKeys(seed) {
  const r = randomFrom(seed);
  const page = Array.from({ length: 2 + r.below(4) }, (_, i) =>
    r.chance(0.2)
      ? [
          block(0, 'div', `row ${i}`, '', { class: 'row' }),
          ...[1, 2].map((n) => paragraph(r, 1, `part ${n} of ${i}`)),
        ].flat()
      : paragraph(r, 0, `e${i}`)
  );
  const at = () => ['', r.below(500), r.below(300)];
  return play(
    `keys with seed ${seed}`,
    page,
    ...Array.from({ length: 5 }, () => [
      r.chance(0.5) ? twice(...at()) : drag([at(), at()]),
      Array.from({ length: 3 + r.below(6) }, () => key(r.of(KEYS))),
    ]).flat(2)
  );
}
