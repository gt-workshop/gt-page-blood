// Compares what a screen reader hears of the original in Chrome with what it hears of the native window.
import {
  differences,
  said,
  told,
} from '../../../packages/access/test/compared.mjs';
import { thing } from '../../../packages/access/test/ours.mjs';

/** What the list of a select is in Chrome's protocol. There are boxes around its options that belong to the browser. */
const LIST = 'MenuListPopup';
/** How somebody can write in it: `plaintext` is a field of the browser, and `richtext` a document. */
const editable = ({ properties }) =>
  properties?.find(({ name }) => name === 'editable')?.value.value;

/**
 * What Chrome tells of a page: the `ids` of its nodes in the order in which somebody hears them, and the `things` they are.
 * The elements in `outer` are only there in a browser.
 */
export function read(nodes, outer = []) {
  const byId = new Map(nodes.map((node) => [node.nodeId, node]));
  const ids = new Set();
  function add(node, isOwn) {
    const id = node.backendDOMNodeId;
    const role = node.role?.value;
    const isInList = isOwn || role === LIST;
    // The first one is the page itself, and lines of a text have no number.
    const isHeard = id && node.parentId && !node.ignored;
    if (isHeard && !outer.includes(id) && (!isInList || role === 'option'))
      ids.add(id);
    // The browser keeps to itself what is in its fields.
    if (editable(node) !== 'plaintext')
      for (const child of node.childIds) add(byId.get(child), isInList);
  }
  add(nodes[0]);
  const things = said({ nodes }, ids);
  // The window says so only when somebody asks, and what is in a document is compared by itself.
  for (const node of nodes)
    if (editable(node) === 'richtext' && things.has(node.backendDOMNodeId))
      things.get(node.backendDOMNodeId).value = '';
  // Nobody finds something in the window that isn't heard there by itself.
  for (const { ties } of things.values())
    for (const [why, to] of Object.entries(ties))
      ties[why] = to.filter((id) => ids.has(id));
  return { ids: [...ids], things };
}

/** Asks Chrome about the page that it shows now. */
export async function listen(page) {
  const devtools = await page.context().newCDPSession(page);
  const { root } = await devtools.send('DOM.getDocument');
  const { nodeIds } = await devtools.send('DOM.querySelectorAll', {
    ...{ nodeId: root.nodeId, selector: 'body, #root' },
  });
  const outer = [];
  for (const nodeId of nodeIds) {
    const { node } = await devtools.send('DOM.describeNode', { nodeId });
    outer.push(node.backendNodeId);
  }
  const { nodes } = await devtools.send('Accessibility.getFullAXTree');
  await devtools.detach();
  return read(nodes, outer);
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
  const places = new Map(heard.map(([number], i) => [number, i]));
  const things = new Map();
  const ties = [];
  for (const [i, [, around, line, , tied]] of heard.entries()) {
    const words = line.split('\t');
    things.set(i, { ...thing(words), parent: places.get(around) ?? -1 });
    for (const [why, to] of tied)
      ties.push({ from: i, to: places.get(to), why });
  }
  return { things, ties };
}

const quoted = (value) =>
  typeof value === 'string' ? `“${value}”` : String(value ?? 'nothing');

/** Everything that a screen reader would hear differently, in words, and how many things there are. */
export function compareHeard(theirs, heard) {
  const ours = known(heard);
  const mine = [...ours.things.values()].map(told);
  const places = pair(
    theirs.ids.map((id) => theirs.things.get(id)),
    mine
  );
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
