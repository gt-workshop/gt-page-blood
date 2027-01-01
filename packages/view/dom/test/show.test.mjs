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
  ...more,
});

const TAGS = ['div', 'span', 'button', 'section', 'input', 'svg'];
const KINDS = ['Click', 'KeyDown', 'Input'];
function randomLines(roll) {
  const lines = [];
  const keys = new Set();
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

test('a page that changes is the same as a new one', () => {
  const roll = dice(7);
  const page = openPage();
  const program = trial.start(page);
  for (let round = 0; round < 3000; round++) {
    const lines = randomLines(roll);
    trial.send(program, { $: 'Show', _0: structuredClone(lines) });
    const fresh = new Node('div');
    trial.send(trial.start(fresh), { $: 'Show', _0: structuredClone(lines) });
    assert.equal(page.inside(true), fresh.inside(true), `round ${round}`);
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
