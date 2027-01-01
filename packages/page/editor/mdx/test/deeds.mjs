// Random documents with components, and what somebody does in them.
import {
  randomComponent,
  randomLabel,
} from '../../../../doc/markdown/test/components.mjs';
import * as original from '../../../../doc/markdown/test/original.mjs';
import { randomNode, randomRange } from '../../../../doc/test/random.mjs';

const { schema } = original;
const ADDRESSES = [undefined, undefined, 'https://example.org/docs/a.md'];
const TEXTS = [
  ...['a', '# b', '- c', 'Text with `code` and **more**.'],
  ...['a <Note>b</Note> c', '> d', '```js\ne\n```', '1. f\n2. g'],
];

/** A document with some components, and the address that it came from. */
export function randomPage(c) {
  for (;;) {
    const parts = Array.from({ length: 1 + c.below(5) }, () =>
      c.is(0.7) ? randomComponent(c) : c.pick(TEXTS)
    );
    const source = parts.join('\n\n');
    const content = original.read(source, 'mdx');
    if (!content.type) continue;
    return [c.is(0.1) ? draft(source) : content, c.pick(ADDRESSES)];
  }
}
/** The same source as an older version kept it, where components were text. */
function draft(source) {
  const blocks = source
    .split(/\n\n(?=\S)/)
    .map((text) =>
      text.startsWith('<')
        ? schema.node('mdx_block', null, schema.text(text))
        : schema.node('paragraph', null, schema.text(text || 'a'))
    );
  return schema.node('doc', { format: 'mdx' }, blocks).toJSON();
}

/** Playwright's name for the key that commands have on this computer. */
const MOD = 'ControlOrMeta';
/** Keys that do something in the document or on a control. */
export const KEYS = [
  ...['ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'Home', 'End'],
  ...['ArrowUp', 'ArrowDown', 'F2', 'F2', 'Enter', 'Enter', 'Enter', ' '],
  ...['Escape', 'Escape', 'Tab', 'Shift+Tab', 'Delete', 'Backspace'],
  ...[`${MOD}+z`, `${MOD}+z`, `${MOD}+Shift+z`, `${MOD}+a`, 'Shift+ArrowDown'],
];
/** Lines that become components, or don't. */
export const LINES = [
  '/tabs',
  '/jsx',
  '<Callout>',
  '<Card title="a">',
  '<A b={1}>',
];
const TYPED = ['a', 'b c', ' ', '.', '1', '"', '<', '&', 'ä'];

const passing = (c) => {
  const ms = c.pick([5, 30, 250, 700]);
  return (page) => page.evaluate((ms) => globalThis.tests.pass(ms), ms);
};
/** Does something a while after the deed before. */
const after = (c, [name, act]) => {
  const pass = passing(c);
  return [
    name,
    async (page) => {
      await pass(page);
      await act(page);
    },
  ];
};
const painted = (page) => page.evaluate(() => globalThis.tests.painted());
const rest = (page) =>
  page.evaluate(() => new Promise((done) => setTimeout(done, 40)));
const key = (name) => [name, (page) => page.keyboard.press(name)];
const type = (text, ...keys) => [
  `typing ${JSON.stringify(text)} ${keys.join(' ')}`.trim(),
  async (page) => {
    // A space can press a button, and nobody is so fast that the next key comes before the page has shown that.
    for (const part of text.split(/(?<= )/)) {
      await page.keyboard.type(part);
      if (part.endsWith(' ')) await painted(page);
    }
    for (const one of keys) await page.keyboard.press(one);
  },
];
/**
 * Clicks once or more, as fast as a person can. What follows a focus comes after 20 milliseconds, and a click at just
 * that time ends by chance in one way or another, in both versions. So the page counts the pause itself: its timers come
 * in their order, however slow the machine is.
 */
async function clickAt(page, x, y, times) {
  await page.mouse.move(x, y);
  for (let clickCount = 1; clickCount <= times; clickCount++) {
    if (clickCount > 1) await rest(page);
    await page.mouse.down({ clickCount });
    await page.mouse.up({ clickCount });
  }
}

function press(c, names, only) {
  const i = c.below(names.length);
  // What an item of a menu opens can be on its way when a second click comes.
  const times = only === 'menu' ? 1 : c.pick([1, 1, 1, 1, 2]);
  return [
    `${times === 2 ? 'double click on' : 'pressing'} ${names[i]} (${only} ${i})`,
    async (page) => {
      const [x, y] = await page.evaluate(
        ([only, i]) => globalThis.tests.reach(only, i),
        [only, i]
      );
      await clickAt(page, x, y, times);
    },
  ];
}
function click(c) {
  const [x, y] = [c.next(), c.next()];
  const times = c.pick([1, 1, 1, 2, 3]);
  return [
    `${times} clicks in the text at ${x.toFixed(3)}, ${y.toFixed(3)}`,
    async (page) => {
      const paper = await page.evaluate(() => globalThis.tests.paper());
      const top = Math.max(paper.y, 60);
      const height = Math.min(paper.y + paper.height, 800) - top;
      await clickAt(page, paper.x + x * paper.width, top + y * height, times);
    },
  ];
}
function write(c) {
  const source = c.is(0.6)
    ? randomComponent(c)
    : c.pick(['', '<A>', 'a\n\nb', '{', '<Tabs>\n</Tabs>', '<Card />']);
  const save = `${MOD}+Enter`;
  const end = c.pick([save, save, 'Escape', 'Tab', 'Tab']);
  return [
    `writing ${JSON.stringify(source)} and ${end}`,
    async (page) => {
      await page.keyboard.press(`${MOD}+a`);
      if (source) await page.keyboard.insertText(source.toWellFormed());
      else await page.keyboard.press('Backspace');
      await page.keyboard.press(end);
    },
  ];
}

/** An edit that nobody makes with the mouse or the keys, such as one from a tool or one that a part of the page makes. */
function change(c, content) {
  const doc = schema.nodeFromJSON(content);
  const [from, to] = randomRange(c, doc);
  const nodes = [];
  doc.descendants((node, pos) => {
    if (!node.isText) nodes.push({ node, pos });
  });
  const { node, pos } = c.pick(nodes);
  // No key and no part of the page selects from a place outside of text. The original could leave the cursor there.
  const isInText = [from, to].every(
    (at) => doc.resolve(at).parent.inlineContent
  );
  const given = c.pick([
    ...(isInText
      ? [
          { kind: 'select', from, to },
          { kind: 'select', from: to, to: from },
        ]
      : []),
    { kind: 'node', from: pos },
    { kind: 'delete', from, to },
    { kind: 'delete', from: pos, to: pos + node.nodeSize },
    { kind: 'replace', from: pos, to: pos, content: [node.toJSON()] },
    {
      kind: 'replace',
      from: pos,
      to: pos + node.nodeSize,
      content: [other(c, node)],
    },
    { kind: 'tag', from: pos, content: tag(c, node) },
  ]);
  return [
    `the edit ${JSON.stringify(given)}`,
    (page) =>
      page.evaluate((given) => void globalThis.tests.edit(given), given),
  ];
}
const other = (c, { type }) => {
  const made = original.read(randomComponent(c), 'mdx');
  return type.isBlock && made.type
    ? made.content[0]
    : randomNode(c, type.name, 2).toJSON();
};
const tag = (c, { type, attrs }) => ({
  type: type.name,
  attrs:
    'open' in attrs && c.is(0.8)
      ? { ...attrs, open: attrs.open.replace(/"[^"]*"/, `"${label(c)}"`) }
      : attrs,
});
const label = (c) => randomLabel(c).replaceAll('"', '');

/** What a person does next, given what they see: its name, and how to do it in a page. */
export function randomDeed(c, seen, content) {
  const { controls, menu, field, isInSource, isInDialog } = seen;
  // A browser takes back a run of letters at once in a field for long texts, even while a button beside it has the focus.
  // The original's code there makes Chrome do it letter by letter, which ours doesn't follow.
  const keys =
    field === 'textarea' || isInDialog
      ? KEYS.filter((key) => !key.endsWith('z'))
      : KEYS;
  if (menu?.length && c.is(0.8)) return after(c, press(c, menu, 'menu'));
  if (isInSource && c.is(0.5)) return after(c, write(c));
  if (field && c.is(0.7)) {
    const end = c.pick([[], ['Enter'], ['Enter'], ['Escape'], ['Tab']]);
    return after(c, type(c.is(0.7) ? label(c) : c.pick(TYPED), ...end));
  }
  const kind = c.pick([
    ...Array(8).fill('press'),
    ...Array(5).fill('key'),
    ...['type', 'line', 'click', 'click'],
    ...(isInDialog
      ? ['press', 'press']
      : ['edit', 'edit', 'edit', 'insert', 'scroll']),
  ]);
  if (kind === 'press' && controls.length)
    return after(c, press(c, controls, 'all'));
  if (kind === 'type') return after(c, type(c.pick(TYPED)));
  if (kind === 'line')
    return after(
      c,
      type(c.pick(LINES), ...c.pick([['Enter'], ['Enter'], ['Escape']]))
    );
  if (kind === 'click') return after(c, click(c));
  if (kind === 'edit') return after(c, change(c, content));
  if (kind === 'insert')
    return [
      'the toolbar’s button for components',
      async (page) => {
        const [x, y] = await page.evaluate(() => globalThis.tests.insert());
        await page.mouse.click(x, y);
      },
    ];
  if (kind === 'scroll') {
    const share = c.next();
    return [
      `scrolling to ${share.toFixed(3)}`,
      (page) => page.evaluate((share) => globalThis.tests.scroll(share), share),
    ];
  }
  return after(c, key(c.pick(keys)));
}
