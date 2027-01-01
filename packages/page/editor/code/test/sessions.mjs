// What someone does in documents with code, and when its colors come.
import { schema, transform } from '../../../../doc/test/original.mjs';
import { randomEdit } from '../../../../doc/decorations/test/edits.mjs';
import {
  randomBlocks,
  randomPosition,
  randomRange,
  randomText,
} from '../../../../doc/test/random.mjs';
import { Original } from './original.mjs';

const INFOS = [
  ...[
    'js',
    'js',
    'ts',
    'TS title="a.ts"',
    ' \tPython  x',
    'JSON',
    'İ',
    'no-such-language',
    'é'.repeat(64),
  ],
  ...['', ' ', 'text', 'TXT', 'plain', 'plaintext x', 'é'.repeat(65)],
];
const WORDS = [
  'const a = 1;\n',
  'x',
  '{}',
  ' ',
  '// é🌊\n',
  '\n\n',
  'return "漢字"',
  'if (a) ',
];
const words = (c, most) =>
  Array.from({ length: 1 + c.below(most) }, () => c.pick(WORDS)).join('');
const code = (c, text = words(c, 8), info = c.pick(INFOS)) =>
  schema.nodes.code_block.create({ info }, c.is(0.1) ? [] : schema.text(text));

/** A document where every second block is code. */
const document = (c) =>
  schema.nodes.doc.create(
    null,
    randomBlocks(c, 2).flatMap((block) =>
      c.is(0.6) ? [block, code(c)] : [block]
    )
  );
/** The sizes of blocks in documents near the limits: about 128 with text, text that is just too long, or many colors. */
const LARGE = [
  (c) => Array(131 + c.below(7)).fill(1),
  // Together it is just what is allowed or one unit more. One block is too long by itself.
  (c) => [32_768, 32_768, 30_000, 4_464 + c.below(2), 32_769],
  () => [3_000, 3_000, 3_000, 2_000, 40, 40],
];
const LONG = 'let é '.repeat(6000);
const large = (c) => {
  const sizes = c
    .pick(LARGE)(c)
    .map((size) => ({ size, place: c.next() }));
  const blocks = sizes
    .sort((a, b) => a.place - b.place)
    .flatMap(({ size }) => [
      code(c, LONG.slice(0, size), 'js'),
      ...(c.is(0.1) ? [code(c)] : []),
    ]);
  return schema.nodes.doc.create(null, blocks);
};

/** The blocks of code in a document, with their positions. */
function blocksOf(doc) {
  const blocks = [];
  doc.descendants(
    (node, pos) =>
      void (node.type.name === 'code_block' && blocks.push({ node, pos }))
  );
  return blocks;
}
/** A place between two blocks. */
const gap = (c, doc) => {
  const { index, offset } = doc.childAfter(c.below(doc.content.size + 1));
  return index < doc.childCount ? offset : doc.content.size;
};
const EDITS = [
  (c, tr) => randomEdit(c, tr.doc).steps.forEach((step) => tr.step(step)),
  (c, tr) => tr.insert(randomPosition(c, tr.doc), schema.text(randomText(c))),
  (c, tr) => tr.insert(gap(c, tr.doc), code(c)),
  // Within a block of code.
  (c, tr, { node, pos }) =>
    tr.insert(pos + 1 + randomPosition(c, node), schema.text(words(c, 2))),
  (c, tr, { node, pos }) =>
    tr.insert(pos + 1 + randomPosition(c, node), schema.text(words(c, 2))),
  (c, tr, { node, pos }) =>
    tr.delete(...randomRange(c, node).map((at) => pos + 1 + at)),
  (c, tr, { node, pos }) => tr.split(pos + 1 + randomPosition(c, node)),
  // All of it.
  (c, tr, { node, pos }) => tr.delete(pos, pos + node.nodeSize),
  (c, tr, { node, pos }) =>
    tr.insert(gap(c, tr.delete(pos, pos + node.nodeSize).doc), node),
  (c, tr, { pos }) => tr.setNodeMarkup(pos, null, { info: c.pick(INFOS) }),
  (c, tr, { node, pos }) =>
    tr.replaceWith(pos, pos + node.nodeSize, schema.node('paragraph')),
];
/** Whether a step is about the marks of nothing. */
const isIdle = ({ mark, from, to, steps }) =>
  steps ? steps.every(isIdle) : Boolean(mark) && from === to;
/** An edit as JSON, or nothing when it can't be made. */
function edit(c, { doc }) {
  const tr = new transform.Transform(doc);
  const block = c.pick(blocksOf(doc));
  const change = c.pick(block ? EDITS : EDITS.slice(0, 3));
  try {
    change(c, tr, block);
    tr.doc.check();
  } catch {
    return;
  }
  // The original keeps the same node when a page takes its own place, and doc makes a new one. After marks on nothing it is
  // the other way around. Nobody sees that.
  if (tr.doc === doc || tr.steps.every(isIdle)) return;
  return {
    act: 'edit',
    steps: tr.steps.map((step) => step.toJSON()),
    isPaste: c.is(0.2),
  };
}

/** Colors for a text, in order. */
function colors(c, text) {
  const tokens = [];
  const most = c.pick(text.length < 2000 ? [0, 3, 20] : [1500, 2048, 2048]);
  for (let at = 0; at < text.length && tokens.length < most; ) {
    const [from, to] = [
      at,
      Math.min(text.length, at + 1 + (most > 100 ? 0 : c.below(6))),
    ];
    at = to + (most > 100 ? 0 : c.below(2));
    // No color starts or ends within a character.
    if ([from, to].every((end) => !/^[\uDC00-\uDFFF]/.test(text.slice(end))))
      tokens.push({ from, to, color: 1 + c.below(18) });
  }
  return tokens;
}
/** What comes of work that somebody waits for. */
function answer(c, { jobs }) {
  const waiting = [...jobs.keys()].filter((job) => jobs[job]);
  if (!waiting.length) return;
  const job = c.pick(waiting);
  // Too many colors end the list early, and there can also be none.
  const all = jobs[job].blocks.map(({ text }) => colors(c, text));
  if (c.is(0.15)) all.length = c.below(all.length + 1);
  return c.is(0.1)
    ? { act: 'answer', job }
    : { act: 'answer', job, colors: all };
}

const pass = (c) => ({
  act: 'pass',
  ms: c.pick([0, 1, 50, 89, 90, 90, 91, 700]),
});
const wait = () => ({ act: 'pass', ms: 90 });
const undo = () => ({ act: 'undo' });
const redo = () => ({ act: 'redo' });
const open = (c, { id }) => ({ act: 'open', id: `${1 - id}` });
/** What people do, one thing after the other. */
const HABITS = [
  ...[
    ...Array(6).fill([edit]),
    ...Array(5).fill([pass]),
    ...Array(8).fill([answer]),
    [undo],
    [undo],
    [redo],
    [open],
  ],
  // Text comes back and has its colors again, at once or after others were found.
  ...[
    [edit, undo, wait],
    [wait, answer, edit, wait, answer, undo, wait],
  ],
];
/** Two documents, what somebody does in them, what can be seen after each of these things in the original, and the document at the end. */
export async function randomSession(c) {
  const documents = [document(c), c.is(0.2) ? large(c) : document(c)];
  if (c.is(0.5)) documents.reverse();
  const given = documents.map((doc) => doc.toJSON());
  const original = new Original(given);
  const acts = [];
  const seen = [original.seen()];
  for (const next of Array.from({ length: 8 + c.below(20) }, () =>
    c.pick(HABITS)
  ).flat()) {
    const act = next(c, original);
    if (!act) continue;
    await original.does(act);
    acts.push(act);
    seen.push(original.seen());
  }
  seen.push(original.doc.toJSON());
  return { question: [given, acts].map((part) => JSON.stringify(part)), seen };
}
