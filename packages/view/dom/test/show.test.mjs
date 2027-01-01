// The page after many changes is the same as one that is made at once.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { build } from './build.mjs';
import { event, Node, openPage } from './page.mjs';

const dir = build('show');
const trial = await import(pathToFileURL(join(dir, 'view/dom/trial.js')).href);

/** Numbers that look random and are the same on every run. */
function dice(seed) {
  let state = seed;
  return (sides) => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return Math.floor((state / 2147483648) * sides);
  };
}

const line = (depth, tag, more = {}) => ({
  depth,
  tag,
  key: '',
  name: '',
  class: '',
  text: '',
  raw: false,
  given: [],
  style: [],
  hears: [],
  behavior: 'None',
  kept: false,
  ...more,
});

const TAGS = ['div', 'span', 'button', 'section', 'input', 'svg'];
const KINDS = ['Click', 'KeyDown', 'Input'];
const NAMES = Array.from({ length: 9 }, (_, i) => `name ${i}`);
function randomLines(roll) {
  const lines = [];
  const keys = new Set();
  const names = NAMES.filter(() => roll(4));
  const fill = (depth, count) => {
    for (let i = 0; i < count; i++) {
      const tag = TAGS[roll(TAGS.length)];
      const key = roll(3) ? `k${roll(12)}` : '';
      const own = `${lines.length} ${depth} ${key}`;
      // Two children of one parent can't have the same key.
      const isNew = key && !keys.has(key);
      if (isNew) keys.add(key);
      const at = lines.length;
      lines.push(
        line(depth, tag, {
          key: isNew ? key : '',
          name: (!roll(3) && names.splice(roll(names.length), 1)[0]) || '',
          class: roll(2) ? `c${roll(3)}` : '',
          text: tag !== 'input' && roll(2) ? `t${roll(4)} <&"> ${own}` : '',
          raw: tag === 'svg',
          given: ['title', 'id', 'hidden', 'aria-label']
            .filter(() => !roll(3))
            .map((name) => [name, `v${roll(3)}`]),
          style: ['width', '--level', 'color']
            .filter(() => !roll(4))
            .map((name) => [name, `s${roll(3)}`]),
          hears: KINDS.filter(() => !roll(3)),
          kept: !roll(3),
        })
      );
      if (tag === 'input' && roll(2)) lines[at].given.push(['value', `${i}`]);
      if (tag !== 'input' && tag !== 'svg' && depth < 4 && !roll(3))
        fill(depth + 1, roll(5));
    }
  };
  fill(0, 1 + roll(9));
  return lines;
}

/** The path to the node with each name, as numbers of children from the top. */
const places = (program, page) =>
  NAMES.map((name) => {
    const path = [];
    let node = trial.node(program, name);
    for (; node && node !== page; node = node.parent)
      path.unshift(node.parent ? node.parent.children.indexOf(node) : 'gone');
    return path.join(' ');
  });

test('a page that changes is the same as a new one', () => {
  const roll = dice(7);
  const page = openPage();
  const program = trial.start(page);
  for (let round = 0; round < 3000; round++) {
    const lines = randomLines(roll);
    trial.send(program, { $: 'Show', _0: structuredClone(lines) });
    const fresh = new Node('div');
    const other = trial.start(fresh);
    trial.send(other, { $: 'Show', _0: structuredClone(lines) });
    assert.equal(page.inside(true), fresh.inside(true), `round ${round}`);
    assert.deepEqual(places(program, page), places(other, fresh));
    assert.equal(trial.html({ lines, log: [] }), fresh.inside());
  }
});

/** Where the element at this place ends, with all that is inside of it. */
function endOf(lines, at) {
  let end = at + 1;
  while (end < lines.length && lines[end].depth > lines[at].depth) end++;
  return end;
}
/** The same lines after a small change, such as a text, an element that moves or one that is gone. */
function changed(lines, roll) {
  const next = structuredClone(lines);
  if (!next.length) return randomLines(roll);
  const at = roll(next.length);
  const line = next[at];
  const what = roll(7);
  if (what === 0) line.text = line.tag === 'input' ? '' : `t${roll(100)}`;
  else if (what === 1) line.class = `c${roll(3)}`;
  else if (what === 2) line.hears = KINDS.filter(() => !roll(3));
  else if (what === 3) line.given = [['title', `v${roll(9)}`]];
  else if (what === 4) next.splice(at, endOf(next, at) - at);
  else if (what === 5) {
    const other = next[roll(next.length)];
    [line.name, other.name] = [other.name, line.name];
  } else {
    // It goes before another one beside it.
    const moved = next.splice(at, endOf(next, at) - at);
    const beside = next.flatMap((other, i) =>
      other.depth === line.depth && other.key !== line.key ? [i] : []
    );
    const from =
      at -
      1 -
      next
        .slice(0, at)
        .reverse()
        .findIndex((other) => other.depth < line.depth);
    const own = beside.filter(
      (i) =>
        i > from &&
        !next.slice(from + 1, i).some((other) => other.depth < line.depth)
    );
    next.splice(own.length ? own[roll(own.length)] : at, 0, ...moved);
  }
  return next;
}

test('a page with elements that are kept is the same as a new one', () => {
  const seed = Number(process.env.SEED) || Date.now() % 2147483648;
  console.log(`SEED=${seed}`);
  const roll = dice(seed);
  const page = openPage();
  const program = trial.start(page);
  let lines = [];
  for (let round = 0; round < 4000; round++) {
    lines = roll(40) ? changed(lines, roll) : randomLines(roll);
    trial.send(program, { $: 'Show', _0: structuredClone(lines) });
    const plain = lines.map((line) => ({ ...line, kept: false }));
    const fresh = new Node('div');
    const other = trial.start(fresh);
    trial.send(other, { $: 'Show', _0: plain });
    assert.equal(page.inside(true), fresh.inside(true), `round ${round}`);
    assert.deepEqual(places(program, page), places(other, fresh));
    assert.equal(trial.html({ lines, log: [] }), fresh.inside());
  }
});

/** A program in an empty page, with what it has shown since. */
function open(lines) {
  const page = openPage();
  const program = trial.start(page);
  const show = (next) => trial.send(program, { $: 'Show', _0: next });
  show(lines);
  return { page, show };
}
const heard = (page) => page.find('log').inside();
const LOG = line(0, 'p', { given: [['id', 'log']] });
const button = (key, more = {}) =>
  line(0, 'button', { key, given: [['id', key]], hears: ['Click'], ...more });

test('a listener belongs to its element wherever that moves', () => {
  const { page, show } = open([button('a'), button('b'), LOG]);
  const node = page.find('b');
  show([button('c'), button('b'), button('a'), LOG]);
  assert.equal(page.find('b'), node);
  node.dispatchEvent(event('click'));
  // The job that a click starts answers at once.
  assert.equal(heard(page), 'b click,late b');
});

test('only what has changed in an element that is kept is drawn again', () => {
  const inner = (key, text) =>
    line(1, 'button', { ...button(key), depth: 1, text, kept: true });
  const list = (key, ...rows) => [line(0, 'div', { key, kept: true }), ...rows];
  const first = list('first', inner('a', 'A'), inner('b', 'B'));
  const second = list('second', inner('c', 'C'));
  const { page, show } = open([...first, ...second, LOG]);
  const nodes = ['a', 'b', 'c'].map((key) => page.find(key));
  globalThis.drawn = {};
  show([...second, ...first, LOG]);
  assert.deepEqual(globalThis.drawn, {});
  show([...second, ...list('first', inner('b', 'B'), inner('a', 'A!')), LOG]);
  assert.deepEqual(globalThis.drawn, { first: 1, a: 1 });
  assert.deepEqual(
    ['a', 'b', 'c'].map((key) => page.find(key)),
    nodes
  );
  // Whoever hears something only draws the innermost part that it happened in.
  globalThis.drawn = {};
  nodes[0].dispatchEvent(event('click'));
  assert.equal(heard(page), 'a click,late a');
  assert.deepEqual(globalThis.drawn, { a: 1 });
  show([...second, LOG]);
  for (const node of nodes) node.dispatchEvent(event('click'));
  assert.equal(heard(page), 'a click,late a,c click,late c');
});

test('what is kept keeps the focus when it goes to another part', () => {
  const list = (key, ...rows) => [
    line(0, 'div', { key, kept: true }),
    ...rows.flatMap((row) => [
      line(1, 'div', { key: row, kept: true }),
      line(2, 'button', { ...button(row), depth: 2, key: '', name: row }),
    ]),
  ];
  const { page, show } = open([...list('x', 'a', 'b'), ...list('y', 'c'), LOG]);
  const focused = () => document.activeElement?.attributes.get('id');
  page.find('b').focus();
  show([...list('x', 'a'), ...list('y', 'b', 'c'), LOG]);
  assert.equal(document.activeElement, page.find('b'));
  show([...list('x', 'b', 'a'), ...list('y', 'c'), LOG]);
  assert.equal(focused(), 'b');
  // What isn't there any more loses it for good.
  show([...list('x', 'a'), ...list('y', 'c'), LOG]);
  show([...list('x', 'a', 'b'), ...list('y', 'c'), LOG]);
  assert.equal(focused(), undefined);
});

test('an element that is gone tells nothing', () => {
  const field = line(0, 'input', {
    key: 'field',
    given: [['id', 'field']],
    hears: ['Blur', 'Click'],
  });
  const { page, show } = open([field, LOG]);
  const node = page.find('field');
  show([LOG]);
  node.dispatchEvent(event('click'));
  assert.equal(heard(page), '');
});

test('a listener that is no longer wanted tells nothing', () => {
  const { page, show } = open([button('a'), LOG]);
  show([button('a', { hears: [] }), LOG]);
  page.find('a').dispatchEvent(event('click'));
  assert.equal(heard(page), '');
  show([button('a'), LOG]);
  page.find('a').dispatchEvent(event('click'));
  assert.equal(heard(page), 'a click,late a');
});

test('a field holds what the program says', () => {
  const field = line(0, 'input', {
    given: [
      ['id', 'field'],
      ['value', 'one'],
    ],
    hears: ['Input'],
  });
  const { page } = open([field, LOG]);
  const node = page.find('field');
  node.value = 'one more';
  node.dispatchEvent(event('input'));
  assert.equal(node.value, 'one');
});

test('a field that says the same as before hasn’t changed', () => {
  const field = line(0, 'input', {
    key: 'field',
    given: [
      ['id', 'field'],
      ['value', 'one'],
    ],
    hears: ['Input'],
  });
  const { page } = open([field, LOG]);
  const node = page.find('field');
  node.dispatchEvent(event('input'));
  assert.equal(heard(page), '');
  node.value = 'two';
  node.dispatchEvent(event('input'));
  assert.equal(heard(page), 'field input two');
});

test('a listener can keep the page from acting on a key', () => {
  const keys = button('keys', { hears: ['KeyDown'] });
  const { page } = open([keys, LOG]);
  const letter = event('keydown', { key: 'a' });
  page.find('keys').dispatchEvent(letter);
  assert.equal(letter.defaultPrevented, false);
  assert.equal(heard(page), 'keys key a');
  const escape = event('keydown', { key: 'Escape' });
  page.find('keys').dispatchEvent(escape);
  assert.equal(escape.defaultPrevented, true);
  assert.equal(page.inside(), '');
});

test('a timer that starts again is late only once', async () => {
  const { page } = open([button('a', { hears: ['Blur'] }), LOG]);
  for (let i = 0; i < 2; i++) page.find('a').dispatchEvent(event('blur'));
  await wait(20);
  assert.equal(heard(page), 'a blur,a blur,late a timer');
});

test('an element that moves keeps the focus', () => {
  const { page, show } = open([button('a'), button('b'), LOG]);
  page.find('a').focus();
  show([button('b'), button('a'), LOG]);
  show([button('a'), button('b'), LOG]);
  assert.equal(document.activeElement, page.find('a'));
});

test('only what has to move does', () => {
  const rows = Array.from({ length: 100 }, (_, i) => button(`r${i}`));
  const { show } = open(rows);
  Node.moves = 0;
  show([...rows.slice(1), rows[0]]);
  assert.equal(Node.moves, 1);
  show([rows[99], ...rows.slice(0, 99)]);
  // The first row goes back in front, and the last one before it.
  assert.equal(Node.moves, 3);
});

test('of two that change places, the one in front moves behind the other', () => {
  const { page, show } = open([button('a'), button('b'), LOG]);
  const around = page.find('a').parent;
  const moved = [];
  around.insertBefore = (node, next) => {
    moved.push(node.attributes.get('id'));
    Node.prototype.insertBefore.call(around, node, next);
  };
  show([button('b'), button('a'), LOG]);
  show([button('a'), button('b'), LOG]);
  assert.deepEqual(moved, ['a', 'b']);
});
