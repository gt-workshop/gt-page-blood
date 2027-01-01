// Random numbers from a seed, and random documents made with the original's schema.
import { schema } from './original.mjs';

/** A new seed for every run, unless SEED says which. */
export const seed = Number(
  process.env.SEED ?? Math.floor(Math.random() * 2 ** 32)
);
console.log(`SEED=${seed}`);

/** Chance that can be repeated. `pick` takes one of a list, and `below` a whole number. */
export class Chance {
  constructor(of = seed) {
    this.state = of >>> 0 || 1;
  }
  next() {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  }
  below(n) {
    return Math.floor(this.next() * n);
  }
  is(share) {
    return this.next() < share;
  }
  pick(items) {
    return items[this.below(items.length)];
  }
}

const WORDS = [
  'a',
  'b',
  'aa',
  'ab',
  'ba',
  ' ',
  'one two',
  'é',
  '漢字',
  '😀',
  '😃x',
  'e\u0301',
  '\n',
  '*',
];
const element = (c) => ({
  name: c.pick(['Box', 'b']),
  open: '<Box>',
  close: '</Box>',
  ...(c.is(0.2) && { compact: true }),
});
const ATTRIBUTES = {
  doc: (c) => ({ format: c.pick(['page', 'mdx']) }),
  heading: (c) => ({ level: 1 + c.below(6) }),
  code_block: (c) => ({ info: c.pick(['', 'js']) }),
  image: (c) => ({
    src: c.pick(['a.png', 'b.png']),
    alt: c.pick([null, '', 'x']),
  }),
  ordered_list: (c) => ({ order: c.pick([1, 1, 3]) }),
  mdx_component: element,
  mdx_span: element,
  mdx_block: (c) => ({ html: c.is(0.5) }),
  google_cell: (c) => ({ colspan: c.pick([1, 2]) }),
  google_image: (c) => ({ src: 'g', width: c.pick([null, 12]) }),
  google_object: (c) => ({ label: c.pick(['', 'chip']) }),
  link: (c) => ({
    href: c.pick(['https://a.b', '#c']),
    title: c.pick([null, 't']),
  }),
  mdx_inline: (c) => ({ html: c.is(0.5) }),
  font_size: (c) => ({ pt: c.pick([8, 10.5]) }),
  google_insert: (c) => ({ id: c.pick(['1', '2']) }),
  google_delete: (c) => ({ id: c.pick(['1', '2']) }),
  google_comment: (c) => ({ id: c.pick(['1', '2', '3']) }),
};
const attributes = (c, name) => ATTRIBUTES[name]?.(c) ?? null;

export const randomMark = (c) => {
  const name = c.pick(Object.keys(schema.marks));
  return schema.marks[name].create(attributes(c, name));
};
export function randomMarks(c) {
  let marks = [];
  while (c.is(0.3)) marks = randomMark(c).addToSet(marks);
  return marks;
}
export const randomText = (c) => {
  let text = '';
  do text += c.pick(WORDS);
  while (c.is(0.5));
  return text;
};

const BLOCKS = Object.keys(schema.nodes).filter((name) =>
  schema.nodes[name].isInGroup('block')
);
const INLINE = ['hard_break', 'mdx_span', 'google_image', 'google_object'];
const some = (c, least, make) => {
  const items = [];
  while (items.length < least || c.is(0.45)) items.push(make());
  return items;
};

/** A node of a type with content that is allowed in it. */
export function randomNode(c, name, depth = 0) {
  const type = schema.nodes[name];
  const inner = (names) => () => randomNode(c, c.pick(names), depth + 1);
  // Plain paragraphs are most of a document, and deep nesting is rare.
  const block = () =>
    randomNode(
      c,
      c.is(0.4 + depth * 0.15) ? 'paragraph' : c.pick(BLOCKS),
      depth + 1
    );
  const inline = () =>
    c.is(0.75)
      ? schema.text(randomText(c), randomMarks(c))
      : randomNode(c, c.pick(INLINE), depth + 1).mark(randomMarks(c));
  let content = [];
  if (type.spec.content === 'text*')
    content = c.is(0.8) ? [schema.text(randomText(c))] : [];
  else if (type.inlineContent) content = c.is(0.15) ? [] : some(c, 0, inline);
  else if (name === 'list_item')
    content = [
      randomNode(c, 'paragraph', depth + 1),
      ...some(c, 0, block).slice(0, 2),
    ];
  else if (name.endsWith('_list')) content = some(c, 1, inner(['list_item']));
  else if (name === 'google_table') content = some(c, 1, inner(['google_row']));
  else if (name === 'google_row') content = some(c, 0, inner(['google_cell']));
  else if (type.spec.content === 'block*') content = some(c, 0, block);
  else if (!type.isLeaf) content = some(c, 1, block);
  return type.create(attributes(c, name), content);
}
export const randomBlocks = (c, least = 1) =>
  some(c, least, () =>
    randomNode(c, c.is(0.4) ? 'paragraph' : c.pick(BLOCKS), 1)
  );
/** A document with some blocks. */
export function randomDocument(c) {
  const doc = schema.nodes.doc.create(
    attributes(c, 'doc'),
    randomBlocks(c, 1 + c.below(5))
  );
  doc.check();
  return doc;
}

/** A position in a node that isn't inside a character. */
export function randomPosition(c, node, from = 0, to = node.content.size) {
  const pos = from + c.below(to - from + 1);
  const { parent, parentOffset } = node.resolve(pos);
  const { node: child, offset } = parent.childAfter(parentOffset);
  const inside = parentOffset - offset;
  return child?.isText &&
    inside > 0 &&
    /^[\uDC00-\uDFFF]/.test(child.text.slice(inside))
    ? pos - 1
    : pos;
}
/** Two of them, the smaller one first. */
export const randomRange = (c, node, from, to) =>
  [randomPosition(c, node, from, to), randomPosition(c, node, from, to)].sort(
    (a, b) => a - b
  );
/** The position before a random node in a document, one that `fits` if there is any. */
export function randomNodePosition(c, doc, fits = () => true) {
  const [all, fitting] = [[], []];
  doc.descendants(
    (node, pos) => void (all.push(pos), fits(node) && fitting.push(pos))
  );
  return c.pick(fitting.length ? fitting : all);
}
/** What is between two positions of a random node in a document: whole nodes, or nodes that are cut. */
export function randomFragment(c, doc) {
  const nodes = [doc];
  doc.descendants((node) => void nodes.push(node));
  const node = c.pick(nodes);
  const [from, to] = node.isLeaf ? [0, 0] : randomRange(c, node);
  return node.content.cut(from, to);
}
/** A slice between two random positions of a document. */
export const randomSlice = (c, doc) =>
  doc.slice(...randomRange(c, doc), c.is(0.2));
