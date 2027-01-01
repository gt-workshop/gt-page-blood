// Everything there is to see, hear and find out about a page at one moment, as lines of text and a picture.
import { listening } from './listening.mjs';
import { noise } from './noise.mjs';
import { readCopied } from './page/copied.mjs';

const uuid = new RegExp(noise.uuids, 'g');
const hashes = new RegExp(noise.hashes, 'g');
const secrets = new RegExp(noise.secrets, 'g');
const noAttributes = new RegExp(noise.noAttributes, 'g');
const silent = noise.messages.map((text) => new RegExp(text));
const repeated = noise.repeated.map((text) => new RegExp(text));
/** Without the lines that have been there before, if that says nothing. */
const once = (lines) =>
  lines.filter(
    (line, i) =>
      lines.indexOf(line) === i || !repeated.some((p) => p.test(line))
  );

export async function capture({
  name,
  page,
  devtools,
  outside,
  clipboard,
  log,
  downloads,
  origin,
  read,
  without,
  hasFinger,
}) {
  const { data } = await devtools.send('Page.captureScreenshot', {
    format: 'png',
    optimizeForSpeed: true,
  });
  const seen = await page.evaluate(read, { noise, without });
  // A saved editor runs in a frame of its own.
  const frames = [];
  for (const frame of page.frames().slice(1)) {
    const inside = await frame
      .evaluate(read, { noise, without })
      .catch(() => undefined);
    if (inside)
      frames.push(
        ...inside.page.map((line) =>
          // The lines of a frame come after those of the frames before it.
          line.replaceAll(
            /\(line (\d+)\)/g,
            (_, number) => `(line ${frames.length + Number(number)})`
          )
        ),
        `focus: ${inside.focus}`,
        ...inside.selection.map((line) => `selection: ${line}`)
      );
  }
  await page.evaluate(layOutAll, noise.classes);
  const { nodes } = await devtools.send('Accessibility.getFullAXTree');
  await page.evaluate(leaveOutAgain);
  const leftOut = await numbers(devtools, without);
  const last = await numbers(devtools, noise.last.join(', '));
  const { copied, hints } = await page.evaluate(() => {
    const noted = {
      copied: window.__still.copied,
      hints: window.__still.hints,
    };
    window.__still.copied = false;
    window.__still.hints = [];
    return noted;
  });
  const copies = copied ? await clipboard.read() : [];
  if (copied) await page.bringToFront();
  /** The editor writes what it copies itself, and Chrome writes what somebody has selected beside that. */
  const linesOf = (type, text) =>
    type === 'text/html' && !text.includes('data-pm-slice')
      ? page.evaluate(readCopied, { html: text, noise })
      : text.replace(noAttributes, 'null');
  const files = await Promise.all(downloads.splice(0));

  const parts = {
    page: seen.page,
    frames,
    accessibility: tree(nodes, leftOut, last),
    focus: [seen.focus],
    // What a finger has touched looks as if a mouse were over it, until the next touch. That explains a picture.
    pointed: hasFinger ? [seen.pointed] : [],
    listening: hasFinger ? await listening(devtools) : [],
    selection: seen.selection,
    title: [seen.title],
    address: [seen.address],
    stored: seen.stored.flatMap(([key, value]) => entry(key, value)),
    requests: once(inOrder(outside.asked.splice(0))),
    messages: [...log.splice(0), ...hints]
      .filter((text) => !silent.some((p) => p.test(text)))
      .toSorted((a, b) => (kind(a) < kind(b) ? -1 : kind(a) > kind(b) ? 1 : 0)),
    clipboard: (
      await Promise.all(
        copies.map(async ([type, text]) =>
          block(type, await linesOf(type, text))
        )
      )
    ).flat(),
    files: files.flatMap(([file, text]) => block(file, text)),
  };
  return {
    name,
    picture: Buffer.from(data, 'base64'),
    parts: withoutChance(parts, origin),
    ...(await page.evaluate(howLarge)),
  };
}

/**
 * Lets the browser lay out what it leaves out while it's out of sight. Until then, a screen reader gets the texts in it, but
 * not the signs of a list. As soon as somebody reads there, all of it is laid out. Runs in the page.
 */
function layOutAll(classes) {
  const sheet = new CSSStyleSheet();
  const all = classes.map((name) => `.${name}`).join(', ');
  sheet.replaceSync(`${all} { content-visibility: visible !important; }`);
  document.adoptedStyleSheets.push(sheet);
}
function leaveOutAgain() {
  document.adoptedStyleSheets.pop();
}
/** Whether two fingers have made the page larger, and whether they had at an earlier moment. */
function howLarge() {
  const isLarger = visualViewport.scale !== 1;
  window.__wasLarger ||= isLarger;
  return { isLarger, wasLarger: window.__wasLarger };
}

/** Parts of a capture without what is another one each time. Random ids count by when they are met first. */
export function withoutChance(parts, origin) {
  const ids = new Map();
  for (const lines of Object.values(parts))
    for (const [i, line] of lines.entries())
      lines[i] = line
        .replace(secrets, '(made up)')
        .replaceAll(origin, 'http://page')
        .replace(hashes, '$1$2')
        .replace(uuid, (id) => {
          if (!ids.has(id)) ids.set(id, `id-${ids.size + 1}`);
          return ids.get(id);
        });
  return parts;
}

/** What was asked for, as lines. Things that are only read between two changes may be read in any order. */
function inOrder(asked) {
  const isReading = ([line]) => line?.startsWith('GET ');
  const ordered = [];
  for (let i = 0; i < asked.length; ) {
    let end = i + 1;
    if (isReading(asked[i]))
      while (end < asked.length && isReading(asked[end])) end++;
    ordered.push(
      ...asked
        .slice(i, end)
        .toSorted(([a], [b]) => (a < b ? -1 : Number(a > b)))
    );
    i = end;
  }
  return ordered.flat();
}

/** Messages come in on several ways, so only the order of those of one kind is certain. */
const kind = (message) => message.split(':', 1)[0];

const block = (name, text) => [
  name,
  ...text.split('\n').map((line) => `  ${line}`),
];

/** A stored value as indented lines, so that a difference can be found in it. */
export function entry(key, value) {
  if (!Array.isArray(value) || !key.startsWith('gt.page '))
    return [`${key}: ${JSON.stringify(value)}`];
  // Documents are kept in the order of their random ids.
  const rows = value
    .map((row) => JSON.stringify(row, null, 1))
    .sort((a, b) => (a.replace(uuid, '') < b.replace(uuid, '') ? -1 : 1));
  return [
    key,
    ...rows.flatMap((row) => row.split('\n').map((line) => `  ${line}`)),
  ];
}

/** The numbers by which the browser knows the elements of a selector. */
async function numbers(devtools, selector) {
  if (!selector) return new Set();
  const { root } = await devtools.send('DOM.getDocument', { depth: 0 });
  const { nodeIds } = await devtools.send('DOM.querySelectorAll', {
    nodeId: root.nodeId,
    selector,
  });
  const found = await Promise.all(
    nodeIds.map((nodeId) => devtools.send('DOM.describeNode', { nodeId }))
  );
  return new Set(found.map(({ node }) => node.backendNodeId));
}

/** Names of things that say nothing beyond what the page's elements say. */
const COMMON = new Set([
  'focusable',
  'editable',
  'settable',
  'labelledby',
  'describedby',
  'controls',
  'owns',
  'activedescendant',
  'url',
]);
const PLAIN = new Set(['none', 'generic', 'InlineTextBox', 'LineBreak']);

/**
 * The accessibility tree, as lines. Elements with the numbers in `leftOut` are skipped with all that's in them, and those
 * with the numbers in `last` come after the others around them.
 */
function tree(nodes, leftOut, last) {
  const byId = new Map(nodes.map((node) => [node.nodeId, node]));
  const lines = [];
  const isText = (node) => node.role?.value === 'StaticText' && !node.ignored;
  function visit(node, depth) {
    const role = node.role?.value;
    const name = node.name?.value ?? '';
    let next = depth;
    if (role === 'InlineTextBox' || leftOut.has(node.backendDOMNodeId)) return;
    if (!node.ignored && !(PLAIN.has(role) && !name)) {
      const states = (node.properties ?? [])
        .filter(
          ({ name: key, value }) =>
            !COMMON.has(key) && value.value !== undefined
        )
        .map(({ name: key, value }) => `${key}=${value.value}`)
        .sort();
      const said = [
        role,
        name && JSON.stringify(name),
        node.value?.value !== undefined &&
          `value=${JSON.stringify(node.value.value)}`,
        // The browser leaves out one that repeats the name, but only once it has laid out the element.
        node.description?.value &&
          node.description.value !== name &&
          `description=${JSON.stringify(node.description.value)}`,
        ...states,
      ].filter(Boolean);
      lines.push('  '.repeat(depth) + said.join(' '));
      next++;
    }
    const isLast = (child) => last.has(child.backendDOMNodeId);
    const children = (node.childIds ?? [])
      .map((id) => byId.get(id))
      .filter(Boolean)
      .sort((a, b) => isLast(a) - isLast(b));
    for (let i = 0; i < children.length; i++) {
      if (!isText(children[i])) {
        visit(children[i], next);
        continue;
      }
      // A text may be in several pieces. Nobody hears the spaces around it.
      let text = '';
      for (; i < children.length && isText(children[i]); i++)
        text += children[i].name?.value ?? '';
      i--;
      const heard = text.replaceAll(/\s+/g, ' ').trim();
      if (heard)
        lines.push(`${'  '.repeat(next)}StaticText ${JSON.stringify(heard)}`);
    }
  }
  if (nodes[0]) visit(nodes[0], 0);
  return lines;
}
