// Writes a page that Chrome has shown in the lines of `access.trial.pages`, so that our side reads the same elements with the
// same looks.
import { STYLES } from './chrome.mjs';

const clean = (text) =>
  text.replaceAll('\\', '\\\\').replaceAll('\n', '\\n').replaceAll('\t', '\\t');
/** What one of the lists of a snapshot says about some of its nodes. */
const few = (list) =>
  new Map(
    (list?.index ?? []).map((node, i) => [node, list.value?.[i] ?? true])
  );

/** The lines, and the number that Chrome has for each of our nodes. */
export function written({ snapshot, sets }, name) {
  const { documents, strings } = snapshot;
  const [{ nodes, layout }] = documents;
  const page = {
    strings,
    nodes,
    layout,
    boxes: new Map(layout.nodeIndex.map((node, i) => [node, i])),
    children: Map.groupBy(
      nodes.parentIndex.keys(),
      (i) => nodes.parentIndex[i]
    ),
    drawn: few(nodes.pseudoType),
    heard: few(nodes.isClickable),
    typed: few(nodes.inputValue),
    texts: few(nodes.textValue),
    checked: few(nodes.inputChecked),
    chosen: few(nodes.optionSelected),
    sets: Object.fromEntries(
      Object.entries(sets).map(([set, all]) => [set, new Set(all)])
    ),
    lines: [`page\t${name}`],
    ids: [],
  };
  const body = nodes.nodeName.findIndex((n) => strings[n] === 'BODY');
  for (const child of page.children.get(body) ?? []) write(page, child, 0);
  page.lines.push('end');
  return { lines: page.lines.join('\n'), ids: page.ids };
}

function write(page, at, depth) {
  const { nodes, strings, lines, ids, sets, children } = page;
  if (page.drawn.has(at)) return;
  const number = nodes.backendNodeId[at];
  if (nodes.nodeType[at] === 3) {
    const text = strings[nodes.nodeValue[at]];
    if (!text) return;
    lines.push(`text\t${depth}\t${clean(text)}`);
    ids.push(number);
    return;
  }
  if (nodes.nodeType[at] !== 1) return;
  const tag = strings[nodes.nodeName[at]].toLowerCase();
  const given = givenOf(page, at);
  lines.push(`node\t${depth}\t${tag}\t${look(page, at).join('\t')}`);
  ids.push(number);
  for (const [key, value] of given) {
    const isState = tag === 'input' && /^(value|checked)$/.test(key);
    if (isState || /^(style|src|data-i|onclick)$/.test(key)) continue;
    lines.push(`given\t${key}\t${clean(value)}`);
  }
  // Chrome says that people can press many things by themselves.
  const isOwn = /^(button|input|select|textarea|summary|option|label)$/;
  if (page.heard.has(at) && !isOwn.test(tag) && given.has('onclick'))
    lines.push('hears');
  if (tag === 'input' && /^(checkbox|radio)$/.test(given.get('type')))
    lines.push(`given\tchecked\t${page.checked.has(at)}`);
  else if (tag === 'input' && page.typed.has(at))
    lines.push(`holds\t${clean(strings[page.typed.get(at)] ?? '')}`);
  if (tag === 'textarea')
    lines.push(`holds\t${clean(strings[page.texts.get(at)] ?? '')}`);
  if (tag === 'option' && page.chosen.has(at)) lines.push('given\tselected\t');
  if (sets.invalid.has(number) && !sets.required.has(number))
    if (/^(input|textarea|select)$/.test(tag)) lines.push('is\tproblem');
  if (sets.focus.has(number)) lines.push('is\tfocus');
  if (sets.modal.has(number)) lines.push('is\tmodal');
  if (sets.popover.has(number)) lines.push('is\topen');
  if (tag === 'svg') return void lines.push('is\traw');
  if (tag === 'textarea') return;
  for (const child of children.get(at) ?? []) write(page, child, depth + 1);
}

function givenOf({ nodes, strings }, at) {
  const list = nodes.attributes[at] ?? [];
  const out = new Map();
  for (let i = 0; i < list.length; i += 2)
    out.set(strings[list[i]], strings[list[i + 1]] ?? '');
  return out;
}

const FREE = /^(absolute|fixed)$/;
const SEEN = /^(visible|clip)$/;
/** What is gone with `display: contents`, since there is nothing in it that could take its place. */
const ONE_PIECE = /^(br|img|input|progress|select|svg|textarea)$/;

/** The next thing around a node that has a box. */
function up({ nodes, boxes }, at) {
  let here = nodes.parentIndex[at];
  while (!boxes.has(here)) here = nodes.parentIndex[here];
  return here;
}

/** How an element is laid out: its flow, its place and letters for the rest. */
function look(page, at) {
  const { layout, strings, nodes, boxes, children } = page;
  const isSomewhere = (one) =>
    boxes.has(one) || (children.get(one) ?? []).some(isSomewhere);
  if (!boxes.has(at)) {
    const tag = strings[nodes.nodeName[at]].toLowerCase();
    const isThrough =
      givenOf(page, at).get('style') === 'display:contents' &&
      !ONE_PIECE.test(tag);
    if (!isThrough && !isSomewhere(at)) return ['none', 'inflow', ''];
    // What it holds gets these from around it.
    return [
      'through',
      'inflow',
      look(page, up(page, at))[2].replace(/[os]/g, ''),
    ];
  }
  const box = boxes.get(at);
  const style = Object.fromEntries(
    STYLES.map((name, i) => [name, strings[layout.styles[box][i]]])
  );
  const { display, position } = style;
  const flow =
    { none: 'none', contents: 'through', inline: 'inline' }[display] ??
    (display.startsWith('inline-') ? 'letter' : 'block');
  const place = FREE.test(position)
    ? 'free'
    : position === 'static'
      ? 'inflow'
      : 'moved';
  const [all, room] = [layout.scrollRects, layout.clientRects].map(
    (rects) => rects?.[box] ?? []
  );
  const cuts =
    !SEEN.test(style['overflow-x']) || !SEEN.test(style['overflow-y']);
  const letters = [
    style.visibility !== 'visible' && 'h',
    cuts && (all[2] > room[2] || all[3] > room[3]) && 'o',
    /flex|grid/.test(display) && 's',
    !/^(collapse|preserve-breaks)$/.test(style['white-space-collapse']) && 'k',
  ];
  return [flow, place, letters.filter(Boolean).join('')];
}
