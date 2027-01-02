// Pages by chance whose places are compared to a 64th of a pixel, which is how finely Chrome lays out. Buttons stand in lines of
// text, in rows and in columns here, as they do on the screens of the app. What we know to be different stays out, with any
// number of pixels to a point:
// - Of two buttons in a line, one of which has several lines of text, Chrome puts the first lines beside each other, ours the last.
// - A margin of less than nothing meets that of a box around it or inside of it in another way.
// - A row that goes on in other lines can get narrower here than in Chrome, by the margins beside what is in it.
// - If such a row is higher than its lines, each of them gets a part of that in Chrome.
import { randomFrom } from '../../../lines/native/test/paragraphs.mjs';
import { named, session, show } from './pages.mjs';

/** What an element can have, each with as many classes as there are values. */
const LOOKS = {
  size: ['12px', '12.5px', '13px', '13.5px', '14px', '15px', '1.1em'],
  high: ['1.3', '1.35', '1.4', '1.45', '1.5', '1.6', '20px'],
  pads: ['5px 0', '3px 7px', '6px 8px 7px', '0.3em 0.5em', '1.5px 2.5px'],
  apart: ['4px 0', '0 3px', '7px 3px 2px', '2.5px 1px', '0.4em 0'],
  tall: ['30px', '27.5px', '2em'],
  wide: ['100%', '60%', '150px', '9.3em'],
};
const PROPERTIES = {
  size: 'font-size',
  high: 'line-height',
  pads: 'padding',
  apart: 'margin',
  tall: 'min-height',
  wide: 'width',
};
const CSS = `
  button { display: inline-flex; align-items: center; gap: 6px; padding: 0; line-height: inherit }
  .within { display: inline-block }
  button, .within { white-space: nowrap }
  .line { display: flex; gap: 6px } .middle { align-items: center }
  .wraps { flex-wrap: wrap; align-content: flex-start; align-items: flex-start }
  .col { display: flex; flex-direction: column; gap: 5px }
  ${Object.entries(LOOKS)
    .flatMap(([kind, all]) =>
      all.map((value, i) => `.${kind}${i} { ${PROPERTIES[kind]}: ${value} }`)
    )
    .join('\n')}
  .wraps > * { margin-left: 0; margin-right: 0 }
`;
const WORDS = 'Words that go on for a while and then for a little longer'.split(
  ' '
);
/** The elements with a text: how often each comes, its own class, and what else it can have. */
const TEXTS = [
  [6, { tag: 'button', has: Object.keys(LOOKS) }],
  [3, { tag: 'span', own: 'within', has: ['size', 'high', 'pads', 'wide'] }],
  [3, { tag: 'div', has: ['size', 'high', 'pads', 'apart', 'tall'] }],
];
/** Those with others in them. */
const AROUND = [
  [4, ''],
  [1, 'line'],
  [1, 'line middle'],
  [1, 'line wraps'],
  [1, 'col'],
].map(([often, own]) => [
  often,
  { tag: 'div', own, has: ['size', 'high', 'pads', 'apart'], isAround: true },
]);

/** An element with what is in it, as lines for both players. */
function element(r, page, depth) {
  const kinds = depth < 4 ? [...TEXTS, ...AROUND] : TEXTS;
  const { tag, own = '', has, isAround } = r.mostly(kinds);
  const looks = has
    .filter(() => r.chance(0.4))
    .map((kind) => kind + r.below(LOOKS[kind].length));
  const inside = isAround ? 1 + r.below(4) : 0;
  return [
    named(depth, tag, `${tag}${++page.count}`, {
      class: [own, ...looks].join(' '),
      text: isAround ? '' : WORDS.slice(0, 1 + r.below(WORDS.length)).join(' '),
    }),
    ...Array.from({ length: inside }, () => element(r, page, depth + 1)).flat(),
  ];
}

/** A page on a display with so many pixels to a point. */
export function page(seed, pixels) {
  const r = randomFrom(seed);
  const one = { count: 0 };
  const lines = Array.from({ length: 5 }, () => element(r, one, 0));
  return session([show(...lines)], {
    css: CSS,
    name: `page ${seed} with ${pixels} pixels to a point`,
    ...{ pixels, near: 0.002 },
  });
}
