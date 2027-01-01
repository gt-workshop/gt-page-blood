// What somebody writes: documents, and changes to them.
import { below, pick } from '../../../../chatgpt/test/random.mjs';

const SENTENCES = [
  'We quickly left.',
  'They quickly left the house.',
  'It is a very small bridge.',
  'The bridge was built by the town.',
  'We utilize a pencil.',
  'I think we can perhaps leave.',
  '“Is that so?” she asked.',
  'The team met on Friday.',
  'He carefully read the long letter — twice.',
  'When the village council met on Friday to discuss the construction of a very small bridge over the river that divides the village into two separate neighborhoods, the members decided to ask the county for additional funding.',
];
const WORDS = [
  'a',
  ' ',
  '.',
  '. ',
  'quickly ',
  ' very',
  'really',
  's',
  ',',
  'We',
];
const DATA = {
  json: '{\n  "title": "We quickly left.",\n  "id": "a-b",\n  "count": 12\n}',
  yaml: 'title: It was very cold.\nitems:\n  - The bridge was built by the town.\n  - a-b',
  js: 'const quickly = very;',
};

const some = (most, make) => Array.from({ length: 1 + below(most) }, make);
const prose = (most) => some(most, () => pick(SENTENCES)).join(' ');
const text = (words, ...marks) => ({
  type: 'text',
  text: words,
  ...(marks.length && { marks: marks.map((type) => ({ type })) }),
});
const paragraph = (...content) => ({
  type: 'paragraph',
  ...(content.length && { content }),
});

const BLOCKS = [
  () => paragraph(text(prose(3))),
  () => paragraph(text(prose(3))),
  () =>
    paragraph(
      text('It was '),
      text('very', 'strong'),
      text(' cold. '),
      text(prose(1))
    ),
  () =>
    paragraph(
      text('See '),
      text('quickly', 'code'),
      text(' and we quickly left.')
    ),
  () => paragraph(),
  () => ({ type: 'heading', attrs: { level: 2 }, content: [text(prose(1))] }),
  () => ({
    type: 'bullet_list',
    content: some(3, () => ({
      type: 'list_item',
      content: [paragraph(text(prose(1)))],
    })),
  }),
  () => {
    const info = pick(Object.keys(DATA));
    return { type: 'code_block', attrs: { info }, content: [text(DATA[info])] };
  },
];
/** A short document, or one with more findings than that. */
export const someDocument = (isLong) => ({
  type: 'doc',
  content: [
    ...some(5, () => pick(BLOCKS)()),
    ...(isLong
      ? [paragraph(text(Array(45).fill('We quickly left.').join(' ')))]
      : []),
  ],
});

/** A change in one of its lines. */
export function someEdit(doc) {
  const lines = [];
  doc.descendants((node, pos) => {
    if (node.isTextblock) lines.push([pos + 1, pos + 1 + node.content.size]);
  });
  const [start, end] = pick(lines);
  const from = start + below(end - start + 1);
  const to = Math.min(end, from + below(12));
  const edit = pick([
    { kind: 'type', from, to: from, text: pick(WORDS) },
    { kind: 'type', from, to: from, text: pick(WORDS) },
    { kind: 'type', from, to, text: pick(WORDS) },
    // So much at once is graded without a delay.
    { kind: 'type', from, to: from, text: ` ${prose(2)} ` },
    { kind: 'erase', from: Math.max(start, from - 1), to: from },
    { kind: 'erase', from, to: pick([to, end]) },
    { kind: 'split', from },
    { kind: 'mark', from, to, mark: pick(['strong', 'code']) },
    { kind: 'undo' },
    { kind: 'undo' },
    { kind: 'redo' },
  ]);
  // Nobody can make nothing bold. The original would take it for an edit, and for none when somebody undoes and redoes it.
  return edit.kind === 'mark' && from === to ? { kind: 'redo' } : edit;
}
