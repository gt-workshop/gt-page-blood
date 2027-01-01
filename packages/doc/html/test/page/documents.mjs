// Random documents that follow the rules of the original's schema.
import { Fragment } from 'prosemirror-model';
import { schema } from 'original/schema';

const TEXTS = [
  'a',
  'word',
  'two words',
  ' ',
  '  ',
  'x ',
  ' x',
  'é',
  '😀',
  '漢字',
  '\u00a0',
  'a\u00a0b',
  '<b>',
  '&amp;',
  '&',
  '"',
  "'",
  '\n',
  'a\nb',
  '\t',
  '>',
  '</p>',
  '<!--',
  'a & b < c',
  '\u200b',
  '\u2028',
  '\r',
  'https://example.org',
];
const PLAIN = TEXTS.filter((text) => /^[\0-\x7f]*$/.test(text));
const LINKS = [
  'https://example.org/?a=1&b="2"',
  'http://a.b',
  'HTTPS://A.B',
  'mailto:a@b.c',
  'javascript:run()',
  '/relative',
  '',
  ' https://a.b',
  '#x',
];
const IMAGES = [
  'data:image/png;base64,AA==',
  '/landscape.svg',
  'https://example.org/a.png',
  '',
  'DATA:image/webp;base64,',
  'data:image/svg+xml;base64,AA',
];
const SIZES = [
  1, 400, 12, 10.5, 12.345678, 99.99995, 100.0625, 1.0000005, 7.77777777,
  33.33333333333333,
];

const tag = (c, name) => ({
  name,
  open: c.pick([`<${name}>`, `<${name} a="1&2" b={x}>`, `<${name}`]),
  close: c.pick([`</${name}>`, '', ' />']),
  compact: c.is(0.4),
  indented: c.is(0.4),
});
const ATTRIBUTES = {
  doc: (c) => ({ format: c.pick(['page', 'mdx']) }),
  heading: (c) => ({ level: 1 + c.below(6) }),
  code_block: (c) => ({ info: c.pick(['', 'js', 'a "b" <c> & d\u00a0']) }),
  image: (c) => ({
    src: c.pick(IMAGES),
    alt: c.pick([null, '', 'Hills & "more"']),
    title: c.pick([null, 't']),
  }),
  ordered_list: (c) => ({
    order: c.pick([1, 1, 2, 0, -3, 2.5, 1e21, 1e-7, 1234567]),
  }),
  mdx_component: (c) => tag(c, c.pick(['Note', 'script', 'a.b'])),
  mdx_span: (c) => tag(c, c.pick(['Badge', 'i'])),
  mdx_block: (c) => ({ html: c.is(0.5) }),
  google_cell: (c) => ({
    colspan: c.pick([1, 2, 3]),
    rowspan: c.pick([1, 1, 2]),
  }),
  google_image: (c) => ({
    src: 'https://lh3.googleusercontent.com/a',
    alt: c.pick(['', 'A <chart>']),
    id: 'k',
    width: c.pick([null, 90]),
    height: null,
  }),
  google_object: (c) => ({ id: 'o', label: c.pick(['', 'Chart & more']) }),
  link: (c) => ({
    href: c.pick(LINKS),
    title: c.pick([null, '', 'a "title"']),
  }),
  mdx_inline: (c) => ({ html: c.is(0.5) }),
  font_size: (c) => ({ pt: c.is(0.5) ? c.pick(SIZES) : 1 + c.next() * 399 }),
  google_insert: (c) => ({ id: c.pick(['a', 'b']) }),
  google_delete: (c) => ({ id: c.pick(['a', 'b']) }),
  google_comment: (c) => ({ id: c.pick(['a', 'b "c"']) }),
};
const attributesOf = (c, type) => ATTRIBUTES[type.name]?.(c);

/** Marks for the next piece of text, which often has some of those before it. */
function marksAfter(c, marks) {
  let next = c.is(0.4)
    ? marks
    : c.is(0.5)
      ? marks.slice(0, c.below(marks.length + 1))
      : [];
  while (c.is(0.35)) {
    const type = schema.marks[c.pick(Object.keys(schema.marks))];
    next = type.create(attributesOf(c, type)).addToSet(next);
  }
  return next;
}
function content(c, type, texts, depth) {
  const nodes = [];
  let match = type.contentMatch;
  let marks = [];
  while (
    !match.validEnd ||
    c.is(type.inlineContent ? 0.6 : depth < 2 ? 0.7 : 0.4)
  ) {
    const edges = Array.from({ length: match.edgeCount }, (_, i) =>
      match.edge(i)
    );
    // Deep down only what can hold text is left.
    const simple = edges.filter(
      (edge) => edge.type.isLeaf || edge.type.isTextblock
    );
    const { type: next, next: after } = c.pick(
      depth > 4 && simple.length ? simple : edges
    );
    match = after;
    marks = type.allowsMarks(
      Object.values(schema.marks).map((mark) =>
        mark.create(attributesOf(c, mark))
      )
    )
      ? marksAfter(c, marks)
      : [];
    nodes.push(make(c, next, marks, texts, depth + 1));
  }
  return Fragment.from(nodes);
}
function make(c, type, marks, texts, depth) {
  if (type.isText) return schema.text(c.pick(texts), marks);
  return type.create(
    attributesOf(c, type),
    type.isLeaf ? null : content(c, type, texts, depth),
    marks
  );
}
/** A document. Plain ones have only letters of ASCII. */
export function randomDocument(c, isPlain = false) {
  const doc = make(c, schema.nodes.doc, [], isPlain ? PLAIN : TEXTS, 0);
  doc.check();
  return doc;
}
