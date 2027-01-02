// Checks of somebody's own, against the original, which still has the code that makes them.
import { test } from 'node:test';
import { parseRule, ruleLimits } from '../../../apps/page/src/remix/rules.ts';
import { ruleStorageErrors } from '../../../apps/page/src/remix/errors.ts';
import { both } from './both.mjs';
import { chance, pick, random, seed, some } from './random.mjs';

const [ask, askNatively] = await both(
  `
@derive(json.Json)
struct Rule { id: str, name: str, description: str, color: str, source: str }
@derive(json.Json)
struct Rules { rules: Vec<Rule> = [], problem: str = "" }
pub fn answer(q: Vec<str>) -> str {
    let saved = try { json.parse(q[0])?.items() } catch { json.Bad { .. } => [] }
    json.encode(match try library.read_rules(saved) {
        .Ok(rules) => Rules { rules: [Rule { id: r.id, name: r.name, description: r.description, color: r.color, source: r.source } for r in move rules] }
        .Err(why) => Rules { problem: why.problem().text() }
    })
}
`,
  ['library']
);

const rule = () => ({
  id: pick(['a', 'no-however', 'x'.repeat(48), 'b-1']),
  name: pick(['However', 'é'.repeat(64), '👩‍🚀'.repeat(12)]),
  description: pick(['Use less.', 'd'.repeat(240)]),
  color: pick(['#aB12cd', '#000000']),
  source: pick(['function* detect() {}', 's'.repeat(16384)]),
  ...(chance(0.1) && { sample: 'However' }),
});
const wrong = {
  id: ['', '-a', 'A', 'a b', 'a.b', 'é', 'x'.repeat(49), 7, null],
  name: ['', ' \t', 'é'.repeat(65), '👩‍🚀'.repeat(13), 1, undefined],
  description: ['', '\u00a0', 'd'.repeat(241), []],
  color: ['pink', '#fff', '#ffaa0011', '#ffffff; display:none', '#gggggg', 0],
  source: ['', '\n', 's'.repeat(16385), {}],
};

test('checks of somebody’s own', () => {
  for (let i = 0; i < 600; i++) {
    const rules = some(0, pick([2, 2, 21]), rule);
    if (chance(0.5) && rules.length) {
      const key = pick(Object.keys(wrong));
      rules[random(rules.length)][key] = pick(wrong[key]);
    }
    if (chance(0.05)) rules.push(pick([null, [], 'bad', 1, {}]));
    let answer;
    try {
      if (rules.length > ruleLimits.count)
        throw new Error(
          ruleStorageErrors.limit.replace('{limit}', ruleLimits.count)
        );
      answer = { rules: rules.map(parseRule), problem: '' };
    } catch (error) {
      answer = { rules: [], problem: error.message };
    }
    const question = JSON.stringify(rules);
    ask([question], answer, `seed ${seed}: ${question.slice(0, 2000)}`);
  }
});

test('the native program gives the same answers', () => askNatively());
