// Compares commands with prosemirror-commands, prosemirror-schema-list and those of the app, and the names of keys
// with prosemirror-keymap.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  commands,
  fontSize,
  lists,
  loadKeymap,
  schema,
  state,
} from './original.mjs';
import { builds, runs } from './ours.mjs';
import {
  randomDocument,
  randomMark,
  randomNode,
  randomPosition,
} from './random.mjs';
import { randomSelection } from './selections.mjs';
import { Editors, randomEdit } from './state.mjs';
import { crashes, readStep, writeStep } from './transform.mjs';

const { nodes } = schema;
const { Selection } = state;
const text = (value) => JSON.stringify(value);

const plain = (name, original) => () => [
  original,
  (s, p, doc) => doc[`State_${name}`](s, p),
];
const list = (name) => plain(name, lists[name](nodes.list_item));
/** A command that asks the page whether the cursor is at the start or the end, which can differ from the position. */
const atEdge = (original, edge, own) => (c, e) => {
  const at = c.is(0.9) ? e.doc[`State_is${edge}`](e.ownState, e.p) : c.is(0.5);
  return [
    (s, dispatch) => original(s, dispatch, { endOfTextblock: () => at }),
    (s, p, doc) => own(s, p, at, doc),
  ];
};
const withEdge = (name, edge) =>
  atEdge(commands[name], edge, (s, p, at, doc) =>
    doc[`State_${name}`](s, p, at)
  );
const withKind = (name, original, type, attrs) => (c, e) => {
  const given = attrs?.(c);
  const kind = e.kind(nodes[type], given);
  return [
    original(nodes[type], given),
    (s, p, doc) => doc[`State_${name}`](s, p, kind),
  ];
};
const key =
  (names, edge = 'AtStart') =>
  (c, e) => {
    const name = c.pick(names);
    const own = (s, p, at, doc) =>
      doc.State_run(s, p, doc.baseCommand(name, 'Mac'), at);
    return atEdge(commands.macBaseKeymap[name], edge, own)(c, e);
  };

/** What the page says about the size of text, in pixels, and nothing for some. */
const pixels = (pos) => [16, 24, undefined, 18.7][pos % 4];
globalThis.Element ??= class {};
globalThis.getComputedStyle ??= ({ pixels }) => ({ fontSize: `${pixels}px` });
const nodeDOM = (pos) =>
  pixels(pos) && Object.assign(new Element(), { pixels: pixels(pos) });
/** The same for ours, in whole points. */
const usual = (e) => (_pool, pos) => {
  const size = pixels(e.ours.units(e.ownState.doc, pos));
  return size && Math.round(Number(((size * 72) / 96).toFixed(2)));
};

/** Gives the command of the original, and ours. */
const COMMANDS = {
  deleteSelection: plain('deleteSelection', commands.deleteSelection),
  joinBackward: withEdge('joinBackward', 'AtStart'),
  joinForward: withEdge('joinForward', 'AtEnd'),
  selectNodeBackward: withEdge('selectNodeBackward', 'AtStart'),
  selectNodeForward: withEdge('selectNodeForward', 'AtEnd'),
  lift: plain('lift', commands.lift),
  newlineInCode: plain('newlineInCode', commands.newlineInCode),
  exitCode: plain('exitCode', commands.exitCode),
  createParagraphNear: plain(
    'createParagraphNear',
    commands.createParagraphNear
  ),
  liftEmptyBlock: plain('liftEmptyBlock', commands.liftEmptyBlock),
  splitBlock: plain('splitBlock', commands.splitBlock),
  selectTextblockStart: plain(
    'selectTextblockStart',
    commands.selectTextblockStart
  ),
  selectTextblockEnd: plain('selectTextblockEnd', commands.selectTextblockEnd),
  selectAll: plain('selectAll', commands.selectAll),
  quote: withKind('wrapIn', commands.wrapIn, 'blockquote'),
  wrapInTable: withKind('wrapIn', commands.wrapIn, 'google_table'),
  wrapInCell: withKind('wrapIn', commands.wrapIn, 'google_cell', () => ({
    colspan: 2,
  })),
  paragraph: withKind('setBlockType', commands.setBlockType, 'paragraph'),
  title: withKind('setBlockType', commands.setBlockType, 'title'),
  heading: withKind('setBlockType', commands.setBlockType, 'heading', (c) => ({
    level: 1 + c.below(3),
  })),
  code: withKind('setBlockType', commands.setBlockType, 'code_block'),
  source: withKind('setBlockType', commands.setBlockType, 'mdx_block'),
  toggleMark(c, e) {
    const mark = randomMark(c);
    const own = e.mark(mark);
    return [
      commands.toggleMark(mark.type, mark.attrs),
      (s, p, doc) => doc.State_toggleMark(s, p, own),
    ];
  },
  bullets: withKind('wrapInList', lists.wrapInList, 'bullet_list'),
  numbers: withKind('wrapInList', lists.wrapInList, 'ordered_list', (c) =>
    c.pick([null, { order: 3 }])
  ),
  splitListItem: list('splitListItem'),
  liftListItem: list('liftListItem'),
  sinkListItem: list('sinkListItem'),
  fontSize(c, e) {
    const change = c.pick([
      'increase',
      'decrease',
      'increase',
      10,
      12.345,
      400,
      401,
    ]);
    const own = { increase: 'Increase', decrease: 'Decrease' }[change] ?? {
      $: 'Points',
      _0: change,
    };
    const shown = fontSize.selectedFontSize({ state: e.state, nodeDOM });
    const size = e.doc.State_fontSize(e.ownState, e.p, usual(e));
    assert.deepEqual(
      size,
      { undefined: 'None', '': 'Several' }[shown] ?? { $: 'Points', _0: shown }
    );
    return [
      (s, dispatch) =>
        fontSize.changeFontSize(change)(s, dispatch, { nodeDOM }),
      (s, p, doc) => doc.State_changeFontSize(s, p, own, usual(e)),
    ];
  },
  enterWithSize() {
    const own = (s, p, doc) => {
      const tr = doc.State_enter(s, p);
      if (tr) doc.State_keepFontSize(s, p, tr);
      return tr;
    };
    return [fontSize.keepFontSizeOnEnter(commands.macBaseKeymap.Enter), own];
  },
  enter: key(['Enter']),
  backspace: key([
    'Backspace',
    'Mod-Backspace',
    'Shift-Backspace',
    'Ctrl-h',
    'Alt-Backspace',
  ]),
  delete: key(
    [
      'Delete',
      'Mod-Delete',
      'Ctrl-d',
      'Ctrl-Alt-Backspace',
      'Alt-Delete',
      'Alt-d',
    ],
    'AtEnd'
  ),
  others: key(['Mod-Enter', 'Mod-a', 'Ctrl-a', 'Ctrl-e']),
};

/** A document that is mostly lists in lists, with many empty blocks. */
function randomLists(c) {
  const block = (depth) => {
    if (c.is(0.15))
      return randomNode(
        c,
        c.pick(['horizontal_rule', 'heading', 'code_block', 'blockquote']),
        3
      );
    if (depth < 3 && c.is(0.45)) return randomList(depth + 1);
    return c.is(0.35)
      ? nodes.paragraph.create()
      : randomNode(c, 'paragraph', 3);
  };
  const blocks = (least, depth) =>
    Array.from({ length: least + c.below(3) }, () => block(depth));
  const randomList = (depth) => {
    const first = () =>
      c.is(0.3) ? nodes.paragraph.create() : randomNode(c, 'paragraph', 3);
    const items = Array.from({ length: 1 + c.below(3) }, () =>
      nodes.list_item.create(null, [first(), ...blocks(0, depth)])
    );
    return nodes[c.pick(['bullet_list', 'bullet_list', 'ordered_list'])].create(
      null,
      items
    );
  };
  const doc = nodes.doc.create(null, blocks(1, 0));
  doc.check();
  return doc;
}
/** Something to select. Most commands are for the cursor at an end of a textblock. */
function select(c, doc) {
  if (c.is(0.3)) return randomSelection(c, doc);
  if (c.is(0.1)) {
    // A few characters, which can all be spaces.
    const from = randomPosition(c, doc);
    const to = Math.min(from + 1 + c.below(3), doc.content.size);
    return state.TextSelection.between(
      doc.resolve(from),
      doc.resolve(randomPosition(c, doc, to, to))
    );
  }
  const { $from, $to, empty } = randomSelection(c, doc);
  if (!$from.parent.isTextblock || !$to.parent.isTextblock)
    return Selection.near($from);
  const at = (pos) => Selection.near(doc.resolve(pos));
  if (empty || c.is(0.5)) return at(c.is(0.5) ? $from.start() : $from.end());
  return state.TextSelection.create(doc, $from.start(), $to.end());
}

/** Runs a command with both, which have to agree on whether it applies and what it does. */
function runBoth(c, e, name) {
  const [original, own] = COMMANDS[name](c, e);
  const shown = `${name} at ${text(e.state.selection)} in ${text(e.state.doc)}`;
  let tr;
  const applies = crashes(() => original(e.state, (made) => (tr = made)));
  const made = own(e.ownState, e.p, e.doc);
  // The original stumbles over some things, where ours gives nothing or goes on with something else.
  if (applies === 'refused') return false;
  assert.equal(made !== undefined, applies, shown);
  if (!made) return false;
  [e.tr, e.own] = [tr, made];
  const steps = made.steps.map((step, i) =>
    writeStep(e.ours, made.docs[i], step)
  );
  assert.deepEqual(steps, tr.steps.map(readStep), shown);
  e.compareEdit(shown);
  assert.equal(made.scrollIntoView, tr.scrolledIntoView, shown);
  e.apply(shown);
  return true;
}

runs('commands', 3000, (ours, c) => {
  const original = c.is(0.5) ? randomLists(c) : randomDocument(c);
  const e = new Editors(ours, original, select(c, original));
  for (let i = 0; i < 12 && !e.broken; i++) {
    e.now += c.pick([100, 1000]);
    if (c.is(0.1)) e.keepOnly();
    if (c.is(0.1)) e.undo('undo');
    else if (c.is(0.1)) randomEdit(c, e) && e.apply('edit');
    else if (c.is(0.25)) {
      e.begin();
      e.select(select(c, e.state.doc));
      e.apply('select');
    } else runBoth(c, e, c.pick(Object.keys(COMMANDS)));
  }
});

/** What some keys type that the original's table doesn't have. */
const KEYS = [
  'Dead',
  'Unidentified',
  'Process',
  'Enter',
  'Delete',
  '',
  ' ',
  '¡',
  'é',
  '漢',
  '😀',
  'ß',
  '€',
  'e\u0301',
];
const TYPED = [..."abcdefghijklmnopqrstuvwxyz0123456789;=,-./`[]\\'"];
const HELD = ['shift', 'ctrl', 'alt', 'meta'];
/** What a browser calls each system. */
const SYSTEMS = {
  Mac: 'MacIntel',
  IPhone: 'iPhone',
  IPad: 'iPad',
  Windows: 'Win32',
  Linux: 'Linux x86_64',
};
const hasCommand = (system) => ['Mac', 'IPhone', 'IPad'].includes(system);
/** All names that a key can have with others held, written our way. */
function* namesOf(key, system) {
  const command = hasCommand(system);
  const held = ['Mod-', command ? 'Ctrl-' : 'Meta-', 'Alt-', 'Shift-'];
  for (let i = 0; i < 16; i++)
    yield held.filter((_, k) => i & (1 << k)).join('') + key;
}
async function load([system, name]) {
  const { keymap, codes } = await loadKeymap(
    JSON.stringify({ platform: name, userAgent: '' })
  );
  const keys = new Set([
    ...KEYS,
    ...TYPED,
    ...Object.values(codes.base),
    ...Object.values(codes.shift),
  ]);
  const names = [...keys]
    .filter(Boolean)
    .flatMap((key) => [...namesOf(key, system)]);
  // Every name has something to do that notes it, and then lets the next one try.
  const looked = [];
  const handler = keymap.keydownHandler(
    Object.fromEntries(names.map((n) => [n, () => looked.push(n) && false]))
  );
  const look = (event) => handler({}, event) || looked.splice(0);
  return {
    system,
    name,
    names,
    codes: { ...codes.base, ...codes.shift },
    look,
  };
}
const loaded = await Promise.all(Object.entries(SYSTEMS).map(load));
runs('names of keys', 20000, ({ doc, systems }, c) => {
  const { system, name, codes, look } = c.pick(loaded);
  assert.equal(systems.System_named(name), system);
  const code = c.is(0.1) ? c.below(256) : Number(c.pick(Object.keys(codes)));
  const typed = c.is(0.3)
    ? c.pick(KEYS)
    : c.is(0.5)
      ? codes[code]
      : c.pick(TYPED);
  const press = { key: typed ?? 'Unidentified', code };
  for (const held of HELD) press[held] = c.is(0.35);
  const event = { key: press.key, keyCode: code };
  for (const held of HELD) event[`${held}Key`] = press[held];
  assert.deepEqual(
    doc.KeyPress_names(press, system),
    look(event),
    text(press) + system
  );
});
test('keys that are the same in every editor', () => {
  const [{ doc }] = builds;
  for (const { system, names } of loaded) {
    const theirs =
      commands[hasCommand(system) ? 'macBaseKeymap' : 'pcBaseKeymap'];
    for (const name of [...names, ...Object.keys(theirs)]) {
      assert.equal(
        doc.baseCommand(name, system) !== undefined,
        name in theirs,
        `${name} on ${system}`
      );
    }
  }
});
