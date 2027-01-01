// Random functions that say the same in an app, in a checked build and in a fast one, also when each of them waits for the
// others. `programs.mjs` and `sums.mjs` write them. To try many new ones: `SEEDS=new TIMES=50 node --test random.test.mjs`.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { build } from './build.mjs';
import { native } from './native.mjs';
import { patient } from './patient.mjs';
import * as programs from './programs.mjs';
import { seedsOr } from './seeds.mts';
import * as sums from './sums.mjs';

const [FUNCTIONS, QUESTIONS] = [40, 30];
const KINDS = [
  { what: 'random functions do the same everywhere', by: programs },
  {
    what: 'random functions that wait do the same everywhere',
    by: programs,
    waits: true,
  },
  { what: 'random arithmetic is the same everywhere', by: sums },
];

/** A program that asks one of these functions. An app itself doesn't wait, so there the tasks run one after the other. */
function programOf(functions, { by, waits }, isNative = false) {
  const all = `${by.WORKSHOP}
${[...functions.values()].join('\n')}
fn asked(question: str) -> str {
    let space = std.text.find(question, " ") ?? 0
    let seed = std.text.parse_u64(question[space + 1..question.len()]) ?? 1
    match question[0..space] {
        ${[...functions.keys()].map((name) => `"${name}" => ${name}(mut seed)`).join('\n        ')}
        _ => "?"
    }
}
`;
  if (!waits)
    return `${all}pub fn answer(question: str) -> str { asked(question) }`;
  return `${by.waiting(all)}${
    isNative
      ? 'pub fn answer(question: str) -> str { provide { std.tasks.Tasks.Deterministic } { asked(question) } }'
      : `pub fn answer(question: str) -> str ${by.WAITS} { asked(question) }`
  }`;
}

/** A native program of these functions, without the few that Blood refuses. */
function accepted(functions, kind) {
  for (;;) {
    try {
      return native(programOf(functions, kind, true));
    } catch (error) {
      const refused = error.stderr?.matchAll(
        /\((?:demo:)?demo\.(f\d+)(?:_\w+)?\)/g
      );
      const names = new Set(Array.from(refused ?? [], ([, name]) => name));
      if (!names.size) throw error;
      for (const name of names) functions.delete(name);
    }
  }
}

for (const [seed, kind] of seedsOr(1, 1).flatMap((own) =>
  KINDS.map((each) => [own, each])
))
  test(`${kind.what} (SEED=${seed})`, async (t) => {
    const first = (seed * KINDS.length + KINDS.indexOf(kind)) * 1000;
    const functions = new Map(
      Array.from({ length: FUNCTIONS }, (_, i) => [
        `f${i}`,
        kind.by.randomFunction(`f${i}`, first + i),
      ])
    );
    const ask = accepted(functions, kind);
    t.diagnostic(`${functions.size} of ${FUNCTIONS} are valid`);
    assert.ok(functions.size > FUNCTIONS * 0.8);
    const { folder } = await build(programOf(functions, kind));
    const questions = [...functions.keys()].flatMap((name) =>
      Array.from(
        { length: QUESTIONS },
        (_, i) => `${name} ${seed + i * 7919 + 1}`
      )
    );
    const answers = ask(questions);
    const wrong = new Map();
    for (const built of ['checked', 'fast']) {
      const { href } = pathToFileURL(join(folder, '..', built, 'demo.js'));
      const said = await patient(href, questions);
      for (const [i, question] of questions.entries()) {
        const [name] = question.split(' ');
        if (said[i] === answers[i] || wrong.has(name)) continue;
        wrong.set(
          name,
          `${built}: ${question}\n  got  ${said[i]}\n  want ${answers[i]}`
        );
      }
    }
    assert.equal(
      [...wrong]
        .map(([name, how]) => `${how}\n${functions.get(name)}`)
        .join('\n\n'),
      ''
    );
  });
