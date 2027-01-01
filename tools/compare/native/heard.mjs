// Compares what a screen reader hears of the original in Chrome with what it hears of the native window.
import {
  differences,
  said,
  told,
} from '../../../packages/access/test/compared.mjs';
import { thing } from '../../../packages/access/test/ours.mjs';

/** What the list of a select is in Chrome's protocol. There are boxes around its options that belong to the browser. */
const LIST = 'MenuListPopup';
/** What a line of a text is there. */
const LINE = 'InlineTextBox';
/** How somebody can write in it: `plaintext` is a field of the browser, and `richtext` a document. */
const editable = ({ properties }) =>
  properties?.find(({ name }) => name === 'editable')?.value.value;

/** The place of the message beside a field among the numbers of the nodes. */
const MESSAGE = 'message';
/** What the protocol would say of it. Playing a scene keeps Chrome from showing it, see ../page/still.mjs. */
const alert = (words) => ({
  ...{ nodeId: MESSAGE, backendDOMNodeId: MESSAGE, childIds: [] },
  ...{ role: { value: 'alert' }, chromeRole: { value: 2 } },
  name: {
    value: words,
    sources: [{ type: 'attribute', value: { value: words } }],
  },
  properties: [{ name: 'live', value: { value: 'assertive' } }],
});

/**
 * What Chrome tells of a page: the `ids` of its nodes in the order in which somebody hears them, and the `things` they are.
 * Chrome numbers the elements, and these are special:
 *
 * - those in `outer` are only there in a browser,
 * - those in `rooms` hear everything for React, which Chrome takes for a reason to tell them,
 * - those in `documents` have a text that is compared by itself.
 */
export function read(
  all,
  { outer = [], rooms = [], documents = [], message } = {}
) {
  // A text that comes from a stylesheet has no number of its own.
  const nodes = all.map((node) =>
    node.backendDOMNodeId || node.role?.value === LINE
      ? node
      : { ...node, backendDOMNodeId: `text ${node.nodeId}` }
  );
  if (message) {
    nodes.push({ ...alert(message), parentId: nodes[0].nodeId });
    nodes[0] = { ...nodes[0], childIds: [MESSAGE, ...nodes[0].childIds] };
  }
  const byId = new Map(nodes.map((node) => [node.nodeId, node]));
  const ids = new Set();
  function add(node, isOwn) {
    const id = node.backendDOMNodeId;
    const role = node.role?.value;
    const isInList = isOwn || role === LIST;
    // The first one is the page itself.
    const isHeard = role !== LINE && node.parentId && !node.ignored;
    if (isHeard && !outer.includes(id) && (!isInList || role === 'option'))
      ids.add(id);
    // The browser keeps to itself what is in its fields.
    if (editable(node) !== 'plaintext')
      for (const child of node.childIds) add(byId.get(child), isInList);
  }
  add(nodes[0]);
  const things = said({ nodes }, ids);
  // The window says so only when somebody asks.
  for (const id of documents) if (things.has(id)) things.get(id).value = '';
  // Nobody finds something in the window that isn't heard there by itself.
  for (const { ties } of things.values())
    for (const [why, to] of Object.entries(ties))
      ties[why] = to.filter((id) => ids.has(id));
  const heard = {
    ...{ ids: [...ids], things },
    rooms: rooms.filter((id) => ids.has(id)),
  };
  return boxesIn(heard).reduce(without, heard);
}

/** The numbers of what only holds the controls of a video together. Each browser has other ones there, and nobody hears them. */
function boxesIn({ ids, things }) {
  const isIn = (id) => {
    const thing = things.get(id);
    return !!thing && (/^Video\b/.test(thing.role) || isIn(thing.parent));
  };
  return ids.filter((id) => {
    const { role, name, parent } = things.get(id);
    return /^generic\b/i.test(role) && !name && isIn(parent);
  });
}

/** What finds the special elements in a page, see [[read]]. React marks those in which it hears everything. */
const SPECIAL = {
  outer: () => [...document.querySelectorAll('body, #root')],
  rooms: () =>
    [...document.querySelectorAll('body *')].filter((element) =>
      Object.keys(element).some((key) => key.startsWith('_reactListening'))
    ),
  documents: () => [...document.querySelectorAll('.ProseMirror')],
};
/**
 * Runs in the page: what the message beside a field says. Chrome tells it until the field is right or loses the focus.
 */
function messageNow() {
  const field = document.activeElement;
  const noted = window.__still.hints.splice(0).at(-1);
  const text = noted?.match(/^hint at (?:".*"|undefined): (.*)$/s)?.[1];
  if (text) window.__told = { field, text };
  const told = window.__told;
  return told?.field === field && !field.validity?.valid
    ? told.text
    : undefined;
}

/** Asks Chrome about the page that it shows now. */
export async function listen(page) {
  const devtools = await page.context().newCDPSession(page);
  const special = { message: await page.evaluate(messageNow) };
  for (const [what, find] of Object.entries(SPECIAL)) {
    special[what] = [];
    const { result: list } = await devtools.send('Runtime.evaluate', {
      expression: `(${find})()`,
    });
    const { result: found } = await devtools.send('Runtime.getProperties', {
      ...{ objectId: list.objectId, ownProperties: true },
    });
    for (const { name, value } of found) {
      if (!/^\d+$/.test(name)) continue;
      const { objectId } = value;
      const { node } = await devtools.send('DOM.describeNode', { objectId });
      special[what].push(node.backendNodeId);
    }
  }
  const { nodes } = await devtools.send('Accessibility.getFullAXTree');
  await devtools.detach();
  return read(nodes, special);
}

/** How much speaks for it that two things are the same one. */
const likeness = (a, b) => (a.role !== b.role ? 0 : a.name === b.name ? 4 : 1);

/**
 * Finds the same things in two lists, in their order: those with the same role, and with the same name wherever that is
 * possible. Gives for each one of `ours` its place in `theirs`, if it has one.
 */
export function pair(theirs, ours) {
  const isSame = (a, b) => a && b && likeness(a, b) === 4;
  const places = [];
  let first = 0;
  while (isSame(theirs[first], ours[first])) places[first] = first++;
  let last = 0;
  const most = Math.min(theirs.length, ours.length) - first;
  while (last < most && isSame(theirs.at(-1 - last), ours.at(-1 - last))) {
    last++;
    places[ours.length - last] = theirs.length - last;
  }
  const [a, b] = [theirs, ours].map((all) =>
    all.slice(first, all.length - last)
  );
  /** How well the rest fits from here on. */
  const fit = Array.from(
    { length: a.length + 1 },
    () => new Uint32Array(b.length + 1)
  );
  const both = (i, j) => {
    const like = likeness(a[i], b[j]);
    return like && like + fit[i + 1][j + 1];
  };
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      fit[i][j] = Math.max(both(i, j), fit[i + 1][j], fit[i][j + 1]);
  for (let i = 0, j = 0; fit[i][j]; )
    if (both(i, j) === fit[i][j]) places[first + j++] = first + i++;
    else if (fit[i + 1][j] === fit[i][j]) i++;
    else j++;
  return places;
}

/** What the window says it has told, with numbers from 0 in the order in which somebody hears that. */
function known(heard) {
  const all = new Map(
    heard.map(([number, parent, line, , tied]) => {
      const one = { ...thing(line.split('\t')), parent, tied };
      return [number, one];
    })
  );
  const told = { ids: [...all.keys()], things: all };
  const { ids, things: rest } = boxesIn(told).reduce(without, told);
  const places = new Map(ids.map((number, i) => [number, i]));
  const things = new Map();
  const ties = [];
  for (const [i, number] of ids.entries()) {
    const { tied, parent, ...one } = rest.get(number);
    things.set(i, { ...one, parent: places.get(parent) ?? -1 });
    for (const [why, to] of tied)
      ties.push({ from: i, to: places.get(to), why });
  }
  return { things, ties };
}

const quoted = (value) =>
  typeof value === 'string' ? `“${value}”` : String(value ?? 'nothing');

/** The same without one of the things. What is in it is in the one around it then. */
function without({ ids, things, rooms }, gone) {
  const { parent } = things.get(gone);
  const rest = ids
    .filter((id) => id !== gone)
    .map((id) => {
      const thing = things.get(id);
      return [id, thing.parent === gone ? { ...thing, parent } : thing];
    });
  return { ids: rest.map(([id]) => id), things: new Map(rest), rooms };
}
const pairOf = ({ ids, things }, mine) =>
  pair(
    ids.map((id) => things.get(id)),
    mine
  );

/** Everything that a screen reader would hear differently, in words, and how many things there are. */
export function compareHeard(original, heard) {
  const ours = known(heard);
  const mine = [...ours.things.values()].map(told);
  // Nothing but React makes Chrome tell most of the rooms, so ours has none of them.
  let theirs = original.rooms.reduce(without, original);
  let places = pairOf(theirs, mine);
  if (original.rooms.length && mine.some((_, i) => places[i] === undefined)) {
    const own = new Set(pairOf(original, mine).map((i) => original.ids[i]));
    theirs = original.rooms
      .filter((room) => !own.has(room))
      .reduce(without, original);
    places = pairOf(theirs, mine);
  }
  // Those of Chrome that have no place in ours come after all others.
  const found = new Set(places);
  const ids = mine.map((_, i) => theirs.ids[places[i]]);
  ids.push(...theirs.ids.filter((_, i) => !found.has(i)));
  const name = (at) => theirs.things.get(ids[at])?.name ?? mine[at]?.name ?? '';
  const all = differences(theirs.things, ids, ours);
  return {
    said: all.map(({ what, at, ours: own, chrome }) =>
      what === 'missing' || what === 'too many'
        ? `${what}: ${chrome ?? own} ${quoted(name(at))}`
        : `${what}: ${quoted(own)} and should be ${quoted(chrome)}, in ${quoted(name(at))}`
    ),
    count: ids.length,
    moved: new Set(all.map(({ at }) => at)).size,
  };
}

/** One thing as a line: what it is and called, and all that isn't as usual. */
function line({ role, name, parent: _, ties: __, ...rest }, depth) {
  const more = Object.entries(rest)
    .filter(([, value]) => value && value !== 'Nothing')
    .map(([key, value]) => (value === true ? ` ${key}` : ` ${key}=${value}`));
  return `${'  '.repeat(depth)}${role} ${JSON.stringify(name)}${more.toSorted().join('')}\n`;
}
/** Both lists as text, so that somebody can read them beside each other. */
export function inWords(theirs, heard) {
  const ours = known(heard).things;
  const write = (things, around) => {
    const depths = new Map();
    return [...things]
      .map(([key, one]) => {
        depths.set(key, (depths.get(around(one)) ?? -1) + 1);
        return line(one, depths.get(key));
      })
      .join('');
  };
  return [
    write(
      theirs.ids.map((id) => [id, theirs.things.get(id)]),
      ({ parent }) => parent
    ),
    write(
      [...ours].map(([i, one]) => [i, { ...told(one), parent: one.parent }]),
      ({ parent }) => parent
    ),
  ];
}
