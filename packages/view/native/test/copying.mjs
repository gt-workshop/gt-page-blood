// What people copy of pages by chance, as HTML: whoever pastes it gets the same elements with the same looks as from Chrome.
import { randomFrom } from '../../../lines/native/test/paragraphs.mjs';
import { click, edit, line, mouse, session, show } from './pages.mjs';

const CSS = `
  :root { --ink: #233445; --line: 1px solid var(--ink); --soft: color-mix(in srgb, var(--ink) 12%, #fff) }
  h2, h3, p, ul, ol, dl, dt, dd, pre, blockquote { margin: 0 0 8px }
  h2 { font: 600 20px/24px 'Katagami Text'; letter-spacing: -0.02em }
  h3 { font-size: 1.1em; color: var(--ink) }
  p { text-indent: 2ch }
  p + p { margin-top: calc(1em - 4px) }
  ul, ol { padding: 0 0 0 24px }
  li > .half { width: auto }
  dd { margin-left: 16px }
  pre, code, kbd { font: 14px/20px 'Katagami Mono' }
  pre { white-space: pre-wrap; background: var(--soft) }
  small { font-size: 12px }
  strong { font-weight: 650 }
  a { color: var(--ink) }
  .card { border: var(--line); border-radius: 6px; padding: 8px; background: #eef2f6 }
  .card .card { background: rgb(0 0 0 / 0.1) }
  .card > p:last-child { margin-bottom: 0 }
  .row { display: flex; gap: 12px; padding: 0 }
  .row > * { min-width: 0 }
  .contents { display: contents }
  .half { width: 50% }
  .centered { text-align: center }
  .muted { color: #6b7280; font-size: 0.9em }
  .tag { display: inline-block; border: 1px solid; padding: 0 4px }
  .plain { font: inherit; letter-spacing: 0.5px }
  .none { user-select: none }
  .some { user-select: text }
  .hidden { visibility: hidden }
  .gone { display: none }
`;
const WORDS = [
  ...['a', 'in', 'word', 'longer', "don't", '3.5', 'example.com', '<b>'],
  ...['(both)', 'end.', 'two\u00a0words', 'é', '漢字', '😀', '“so”', 'A&B'],
];
const textOf = (r, most) =>
  Array.from({ length: 1 + r.below(most) }, () => r.of(WORDS)).join(' ');

const ICON = {
  raw: true,
  text: '<path d="M0 0h8v8z"></path>',
  given: [
    ['aria-hidden', 'true'],
    ['fill', 'currentColor'],
  ],
  style: [
    ['width', '12px'],
    ['height', '12px'],
  ],
};
/**
 * What stands in a line of text. Left out is what the app doesn't have: a block that nobody sees doesn't end a paragraph in
 * Chrome, and the mark of an item with both text and a block is what somebody gets beside its first line.
 */
function parts(r, depth, isInItem = false) {
  const out = [];
  for (let n = r.below(4); n > 0; n--) {
    const tag = r.of([
      'b',
      'strong',
      'em',
      'i',
      'span',
      'code',
      'kbd',
      'small',
      'a',
      'time',
      'br',
      'svg',
      isInItem ? 'span' : 'button',
    ]);
    if (tag === 'br') out.push(line(depth, tag));
    else if (tag === 'svg') out.push(line(depth, tag, ICON));
    else {
      const text = `${r.of(['', ' '])}${textOf(r, 3)}${r.of(['', ' '])}`;
      out.push(
        line(depth, tag, {
          text,
          class: r.of([
            '',
            '',
            '',
            '',
            'muted',
            'tag',
            'plain',
            'none',
            tag === 'button' ? '' : 'hidden',
            'gone',
          ]),
          given:
            tag === 'a' && r.chance(0.8)
              ? [['href', 'https://example.com/a?b=1&c=2']]
              : [],
          style: r.chance(0.1) ? [['color', 'rgb(200 0 0)']] : [],
        })
      );
      if (r.chance(0.2))
        out.push(
          line(depth + 1, r.of(['b', 'em', 'span']), { text: textOf(r, 2) })
        );
    }
    if (r.chance(0.5))
      out.push(line(depth, 'span', { text: ` ${textOf(r, 2)}` }));
  }
  return out;
}
const LOOKS = ['', '', '', '', 'half', 'centered', 'muted', 'plain', 'none'];
/** A block with text, or with others in it. */
function block(r, depth) {
  const given = { class: r.of(LOOKS) };
  const withText = (tag, more = {}) => [
    line(depth, tag, { text: textOf(r, 6), ...given, ...more }),
    ...parts(r, depth + 1),
  ];
  const withItems = (tag, items) => [
    line(depth, tag, given),
    ...Array.from({ length: 1 + r.below(3) }, () => r.of(items)).flatMap(
      (item) =>
        r.chance(0.3) && item === 'li'
          ? [line(depth + 1, item), ...block(r, depth + 2)]
          : [
              line(depth + 1, item, { text: textOf(r, 4) }),
              ...parts(r, depth + 2, true),
            ]
    ),
  ];
  return r.mostly([
    [4, () => withText('p')],
    [2, () => withText('div')],
    [2, () => withText(r.of(['h2', 'h3']))],
    [1, () => withText('blockquote')],
    [
      1,
      () =>
        withText('pre', {
          text: `${textOf(r, 3)}\n${r.of(['', '\n'])}  ${textOf(r, 3)}`,
        }),
    ],
    [2, () => withItems(r.of(['ul', 'ol']), ['li'])],
    [1, () => withItems('dl', ['dt', 'dd'])],
    [
      depth < 3 ? 5 : 0,
      () => [
        line(depth, r.of(['div', 'section']), {
          class: r.of([
            'card',
            'card',
            'row',
            'contents',
            'none',
            '',
            'half card',
          ]),
        }),
        ...blocks(r, depth + 1),
      ],
    ],
  ])();
}
const blocks = (r, depth) =>
  Array.from({ length: 1 + r.below(depth ? 3 : 5) }, () =>
    block(r, depth)
  ).flat();

/** A page by chance, and a part of it that somebody selects and copies. */
export function randomCopy(seed) {
  const r = randomFrom(seed);
  // Each has a name, so that it is also seen whether all is at the same place. Ours has no box for the end of a line.
  const page = [
    line(0, 'div', { class: r.of(['', 'card']) }),
    ...blocks(r, 1),
  ].map((one, i) =>
    one.tag === 'br'
      ? one
      : { ...one, name: `e${i}`, given: [['id', `e${i}`], ...one.given] }
  );
  const at = () => ['', r.below(600), r.below(420)];
  const [from, to] = [at(), at()];
  const clicks = r.of([1, 1, 1, 2, 3]);
  const first = Array.from({ length: clicks - 1 }, (_, i) =>
    click(...from, { clicks: i + 1 })
  ).flat();
  const last = r.chance(0.4) && clicks > 1 ? from : to;
  const steps = r.chance(0.05)
    ? [edit('SelectAll')]
    : [
        ...first,
        mouse('down', ...from, { clicks }),
        mouse('move', ...last),
        mouse('up', ...last, { clicks }),
      ];
  return session([show(page), ...steps, edit('Copy')], {
    css: CSS,
    name: `seed ${seed}`,
  });
}
