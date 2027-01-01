// All of our Google Docs against the original's own screens and hook, on two desks with the same Google Drive: a person who
// signs in and out, opens, writes, comments and closes, others who write too, and a network that is slow and breaks.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Chance, seed } from '../../doc/test/random.mjs';
import { document } from './browser.mjs';
import { DEEDS } from './deeds.mjs';
import { Original, Ours } from './desks.mjs';
import { Drive } from './drive.mjs';
import { Time } from './world.mjs';

const ALL = Object.entries(DEEDS).flatMap(([name, [often]]) =>
  Array(often).fill(name)
);
const counts = {};
const count = (name) => (counts[name] = (counts[name] ?? 0) + 1);

/** What is different, with what was just asked. */
function differences(wanted, found) {
  const short = (value) => JSON.stringify(value)?.slice(0, 900);
  const lines = [];
  for (const key of new Set([...Object.keys(wanted), ...Object.keys(found)])) {
    const [one, other] = [wanted[key], found[key]];
    if (JSON.stringify(one) === JSON.stringify(other)) continue;
    if (key !== 'asked' && key !== 'log')
      lines.push(
        `${key}:`,
        `  original ${short(one)}`,
        `  ours     ${short(other)}`
      );
    else {
      const from = Math.max(
        0,
        one.findIndex((line, i) => line !== other[i]) - 4
      );
      for (const [name, all] of [
        ['original', one],
        ['ours', other],
      ])
        lines.push(
          `${key} of ${name}:`,
          ...all.slice(from, from + 8).map((line) => '  ' + line.slice(0, 260))
        );
    }
  }
  return lines;
}

async function live(own, steps = 80) {
  const time = new Time(1e9, 14);
  const c = new Chance(own);
  const options = {
    failures: c.pick([0, 0.02, 0.1]),
    slow: c.pick([0, 0.1, 0.3]),
    odd: c.pick([0, 0, 0.02]),
  };
  const [original, our] = [Original, Ours].map(
    (Desk) => new Desk(new Drive(own, time, options))
  );
  const happened = [];
  // What is asked at the same time has no order.
  const sorted = (lines) =>
    lines.toSorted(
      (a, b) =>
        JSON.parse(a)[0] - JSON.parse(b)[0] || (a < b ? -1 : a > b ? 1 : 0)
    );
  const state = (desk, all) => {
    const last = (lines) =>
      all
        ? sorted(lines)
        : [lines.length, ...sorted(lines.slice(-20)).slice(-8)];
    return {
      ...desk.state(),
      log: last(desk.log),
      asked: last(desk.drive.log),
    };
  };
  const check = async () => {
    // Parts of GT Page are drawn again all the time. Until then the original can show what isn't so any more.
    original.shown.draw();
    await time.settle();
    const [wanted, found] = [original, our].map((desk) => state(desk));
    try {
      assert.deepEqual(found, wanted);
    } catch {
      throw new Error(
        [
          ...happened.slice(-14),
          ...differences(state(original, true), state(our, true)),
        ].join('\n')
      );
    }
  };
  const act = async (name) => {
    const deed = DEEDS[name][1](c, original);
    if (!deed) return false;
    happened.push(`${time.now - 1e9} ${name} ${deed.name ?? ''}`);
    count(name);
    const { file, connected, busy, comments } = original.google;
    count(
      `while ${file ? 'open' : 'closed'}${connected ? '' : ', signed out'}${busy ? ', busy' : ''}${comments ? ', comments' : ''}${original.front ? ', dialog' : ''}`
    );
    if (deed.both) [original, our].forEach(deed.both);
    else {
      deed.act();
      const told = typeof deed.tell === 'function' ? deed.tell() : deed.tell;
      if (told) our.tell(told);
      if (deed.edit) our.edit(deed.edit);
      if (deed.tellLinks) our.tellLinks(deed.tellLinks);
      if (deed.paste) our.paste(deed.paste);
    }
    await time.settle();
    await check();
    return true;
  };
  try {
    await time.settle();
    await check();
    for (let i = 0; i < steps; i++) {
      for (let tries = 0; tries < 20 && !(await act(c.pick(ALL))); tries++);
      await time.pass(c.next() * c.pick([20, 300, 300, 1500, 4000]), check);
    }
    await time.pass(20000, check);
    for (const line of original.drive.log)
      count('asked ' + JSON.parse(line)[1]);
  } finally {
    original.end();
    our.end();
    document.hidden = false;
    document.getElementById('other')?.remove();
    await time.settle();
    time.end();
  }
}

test('ours does and shows the same as the original', async () => {
  for (let i = 0; i < 15 * Number(process.env.RUNS ?? 1); i++) {
    const own = (seed + i * 7919) >>> 0;
    await live(own, Number(process.env.STEPS ?? 80)).catch((error) => {
      throw new Error(`Run it again with SEED=${own}\n${error.message}`, {
        cause: error,
      });
    });
  }
  console.log(JSON.stringify(counts));
});
test('a lot has happened in them', () => {
  const needed = [
    'while open',
    'while open, comments',
    'while closed, signed out',
    'type',
    'asked save',
    'asked revision',
    'asked comments',
  ];
  for (const kind of needed) assert.ok(counts[kind] > 2, kind);
});
