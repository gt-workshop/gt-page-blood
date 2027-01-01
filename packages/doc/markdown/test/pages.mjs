// Random documents made with the original's schema, dense with what means something in Markdown. Reading never gives
// some of them, such as a document with font sizes in a link.
import { schema } from './original.mjs';
import { randomComponent } from './components.mjs';

const TEXTS = [
  ...[
    'a',
    'b c',
    ' ',
    '  ',
    'd ',
    ' e',
    '\n',
    '\r',
    '\r\n',
    '\t',
    '\u00a0',
    '\u2028',
  ],
  ...[
    '*',
    '**',
    '_',
    '__',
    '~',
    '~~',
    '`',
    '``',
    '```',
    '\\',
    '|',
    '[',
    ']',
    '(',
  ],
  ...[
    '<',
    '>',
    '<b>',
    '</b>',
    '<B/>',
    '{',
    '}',
    '{a}',
    '&',
    '&amp;',
    '&#65;',
    '&a',
  ],
  ...[
    '-',
    '- ',
    '+ ',
    '1.',
    '1. ',
    '1) ',
    '123456789. ',
    '1234567890. ',
    '#',
    '# ',
  ],
  ...[
    '## a',
    '=',
    '==',
    '---',
    '- -',
    '-+',
    '   - ',
    '    - ',
    '[!NOTE]',
    '[!tip]',
  ],
  ...[
    'import ',
    'export ',
    'import',
    'export\u00a0',
    'ä',
    '😀',
    '漢字',
    '\u0301',
    '$&',
  ],
  ...[
    'https://a.b',
    'www.a.b',
    'a@b.c',
    ':',
    '!',
    '![',
    '/jsx',
    '<!-- -->',
    'a_b_c',
  ],
];
const LINKS = [
  ...[
    'https://a.b',
    'http://a.b/c(d)',
    'mailto:a@b.c',
    '#a',
    '../b c',
    'd"e',
    '',
  ],
  ...[
    'javascript:a',
    '//a.b',
    'a\\b',
    '<c>',
    '/ä😀',
    '?a=b&amp;c',
    'a\nb',
    '\u3000',
  ],
];
const IMAGES = [
  ...[
    '/landscape.svg',
    'data:image/png;base64,AAAA',
    'data:image/webp;base64,B=',
  ],
  ...[
    'data:image/gif;base64,(a) b',
    'https://a.b/c.png',
    'data:text/html,a',
    '',
  ],
];
const SIZES = [1, 8, 10.5, 12, 400, 33.333333333333336];
const TAGS = [
  ...[
    ['A', '<A>', '</A>'],
    ['A.b', '<A.b c="d">', '</A.b>'],
    ['', '<>', '</>'],
  ],
  ...[
    ['A', '<A/>', ''],
    ['b', '<b\n  c={1}\n>', '</b>'],
    ['A', '', ''],
  ],
];

const text = (c) => {
  let all = '';
  do all += c.pick(TEXTS);
  while (c.is(0.6));
  return all;
};
function element(c) {
  const [name, open, close] = c.pick(TAGS);
  return { name, open, close, compact: c.is(0.3), indented: c.is(0.3) };
}
const ATTRIBUTES = {
  heading: (c) => ({ level: 1 + c.below(6) }),
  code_block: (c) => ({
    info: c.pick(['', 'js', 'a`b', '~', 'c\nd', 'e\r\nf', ' g ']),
  }),
  image: (c) => ({
    src: c.pick(IMAGES),
    alt: c.pick([null, '', 'a', 'b\n\nc', '[d]']),
  }),
  ordered_list: (c) => ({
    order: c.pick([1, 1, 0, 9, 99, 999999999, 2.5, -1]),
  }),
  mdx_component: element,
  mdx_span: element,
  mdx_block: (c) => ({ html: c.is(0.5) }),
  google_image: () => ({ src: 'g', alt: 'h' }),
  google_object: () => ({ label: 'chip' }),
  link: (c) => ({
    href: c.pick(LINKS),
    title: c.pick([null, '', 't', 'a"b\\c']),
  }),
  mdx_inline: (c) => ({ html: c.is(0.5) }),
  font_size: (c) => ({ pt: c.pick(SIZES) }),
};
const attributes = (c, name) => ATTRIBUTES[name]?.(c) ?? null;

const MARKS = Object.keys(schema.marks).filter(
  (name) => !name.startsWith('google')
);
/** A few sets of marks, so that the same ones come after each other. */
function palette(c) {
  const sets = [[], []];
  for (const _ of Array(3)) {
    let marks = [];
    do {
      const name = c.pick(MARKS);
      marks = schema.marks[name].create(attributes(c, name)).addToSet(marks);
    } while (c.is(0.5));
    sets.push(marks);
    // Another one that has the same mark on the outside.
    sets.push(marks.slice(0, 1));
  }
  return sets;
}

const HTML = [
  ...[
    '<div class="a" style="color: red; --b: c">d</div>',
    '<br>',
    '<!-- a -->',
  ],
  ...[
    '<img src=a alt>',
    '<input disabled>',
    '<a href="b',
    '</p>',
    '<?a?>',
    'e',
  ],
  ...[
    '<label for="a" tabindex=1>{b}</label>',
    '<svg stroke-width="1"/>',
    '<p>\n\na',
  ],
];
const source = (c, html) => {
  if (html && c.is(0.7)) return c.pick(HTML);
  return c.is(0.5) ? randomComponent(c) : text(c);
};

const INLINE = ['hard_break', 'mdx_span', 'google_image', 'google_object'];
function inline(c, depth) {
  const sets = palette(c);
  return c.some(9, () => {
    const marks = c.pick(sets);
    const own = marks.find((mark) => mark.type.name === 'mdx_inline');
    if (own) {
      const inside = source(c, own.attrs.html);
      return schema.text(inside || 'a', marks);
    }
    if (c.is(0.8)) return schema.text(text(c), marks);
    const name = c.pick(INLINE);
    const content =
      name === 'mdx_span' && depth < 4 ? inline(c, depth + 1) : [];
    return schema.nodes[name].create(attributes(c, name), content, marks);
  });
}

const BLOCKS = [
  ...['paragraph', 'paragraph', 'paragraph', 'heading', 'title', 'code_block'],
  ...['blockquote', 'bullet_list', 'ordered_list', 'image', 'horizontal_rule'],
  ...[
    'mdx_component',
    'mdx_component',
    'mdx_block',
    'mdx_block',
    'google_table',
  ],
];
function block(c, depth) {
  const name = depth > 3 ? 'paragraph' : c.pick(BLOCKS);
  const attrs = attributes(c, name);
  const blocks = (most) => c.some(most, () => block(c, depth + 1));
  const type = schema.nodes[name];
  const some = () => [...blocks(3), block(c, depth + 1)];
  if (name === 'code_block' || name === 'mdx_block') {
    const inside = source(c, attrs.html);
    return type.create(attrs, inside ? schema.text(inside) : null);
  }
  if (name.endsWith('_list')) {
    const item = () => {
      const first = schema.nodes.paragraph.create(null, inline(c, depth));
      return schema.nodes.list_item.create(null, [first, ...blocks(2)]);
    };
    return type.create(attrs, [item(), ...c.some(3, item)]);
  }
  if (name === 'google_table') {
    const cell = schema.nodes.google_cell.create(null, some());
    return type.create(
      null,
      schema.nodes.google_row.create(null, [cell, cell])
    );
  }
  if (type.isLeaf) return type.create(attrs);
  if (type.inlineContent) return type.create(attrs, inline(c, depth));
  return type.create(attrs, name === 'mdx_component' ? blocks(3) : some());
}

/** A random document as JSON. */
export function randomPage(c) {
  const format = c.pick(['page', 'mdx', 'mdx']);
  const blocks = [block(c, 0), ...c.some(5, () => block(c, 0))];
  const doc = schema.nodes.doc.create({ format }, blocks);
  doc.check();
  return doc.toJSON();
}
