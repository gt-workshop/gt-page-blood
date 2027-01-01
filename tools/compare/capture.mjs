// Everything there is to see, hear and find out about a page at one moment, as lines of text and a picture.
import { noise } from './noise.mjs';

const uuid = new RegExp(noise.uuids, 'g');
const hashes = new RegExp(noise.hashes, 'g');
const silent = noise.messages.map((text) => new RegExp(text));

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
}) {
  const { data } = await devtools.send('Page.captureScreenshot', {
    format: 'png',
    optimizeForSpeed: true,
  });
  const seen = await page.evaluate(read, noise);
  // A saved editor runs in a frame of its own.
  const frames = [];
  for (const frame of page.frames().slice(1)) {
    const inside = await frame.evaluate(read, noise).catch(() => undefined);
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
  const { nodes } = await devtools.send('Accessibility.getFullAXTree');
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
  const files = await Promise.all(downloads.splice(0));

  const parts = {
    page: seen.page,
    frames,
    accessibility: tree(nodes),
    focus: [seen.focus],
    selection: seen.selection,
    title: [seen.title],
    address: [seen.address],
    stored: seen.stored.flatMap(([key, value]) => entry(key, value)),
    requests: outside.asked.splice(0),
    messages: [...log.splice(0), ...hints].filter(
      (text) => !silent.some((p) => p.test(text))
    ),
    clipboard: copies.flatMap(([type, text]) => block(type, text)),
    files: files.flatMap(([file, text]) => block(file, text)),
  };
  // Random ids count by when they are met first.
  const ids = new Map();
  for (const lines of Object.values(parts))
    for (const [i, line] of lines.entries())
      lines[i] = line
        .replaceAll(origin, 'http://page')
        .replace(hashes, '$1$2')
        .replace(uuid, (id) => {
          if (!ids.has(id)) ids.set(id, `id-${ids.size + 1}`);
          return ids.get(id);
        });
  return { name, picture: Buffer.from(data, 'base64'), parts };
}

const block = (name, text) => [
  name,
  ...text.split('\n').map((line) => `  ${line}`),
];

/** A stored value as indented lines, so that a difference can be found in it. */
function entry(key, value) {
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

/** The accessibility tree, as lines. */
function tree(nodes) {
  const byId = new Map(nodes.map((node) => [node.nodeId, node]));
  const lines = [];
  function visit(node, depth) {
    const role = node.role?.value;
    const name = node.name?.value ?? '';
    let next = depth;
    if (role === 'InlineTextBox') return;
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
        node.description?.value &&
          `description=${JSON.stringify(node.description.value)}`,
        ...states,
      ].filter(Boolean);
      lines.push('  '.repeat(depth) + said.join(' '));
      next++;
    }
    for (const id of node.childIds ?? []) {
      const child = byId.get(id);
      if (child) visit(child, next);
    }
  }
  if (nodes[0]) visit(nodes[0], 0);
  return lines;
}
