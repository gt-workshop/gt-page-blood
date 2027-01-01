// Pages that change while they are shown. Our window keeps what is the same in the layout before, so the places have to be
// those that Chrome comes to, whatever was there first.
import { named, session, show } from './pages.mjs';

const CSS = `
  .tight { width: 180px } .loose { width: 420px }
  .line { display: flex; gap: 6px } .wrap { display: flex; flex-wrap: wrap; gap: 6px } .middle { align-items: center }
  .col { display: flex; flex-direction: column; gap: 5px } .grow { flex: 1; min-width: 0 } .still { flex: none }
  .cut { overflow: hidden; white-space: nowrap; text-overflow: ellipsis }
  .over { margin: -5px 0; padding: 6px 3px } .up { margin-top: -7px } .part { padding: 3% 5% }
  .menu { position: absolute; left: 20px; top: 220px; max-width: 300px; padding: 4px; border: 1px solid #888 }
  .note { padding: 8px 10px; border: 1px solid #ccc }
`;
const LONG = 'Words that go on for a while, and then for a little longer';
/** An element with a name, a class and perhaps a text. */
const box = (depth, name, classes = '', text = '', tag = 'div') =>
  named(depth, tag, name, { class: classes, text });
const play = (name, ...pages) =>
  session(
    pages.map((page) => show(page)),
    { css: CSS, name }
  );

/** A button with an icon and a long text, which is a row that is as wide as what is in it. */
const button = (around, text) => [
  box(0, 'around', around),
  box(1, 'button', 'line', '', 'button'),
  box(2, 'icon', 'still', 'x', 'span'),
  box(2, 'text', 'cut grow', text, 'span'),
  box(1, 'below', '', 'Below'),
];
/** Small things in a menu, which go on in the next line. */
const menu = (names) => [
  box(0, 'menu', 'menu'),
  box(1, 'some', 'wrap'),
  ...names.map((name) => box(2, name, 'note', `The ${name} one`)),
  box(1, 'last', '', 'Last'),
];
/** A row with something that reaches over its edges. */
const reaching = (around, kind, text, inner = 'over') => [
  box(0, 'around', around),
  box(1, 'row', kind),
  box(2, 'first', 'still', 'First'),
  box(2, 'high', inner, text),
  box(2, 'then', 'still', 'Then'),
  box(1, 'below', '', 'Below'),
];
/** Notes one below the other, each with a few things in it. */
const note = (name, text, more = '') => [
  box(1, name, `note ${more}`),
  box(2, `${name}-top`, 'line middle'),
  box(3, `${name}-what`, 'grow cut', `About ${name} and what it says`, 'span'),
  box(3, `${name}-close`, 'still', 'Close', 'button'),
  box(2, `${name}-text`, '', text),
  box(2, `${name}-keys`, 'wrap'),
  box(3, `${name}-yes`, '', 'Accept it', 'button'),
  box(3, `${name}-no`, '', 'Dismiss', 'button'),
];
const notes = (around, ...all) => [
  box(0, 'notes', `col ${around}`),
  ...all.flat(),
];
const [one, two, three] = ['one', 'two', 'three'].map((name) =>
  note(name, LONG)
);

export const sessions = () => [
  play(
    'a button in a box that gets wider and narrower',
    ...[button('tight', LONG), button('loose', LONG), button('tight', LONG)],
    ...[button('tight', 'Short'), button('loose', LONG), button('', LONG)]
  ),
  play(
    'small things in a menu',
    ...[menu(['red', 'green']), menu(['red', 'green', 'yellow', 'blue'])],
    ...[
      menu(['green', 'yellow', 'blue']),
      menu(['blue']),
      menu(['red', 'blue']),
    ]
  ),
  ...['line', 'line middle', 'wrap', 'wrap middle'].map((kind) =>
    play(
      `something that reaches over the edges of "${kind}"`,
      reaching('tight', kind, LONG),
      reaching('loose', kind, LONG),
      reaching('loose', kind, 'Short'),
      reaching('tight part', kind, LONG),
      reaching('loose', kind, LONG, 'up'),
      reaching('tight', kind, LONG, 'up part')
    )
  ),
  play(
    'notes that change, come and go',
    notes('tight', one, two, three),
    notes('tight', one, note('two', 'Short'), three),
    notes('tight', one, three),
    notes('tight', note('four', LONG), one, three, two),
    notes('tight', note('four', LONG, 'loose'), one, three, two),
    notes('loose', note('four', LONG), one, three, two),
    notes('tight', two, one, note('three', `${LONG}. ${LONG}`)),
    notes('tight', two, one, note('three', `${LONG}. ${LONG}`))
  ),
];
