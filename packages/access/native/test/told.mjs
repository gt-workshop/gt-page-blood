// Holds beside each other what Chrome and our window have told a program that asks with UI Automation, thing by thing and value
// by value. packages/access/native/trial/windows/probe.c says how it is written down.
import { readFileSync } from 'node:fs';

/** The names of the system's numbers, as far as packages/access/windows has one for them. */
const NAMES = new Map(
  [
    ...readFileSync(
      new URL('../../windows/numbers.blood', import.meta.url),
      'utf8'
    ).matchAll(/const (\w+): i32 = ([345]\d{4})\n/g),
  ].map(([, name, number]) => [number, name])
);
const named = (number) => NAMES.get(`${number}`) ?? `${number}`;

/** Where things are, and how letters look. Nobody lays a made-up page out. */
const PLACES = new Set(['30001', '30014', '30022']);
const LOOKS = new Set(
  [40001, 40005, 40006, 40007, 40008, 40009, 40014, 40026, 40030].map(String)
);
/** Values that stand for other things. */
const THINGS = new Set(
  [30018, 30059, 30068, 30080, 30081, 30082, 30084, 30085, 30104, 30105].map(
    String
  )
);

/** What Chrome says about a made-up page, as far as our window can know it. */
function known(one) {
  const out = { ...one };
  // Nobody scrolls our window by percents.
  delete out[30034];
  if (out[30102]) out[30102] = inOrder(out[30102]);
  if (out[30013] === out[30005]) delete out[30013];
  if (out[30159] && out[30159] === out[30005]) out[30159] = '';
  const address = one[30045];
  if (one[30003] === 50005 && address)
    out[30045] = address.replace(
      /^http:\/\/access\.test(?=\/#)\/?|^http:\/\/access\.test/,
      ''
    );
  return out;
}

/**
 * What our window says about it, without what it says in another way so that NVDA reads more: which names the page gives, no role
 * for a button that is on or off, and no description that is the name once more.
 */
function shared(one) {
  const out = { ...one };
  if (out[30102])
    out[30102] = inOrder(out[30102].replace(/;label=(?:[^;\\]|\\.)*/, ''));
  if (out[30004] === 'toggle button') out[30101] = 'button';
  return out;
}
/** The states of a thing, whichever comes first. */
const inOrder = (states) =>
  states
    .split(/(?<!\\);/)
    .sort()
    .join(';');

/** What was compared, and what differs, by what it is about. */
export class Differences {
  things = 0;
  values = 0;
  same = 0;
  #found = new Map();

  add(what, theirs, ours, where) {
    const all = this.#found.get(what) ?? { times: 0, examples: new Map() };
    this.#found.set(what, all);
    all.times++;
    const example = `${short(theirs)} → ${short(ours)}`;
    const places = all.examples.get(example) ?? [];
    all.examples.set(example, places);
    places.push(where);
  }

  get count() {
    return [...this.#found.values()].reduce((sum, { times }) => sum + times, 0);
  }

  /** All that differs, what happens most first, each with its most frequent examples. */
  toString(most = 6) {
    const byCount = (list, size) => list.sort((a, b) => size(b) - size(a));
    const lines = [
      `${this.things} things, ${this.values} values, ${this.same} things are the same, ${this.count} values differ`,
    ];
    for (const [what, all] of byCount(
      [...this.#found],
      ([, { times }]) => times
    )) {
      lines.push(`${what}: ${all.times}`);
      const examples = byCount(
        [...all.examples],
        ([, places]) => places.length
      );
      for (const [example, places] of examples.slice(0, most))
        lines.push(`  ${places.length} × ${example}   ${places[0]}`);
    }
    return lines.join('\n');
  }
}
function short(value) {
  const text = JSON.stringify(value) ?? '–';
  return text.length > 160 ? `${text.slice(0, 160)}…` : text;
}

/** Compares two trees. */
export function compareTrees(theirs, ours, name, out) {
  if (!theirs || !ours) {
    if (theirs !== ours) out.add('tree', !!theirs, !!ours, name);
    return;
  }
  const sides = [theirs, ours].map((tree) => ({ tree, paths: pathsIn(tree) }));
  both(theirs, ours, `${name}:`);

  function both(chrome, window, where) {
    const [a, b] = [known(chrome), shared(window)];
    out.things++;
    const before = out.count;
    const here = `${where} ${named(a[30003])} ${short(a[30005])}`;
    const isPage = b[30011] === 'RootWebArea';
    for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
      // Our page has no address of its own.
      if (isPage && key === '30045') continue;
      if (key === 'id' || key === 'in' || PLACES.has(key)) continue;
      out.values++;
      const [x, y] = [a, b].map((one, i) =>
        THINGS.has(key) ? placed(one[key], sides[i].paths) : one[key]
      );
      if (JSON.stringify(x) !== JSON.stringify(y))
        out.add(named(key), x, y, here);
    }
    const pairs = aligned(a.in, b.in, (one) => `${one[30003]} ${one[30005]}`);
    for (const [i, [x, y]] of pairs.entries()) {
      if (x && y) both(x, y, `${where}${i}.`);
      else out.add('inside', x && said(x), y && said(y), here);
    }
    if (out.count === before) out.same++;
  }
}
const said = (one) => `${named(one[30003])} ${one[30005] ?? ''}`;
function pathsIn(tree) {
  const out = new Map();
  (function add(one, path) {
    out.set(one.id, path || 'page');
    known(one).in.forEach((inside, i) => add(inside, `${path}${i}.`));
  })(tree, '');
  return out;
}
const placed = (value, paths) =>
  Array.isArray(value)
    ? value.map((id) => paths.get(id) ?? '?')
    : value && (paths.get(value) ?? '?');

/** Pairs of what is the same in two lists, and what only one of them has. */
function aligned(a, b, key) {
  if (a.length === b.length) return a.map((one, i) => [one, b[i]]);
  const [x, y] = [a.map(key), b.map(key)];
  const long = Array.from(
    { length: a.length + 1 },
    () => new Uint32Array(b.length + 1)
  );
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      long[i][j] =
        x[i] === y[j]
          ? long[i + 1][j + 1] + 1
          : Math.max(long[i + 1][j], long[i][j + 1]);
  const out = [];
  let [i, j] = [0, 0];
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && x[i] === y[j])
      out.push([a[i++], b[j++]]);
    else if (
      j === b.length ||
      (i < a.length && long[i + 1][j] >= long[i][j + 1])
    )
      out.push([a[i++], undefined]);
    else out.push([undefined, b[j++]]);
  }
  return out;
}

const UNITS = [
  'letter',
  'look',
  'word',
  'line',
  'paragraph',
  'page',
  'document',
];
const [LETTER, LOOK, WORD, LINE] = [0, 1, 2, 3];
/** Compares what two windows say about the same text. Only one that is laid out has lines, and letters that look like something. */
export function compareTexts(theirs, ours, name, out, isLaidOut = false) {
  if (!theirs || !ours) {
    if (theirs !== ours) out.add('text', !!theirs, !!ours, name);
    return;
  }
  if (theirs.all !== ours.all)
    out.add('all of a text', theirs.all, ours.all, name);
  for (const [unit, all] of theirs.units.entries()) {
    if (!isLaidOut && (unit === LINE || unit === LOOK)) continue;
    const text = ([words]) =>
      unit === WORD && !isLaidOut ? words.replace(/(?<=.)\n$/, '') : words;
    // Behind something in a line that has no text, Chrome's letter is empty, and so are all that follow.
    const end = unit === LETTER ? all.findIndex(([words]) => !words) : -1;
    const [these, those] = [all, ours.units[unit]].map((list) =>
      end < 0 ? list : list.slice(0, end)
    );
    const pairs = aligned(these, those, text);
    for (const [i, [a, b]] of pairs.entries()) {
      out.things++;
      const before = out.count;
      const here = `${name}, ${UNITS[unit]} ${i} ${short(a?.[0])}`;
      if (!a || !b || text(a) !== text(b))
        out.add(UNITS[unit], a?.[0], b?.[0], here);
      else {
        if (`${a.slice(2, 4)}` !== `${b.slice(2, 4)}`)
          out.add(
            `around a ${UNITS[unit]}`,
            a.slice(2, 4),
            b.slice(2, 4),
            here
          );
        for (const key of Object.keys(a[4] ?? {})) {
          if (!isLaidOut && LOOKS.has(key)) continue;
          out.values++;
          if (JSON.stringify(a[4][key]) !== JSON.stringify(b[4][key]))
            out.add(named(key), a[4][key], b[4][key], here);
        }
      }
      if (out.count === before) out.same++;
    }
  }
  const at = theirs.walk.findIndex(
    (step, i) => `${step}` !== `${ours.walk[i]}`
  );
  out.values += theirs.walk.length;
  if (at >= 0) {
    const from = theirs.walk[at - 1]?.at(-1);
    const [a, b] = [theirs.walk[at], ours.walk[at]];
    out.add(
      `step ${a.slice(0, 2)}`,
      a,
      b,
      `${name}, step ${at} from ${short(from)}`
    );
  }
}

/** Compares all pages that windows.mjs has asked about. */
export function compare(theirs, ours) {
  const [trees, texts] = [new Differences(), new Differences()];
  for (const [i, one] of theirs.entries()) {
    compareTrees(one.tree, ours[i].tree, one.name, trees);
    compareTexts(one.texts, ours[i].texts, one.name, texts);
  }
  return { trees, texts };
}

// Compares the files that windows.mjs has written once more: node told.mjs FOLDER
if (process.argv[1] === import.meta.filename) {
  const read = (who) =>
    JSON.parse(readFileSync(`${process.argv[2]}/${who}.json`, 'utf8'));
  const { trees, texts } = compare(read('chrome'), read('ours'));
  console.log(`Trees: ${trees}\n\nTexts: ${texts}`);
}
