// The passages of an answer, compared with the original's for made-up answers.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pangramRanges } from '../../../apps/desktop/src/pangramRanges.ts';
import { describe } from '../../../apps/page/src/library/pangramPassages.ts';
import { build } from '../../../tools/bloodjs/test/build.mjs';
import { answerTo } from './answers.mjs';
import { SHOWN, USES, below, prose, seed } from './texts.mjs';

const { checked, fast } = await build(
  `${SHOWN}
/// The passages of an answer as JSON, with offsets in UTF-16 units, or "no" for an answer that is refused.
pub fn read(text: str, answer: str) -> str {
    try { shown(text, pangram.passages_in(text, json.parse(answer)?)?) } catch { json.Bad { .. } | pangram.Mismatch {} => "no" }
}
pub fn advice(share: f64) -> str { pangram.advice(.Some(.Share(share))) }
`,
  USES
);
// The checked build is much slower, so only some rounds ask it too.
const builds = (round) => (round % 20 ? { fast } : { checked, fast });

test('the passages of an answer', () => {
  let found = 0;
  let refused = 0;
  for (let round = 0; round < 6000; round++) {
    const text = prose(1 + below(25));
    const answer = JSON.stringify(answerTo(text));
    let expected = 'no';
    try {
      expected = JSON.stringify(pangramRanges(text, JSON.parse(answer)));
      found++;
    } catch (error) {
      assert.equal(error.message, 'Invalid Pangram result');
      refused++;
    }
    for (const [name, { read }] of Object.entries(builds(round)))
      assert.equal(
        read(text, answer),
        expected,
        `${name}, seed ${seed}, round ${round}: ${JSON.stringify(text)} ${answer}`
      );
  }
  // Both kinds have to be there, or this compares nothing.
  assert.ok(found > 300 && refused > 300, `${found} found, ${refused} refused`);
});

test('how sure Pangram is', () => {
  const shares = [0, 1, 0.9995, 0.99949999, Number.MIN_VALUE, 1e-7];
  for (let n = 0; n <= 1000; n++)
    shares.push(n / 1000, n / 1000 - 1e-16, n / 1000 + 1e-16);
  for (let n = 0; n < 5000; n++) shares.push(below(1e9) / 1e9);
  for (const share of shares.filter((x) => x >= 0 && x <= 1))
    for (const { advice } of [checked, fast])
      assert.equal(advice(share), describe(share), `seed ${seed}: ${share}`);
});
