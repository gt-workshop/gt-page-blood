// Lets the original's plugin and ours live through the same random events, and compares what people see after each one.
import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import { isDeepStrictEqual } from 'node:util';
import { Chance, randomPosition, seed } from '../../doc/test/random.mjs';
import { builds } from './demo.mjs';
import { gradedDocument, hasGuesses, randomEdit } from './documents.mjs';
import { World } from './plugin.mjs';

const CHECKS = [
  'difficulty.hard',
  'difficulty.veryHard',
  'english.adverb',
  'english.passive',
  'english.qualifier',
];
const RULES = ['custom.even', 'custom.odd'];
function randomSettings(c) {
  const hard = c.pick([10, 10, 6, 1]);
  const rules = c.is(0.6) ? [] : RULES.filter(() => c.is(0.7));
  const disabled = c.is(0.5)
    ? []
    : [...CHECKS, ...RULES].filter(() => c.is(0.3));
  return { hard, veryHard: hard + c.pick([4, 4, 1]), disabled, rules };
}
const settingsOf = ({ hard, veryHard, disabled, rules }) => ({
  target: { hard, veryHard },
  disabled,
  ...(rules.length && {
    rules: rules.map((id) => ({ id, name: id, description: '', color: 'red' })),
  }),
});

/** Each does something in the original's world, and gives the same for ours. */
const EVENTS = {
  edit(c, world) {
    const { tr } = world.view.state;
    // What people can press is about the newest text.
    const index =
      c.is(0.2) && !world.isStale && world.findings.length
        ? c.below(world.findings.length)
        : undefined;
    const finding = world.findings?.[index];
    // Its last character can stay, but nobody can leave half of an emoji, and only JavaScript can hold that.
    if (finding)
      tr.delete(
        finding.from,
        randomPosition(c, tr.doc, finding.to - 1, finding.to)
      );
    for (let n = c.is(0.8) ? 1 : 1 + c.below(3); n; n--) randomEdit(c, tr);
    if (!tr.docChanged) return undefined;
    world.edit(tr, finding);
    return { steps: tr.steps.map((step) => step.toJSON()), mends: index };
  },
  wait(c, world) {
    const ms = c.pick([0, 0, 10, 50, 60, 60, 60, 130, 500, 2000]);
    world.wait(ms);
    return { ms };
  },
  answer: (c, world) => (world.answer(), {}),
  // What is to happen at once happens before the next event. Until then the original has no text for a service, and ours has.
  fail(c, world) {
    if (world.hasFailed) return undefined;
    world.fail();
    world.wait(0);
    return {};
  },
  choose(c, world) {
    const settings = randomSettings(c);
    const own = settingsOf(settings);
    // The original starts over with settings that say the same as those before.
    if (
      [world.own.settings, world.worker.settings].some((other) =>
        isDeepStrictEqual(own, other)
      )
    )
      return undefined;
    world.choose(own);
    return { settings };
  },
  dismiss(c, world) {
    if (world.isStale || !world.findings.length) return undefined;
    const index = c.below(world.findings.length);
    world.dismiss(world.findings[index]);
    return { index };
  },
  service(c, world) {
    const on = c.is(0.7);
    world.serve(on);
    return { on };
  },
  scanned: (c, world) => (world.scanned(), {}),
  ruled(c, world) {
    const works = c.is(0.8);
    world.ruled(works);
    return { works };
  },
};
const OFTEN = {
  edit: 12,
  wait: 10,
  answer: 10,
  fail: 0.1,
  choose: 1,
  dismiss: 1,
  service: 0.7,
  scanned: 2,
  ruled: 2,
};
const KINDS = Object.entries(OFTEN).flatMap(([name, often]) =>
  Array(often * 10).fill(name)
);

async function live(c, often) {
  const doc = gradedDocument(c, 1 + c.below(6));
  const settings = randomSettings(c);
  const world = new World(doc, settingsOf(settings));
  const question = { about: 'state', doc: doc.toJSON(), settings, events: [] };
  const wanted = [];
  let isGuess = hasGuesses(doc);
  for (let i = 0; i < often; i++) {
    const kind = c.pick(KINDS);
    const event = EVENTS[kind](c, world);
    if (!event) continue;
    await world.rest();
    question.events.push({ do: kind, ...event });
    wanted.push(world.seen());
    isGuess ||= hasGuesses(world.view.state.doc);
  }
  world.end();
  return { question, wanted, isGuess };
}

/** Says where two results first differ. What `assert` writes about large ones takes minutes. */
function difference(ours, wanted, path = '') {
  if (Object.is(ours, wanted)) return undefined;
  const isObject = (value) => typeof value === 'object' && value !== null;
  if (!isObject(ours) || !isObject(wanted))
    return `${path}: ${short(ours)}, not ${short(wanted)}`;
  for (const key of new Set([...Object.keys(wanted), ...Object.keys(ours)])) {
    const found = difference(ours[key], wanted[key], `${path}.${key}`);
    if (found) return found;
  }
  return undefined;
}
const short = (value) => JSON.stringify(value)?.slice(0, 300);

test('grading goes on as in the original', async (t) => {
  mock.timers.enable({ apis: ['setTimeout'] });
  const made = [];
  for (let i = 0; i < 400 * Number(process.env.TIMES ?? 1); i++) {
    const own = (seed + i * 7919) >>> 0;
    made.push({ own, ...(await live(new Chance(own), 60)) });
  }
  mock.timers.reset();
  for (const { name, ask } of builds)
    await t.test(name, () => {
      const some =
        name === 'fast'
          ? made
          : made.slice(0, made.length / 5).filter(({ isGuess }) => !isGuess);
      const answers = ask(some.map(({ question }) => question));
      some.forEach(({ own, question, wanted }, i) =>
        wanted.forEach((seen, k) => {
          const found = difference(answers[i][k], seen);
          if (found)
            assert.fail(
              `SEED=${own}, after event ${k} ${JSON.stringify(question.events[k]).slice(0, 500)}: ${found}`
            );
        })
      );
    });
});
