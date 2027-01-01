// Random documents as they are saved. `SEED=7` makes the same ones again.
export const seed = Number(process.env.SEED ?? Date.now() % 1e6);
let state = seed;
/** A whole number below `n`. */
export function random(n) {
  state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
  return Math.floor((state / 2 ** 32) * n);
}
export const pick = (list) => list[random(list.length)];
export const chance = (p) => random(1000) < p * 1000;
/** A list of `from` to `to` things. */
export const some = (from, to, make) =>
  Array.from({ length: from + random(to - from + 1) }, make);

const words = [
  ...['a', 'the', 'snow', 'Mr.', 'ridge.', 'Then', 'we', 'left!', 'Why?'],
  ...[
    'café',
    'naïve',
    '你好。',
    '雪の道',
    '👩‍🚀',
    '🌄',
    '“Yes,”',
    'https://a.b/c-d',
  ],
  ...['x'.repeat(30), '  ', '\t', '\u00a0', '\n', '…', '(2)', '3.5', '{'],
];
const sentences = ['The snow left. ', 'We saw a ridge! ', 'Why did it end? '];
let isPlain = false;
/** From now on, texts are plain English sentences, or anything. */
export const write = (plain) => (isPlain = plain);
export const line = (most = 12) =>
  isPlain
    ? some(1, 4, () => pick(sentences)).join('')
    : some(1, most, () => pick(words)).join(pick([' ', ' ', ' ', '']));

const mark = () =>
  pick([
    { type: 'em' },
    { type: 'strong' },
    { type: 'link', attrs: { href: 'https://example.com', title: null } },
    { type: 'mdx_inline', attrs: { html: false } },
  ]);
const text = () => ({
  type: 'text',
  ...(chance(0.2) && { marks: [mark()] }),
  text: line(),
});
const element = () => ({
  name: pick(['details', 'kbd', 'Card', '', 'my-tag', 'a.b', 'h2']),
  open: pick(['<x>', '<x a={1}>', '<x title="{">', '<x>\n']),
  close: '</x>',
});
const inline = () =>
  chance(0.8)
    ? text()
    : pick([
        { type: 'hard_break' },
        { type: 'mdx_span', attrs: element(), content: [text()] },
      ]);
const textblock = () => {
  const type = pick([
    ...['paragraph', 'paragraph', 'paragraph', 'paragraph'],
    ...['heading', 'title', 'code_block', 'mdx_block'],
  ]);
  const plain = type === 'code_block' || type === 'mdx_block';
  const content = some(
    0,
    3,
    plain ? () => ({ type: 'text', text: line() }) : inline
  );
  return {
    type,
    ...(type === 'heading' && { attrs: { level: 1 + random(6) } }),
    ...((content.length || chance(0.5)) && { content }),
  };
};
function block(depth = 0) {
  if (depth > 2 || chance(0.75)) return textblock();
  const inside = () => some(1, 3, () => block(depth + 1));
  return pick([
    () => ({ type: 'blockquote', content: inside() }),
    () => ({
      type: 'bullet_list',
      content: [{ type: 'list_item', content: inside() }],
    }),
    () => ({ type: 'mdx_component', attrs: element(), content: inside() }),
    () => ({ type: 'horizontal_rule' }),
    () => ({ type: 'image', attrs: { src: 'a.png', alt: 'A', title: null } }),
  ])();
}
const content = () =>
  chance(0.15)
    ? { type: 'doc', content: [{ type: 'paragraph' }] }
    : {
        type: 'doc',
        ...(chance(0.2) && { attrs: { format: pick(['mdx', 'page']) } }),
        content: some(1, 6, () => block()),
      };

/** A document as some version of GT Page saved it. */
export function draft() {
  const version = pick([undefined, 2, 3, 4, 4, 4]);
  return {
    ...(version && { formatVersion: version }),
    id: `id-${random(1e6)}`,
    ...(chance(0.9) && { title: pick(['', '', ' ', line(3), 'Notes']) }),
    ...(chance(0.3) && { importFormat: pick(['md', 'mdx', 'txt']) }),
    ...(chance(0.1) && { markdownUrl: 'https://example.com/a.md' }),
    ...(chance(0.1) && {
      githubUrl: `https://github.com/a/b/blob/main/${pick(['a.md', 'b.mdx', 'README.MD'])}`,
      githubSource: '# A',
    }),
    content: content(),
    createdAt: random(2 ** 31),
    updatedAt: random(2 ** 31),
  };
}

/** The same document after some work on it. */
export function edited(doc) {
  const next = structuredClone(doc);
  const blocks = next.content.content;
  for (const change of some(0, 3, () => random(4))) {
    const at = random(blocks.length);
    if (change === 0) blocks.splice(at, 0, block());
    if (change === 1 && blocks.length > 1) blocks.splice(at, 1);
    if (change === 2 && blocks[at].type === 'paragraph')
      blocks[at].content = [...(blocks[at].content ?? []), text()];
    if (change === 3) next.title = pick(['', 'Notes', line(2)]);
  }
  return next;
}
