// The life of a person who uses Google Docs in GT Page, with both versions: what they do comes from a seed, each version has
// a Google Drive of its own that is the same, and after everything that happens both have to show the same.
import assert from 'node:assert/strict';
import { Chance } from '../../doc/test/random.mjs';
import { isBehind } from './behind.mjs';
import { document } from './browser.mjs';
import { Drive } from './drive.mjs';
import { Time } from './world.mjs';

/** How often something happened in all of them. */
export const counts = {};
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
      // One of them can have asked for more.
      const first = one.findIndex((line, i) => line !== other[i]);
      const from = Math.max(0, (first < 0 ? one.length : first) - 4);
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

/**
 * Lives through `steps` deeds. `Theirs` and `Ours` are the desks, and `deeds` has what can be done at them with how often
 * that is. `follow` lets ours do what somebody has just done with the original, and `compare` looks at what the states of
 * the desks don't say.
 */
export async function live(
  own,
  { Theirs, Ours, deeds, follow, compare = () => {}, steps = 80 }
) {
  const all = Object.entries(deeds).flatMap(([name, [often]]) =>
    Array(often).fill(name)
  );
  const time = new Time(1e9, 14);
  const c = new Chance(own);
  const options = {
    failures: c.pick([0, 0.02, 0.1]),
    slow: c.pick([0, 0.1, 0.3]),
    odd: c.pick([0, 0, 0.02]),
  };
  const [original, our] = [Theirs, Ours].map(
    (Desk) => new Desk(new Drive(own, time, options))
  );
  const happened = [];
  // What is asked at the same time has no order.
  const sorted = (lines) =>
    lines.toSorted(
      (a, b) =>
        JSON.parse(a)[0] - JSON.parse(b)[0] || (a < b ? -1 : a > b ? 1 : 0)
    );
  const state = (desk, isWhole) => {
    const last = (lines) =>
      isWhole
        ? sorted(lines)
        : [lines.length, ...sorted(lines.slice(-20)).slice(-8)];
    return {
      ...desk.state(),
      log: last(desk.log),
      asked: last(desk.drive.log),
    };
  };
  const lately = () => [...happened.slice(-14), `${time.now - 1e9} now`];
  const check = async () => {
    // Parts of GT Page are drawn again all the time. Until then the original can show what isn't so any more.
    original.shown.draw();
    original.forgetPosted();
    await time.settle();
    if (isBehind(original.google.session)) return count('behind');
    const [wanted, found] = [original, our].map((desk) => state(desk));
    try {
      assert.deepEqual(found, wanted);
    } catch {
      throw new Error(
        [
          ...lately(),
          ...differences(state(original, true), state(our, true)),
        ].join('\n')
      );
    }
    try {
      compare(original, our);
    } catch (error) {
      throw new Error([...lately(), error.message].join('\n'), {
        cause: error,
      });
    }
  };
  const act = async (name) => {
    const deed = deeds[name][1](c, original);
    if (!deed) return false;
    happened.push(`${time.now - 1e9} ${name} ${deed.name ?? ''}`);
    count(name);
    const { file, connected, busy, comments } = original.google;
    count(
      `while ${file ? 'open' : 'closed'}${connected ? '' : ', signed out'}${busy ? ', busy' : ''}${comments ? ', comments' : ''}${original.front ? ', dialog' : ''}`
    );
    if (deed.both) [original, our].forEach(deed.both);
    else follow(deed, our, original);
    await time.settle();
    await check();
    return true;
  };
  try {
    await time.settle();
    await check();
    for (let i = 0; i < steps; i++) {
      for (let tries = 0; tries < 20 && !(await act(c.pick(all))); tries++);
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
/** Lives one life after another, each with a seed that is in the error when it fails. */
export async function liveAll(seed, often, options) {
  const lives = often * Number(process.env.RUNS ?? 1);
  const steps = Number(process.env.STEPS ?? 80);
  for (let i = 0; i < lives; i++) {
    const own = (seed + i * 7919) >>> 0;
    await live(own, { ...options, steps }).catch((error) => {
      throw new Error(`Run it again with SEED=${own}\n${error.message}`, {
        cause: error,
      });
    });
  }
}
