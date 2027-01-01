// Documents for scenes, in the form in which the original saves them: see apps/page/src/library/storage.ts.
import { encode } from './picture.mjs';
import { START } from './time.mjs';

const block =
  (type) =>
  (...content) => ({
    type,
    content: content
      .flat()
      .filter((item) => item !== '')
      .map(inline),
  });
/** A text on its own is a text without marks. */
const inline = (item) =>
  typeof item === 'string' ? { type: 'text', text: item } : item;

export const p = block('paragraph');
export const title = block('title');
export const h = (level, ...content) => ({
  ...block('heading')(...content),
  attrs: { level },
});
export const code = (info, text) => ({
  type: 'code_block',
  attrs: { info },
  content: text ? [{ type: 'text', text }] : [],
});
export const quote = (...blocks) => ({ type: 'blockquote', content: blocks });
const item = (content) => ({
  type: 'list_item',
  content: [content]
    .flat()
    .map((one) => (typeof one === 'string' ? p(one) : one)),
});
/** Each item is a text, a block or a list of blocks. */
export const bullets = (...items) => ({
  type: 'bullet_list',
  content: items.map(item),
});
export const numbers = (...items) => ({
  type: 'ordered_list',
  attrs: { order: 1 },
  content: items.map(item),
});
export const rule = { type: 'horizontal_rule' };
export const br = { type: 'hard_break' };
/** A component as it is in the source: component('Callout', 'type="tip"', p('Mind the gap.')). */
export const component = (name, props = '', ...blocks) => ({
  type: 'mdx_component',
  attrs: {
    name,
    open: `<${[name, props].filter(Boolean).join(' ')}>`,
    close: `</${name}>`,
    compact: false,
    indented: false,
  },
  content: blocks,
});
/** A component within a line, which has something in it or nothing. */
export const span = (name, props, text) => ({
  type: 'mdx_span',
  attrs: {
    name,
    open: `<${[name, props].filter(Boolean).join(' ')}>`,
    close: `</${name}>`,
    compact: false,
    indented: false,
  },
  content: text === undefined ? [] : [inline(text)],
});
/** Source that has no other form, such as an import or an expression. */
export const source = (text) => ({
  type: 'mdx_block',
  attrs: { html: false },
  content: [{ type: 'text', text }],
});
export const image = (src, alt = '', more = {}) => ({
  type: 'image',
  attrs: { src, alt, ...more },
});

/** The file of a PNG with a darker frame, so that its edges can be seen. */
export function png(width, height, color = [70, 130, 220]) {
  const pixels = Buffer.alloc(width * height * 4, 255);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const edge = Math.min(x, y, width - 1 - x, height - 1 - y) < 8;
      const shade = edge ? 0.6 : 1;
      pixels.set(
        color.map((part) => part * shade),
        (y * width + x) * 4
      );
    }
  return encode({ width, height, pixels });
}
/** The address of such a picture, as a document keeps it. */
export const picture = (...size) =>
  `data:image/png;base64,${png(...size).toString('base64')}`;

/**
 * The address of a GIF that is played once. Each of its frames is a box with a frame in one color, and what was there
 * shines through its middle: { at: [x, y, width, height], color, line, after }. After its time it stays (1), leaves a hole
 * (2), or what was there comes back (3).
 */
export function gif(width, height, frames) {
  const word = (n) => [n & 255, n >> 8];
  const out = [...Buffer.from('GIF89a'), ...word(width), ...word(height)];
  out.push(0, 0, 0);
  for (const { at, color, line = Infinity, after = 1 } of frames) {
    const [, , wide, high] = at;
    out.push(0x21, 0xf9, 4, (after << 2) | 1, ...word(3), 0, 0);
    out.push(0x2c, ...at.flatMap(word), 0x80, 0, 0, 0, ...color);
    // A code has three bits as long as every third one says that all begins again.
    const codes = [];
    for (let i = 0; i < wide * high; i++) {
      const [x, y] = [i % wide, Math.floor(i / wide)];
      const edge = Math.min(x, y, wide - 1 - x, high - 1 - y);
      if (i % 2 === 0) codes.push(4);
      codes.push(edge < line ? 1 : 0);
    }
    codes.push(5);
    const bytes = new Array(Math.ceil((codes.length * 3) / 8)).fill(0);
    codes.forEach((code, i) => {
      for (let bit = 0; bit < 3; bit++)
        if (code & (1 << bit))
          bytes[(i * 3 + bit) >> 3] |= 1 << ((i * 3 + bit) & 7);
    });
    out.push(2);
    for (let i = 0; i < bytes.length; i += 255) {
      const part = bytes.slice(i, i + 255);
      out.push(part.length, ...part);
    }
    out.push(0);
  }
  return `data:image/gif;base64,${Buffer.from([...out, 0x3b]).toString('base64')}`;
}

/** A text with marks: marked('word', 'strong', 'em') or marked('word', { type: 'link', attrs: { href } }). */
export const marked = (text, ...marks) => ({
  type: 'text',
  text,
  marks: marks.map((mark) =>
    typeof mark === 'string' ? { type: mark } : mark
  ),
});
export const link = (text, href) =>
  marked(text, { type: 'link', attrs: { href } });

export const id = (number) =>
  `00000000-0000-4000-8000-${String(number).padStart(12, '0')}`;
const MINUTE = 60_000;

/** A document that came from a file, or has components. */
export const mdx = (...blocks) => ({
  type: 'doc',
  attrs: { format: 'mdx' },
  content: blocks,
});

/** Earlier versions of a document, the newest first, each a text or a list of blocks. */
export const versions = (number, title, ...contents) =>
  contents.map((content, i) => ({
    ...library({ title, content })[0],
    id: id(number),
    updatedAt: START - (i + 1) * 60 * MINUTE,
  }));

/**
 * Saved documents, the newest first. Each is `{ title, content, ...more }`, where `content` is a list of blocks, a
 * text or a whole document, and more is what an import keeps, such as `importFormat`.
 */
export function library(...documents) {
  return documents.map(({ title: name = '', content = [p()], ...more }, i) => ({
    id: id(i + 1),
    formatVersion: 4,
    title: name,
    content: Array.isArray(content)
      ? { type: 'doc', content }
      : typeof content === 'string'
        ? { type: 'doc', content: content.split('\n\n').map((text) => p(text)) }
        : content,
    createdAt: START - (i + 1) * MINUTE,
    updatedAt: START - (i + 1) * MINUTE,
    ...more,
  }));
}

/** A rule that somebody had written for their texts. `source` is its program. */
export const customRule = (id, name, source, more = {}) => ({
  id,
  name,
  description: 'Say which one it is.',
  color: '#0a7d4f',
  source,
  ...more,
});
/** The program of a rule that finds what matches a pattern, which is a regular expression as a text. */
export const matching = (pattern) =>
  `function detect(text: string) {
  return [...text.matchAll(${pattern})].map((match) => ({
    start: match.index,
    end: match.index + match[0].length,
  }));
}`;

/** A document with a title and a few blocks. A text on its own is a paragraph. */
export const notes = (...blocks) => ({
  title: 'Notes',
  content: [
    title('Notes'),
    ...blocks.map((one) => (typeof one === 'string' ? p(one) : one)),
  ],
});

/** A document with some of everything and a few others, for scenes about how the page looks. */
export const mixed = () =>
  library(
    {
      title: 'The harbor',
      content: [
        title('The harbor'),
        p(
          'The boats were repaired in a single afternoon, although it was very cold. See ',
          link('the plan', 'https://example.com/plan'),
          ', which is ',
          marked('final', 'strong'),
          ' and ',
          marked('short', 'em'),
          '.'
        ),
        h(2, 'What it needs'),
        bullets('A new roof', ['Two ladders', bullets('A long one')], 'Nails'),
        numbers('Measure', 'Cut'),
        quote(p('Measure twice and cut once.')),
        h(2, 'The list as a program'),
        code(
          'js',
          "// What the harbor needs, with a comment that is too long for a narrow window.\nconst needs = ['roof', 'ladders', 'nails'];"
        ),
        h(3, 'A picture'),
        image(picture(320, 120), 'The harbor'),
        rule,
        p('In order to save some time, the work was quickly begun on Monday.'),
      ],
    },
    { title: 'Groceries', content: 'Bread, milk and two lemons.' },
    { title: 'Plans for the garden', content: 'Dig the beds in March.' }
  );

/** Some ordinary documents, for scenes that are about something else. */
export const few = () =>
  library(
    {
      title: 'Letter to Ada',
      content: [
        title('Letter to Ada'),
        p('Dear Ada,'),
        p('The river was high this morning, and the boats stayed in.'),
      ],
    },
    { title: 'Groceries', content: 'Bread, milk and two lemons.' },
    {
      title: 'Plans for the garden',
      content: 'Dig the beds in March. Plant beans in May.',
    }
  );
