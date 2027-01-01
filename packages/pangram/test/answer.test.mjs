// The passages of an answer, compared with the original's for made-up answers.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pangramRanges } from '../../../apps/desktop/src/pangramRanges.ts';
import { describe } from '../../../apps/page/src/library/pangramPassages.ts';
import { build } from '../../../tools/bloodjs/test/build.mjs';
import { SHOWN, USES, below, maybe, pick, prose, seed } from './texts.mjs';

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

/** An answer about the text, mostly a right one. */
function answerTo(text) {
  // Pangram writes the text its own way.
  const source = maybe(2)
    ? text
    : text.trim().replace(/\s+/gu, pick([' ', '\n', '  '])).normalize(pick(['NFC', 'NFD']));
  const windows = [];
  const count = { ai: 0, assisted: 0, human: 0 };
  const chars = Array.from(source);
  let at = 0;
  while (at < chars.length && windows.length < 12) {
    const to = Math.min(chars.length, at + 1 + below(20));
    const from = maybe(6) ? Math.max(0, at - below(6)) : at;
    const label = maybe(40)
      ? 'Else'
      : pick(['AI-Generated', 'AI-Generated', 'AI-Assisted', 'Human Written']);
    const quote = chars.slice(from, to).join('');
    const units = maybe(3);
    const before = chars.slice(0, from).join('').length;
    const [a, b] = units ? [before, before + quote.length] : [from, to];
    const window = { label };
    if (!maybe(10)) {
      const [x, y] = maybe(3) ? ['start', 'end'] : ['start_index', 'end_index'];
      window[x] = maybe(60) ? a + 1 : a;
      window[y] = maybe(60) ? b + 1 : maybe(80) ? null : b;
    }
    if (!maybe(3)) window.text = maybe(50) ? quote + '!' : maybe(4) ? quote.replace(/\s+/gu, ' ') : quote;
    if (maybe(3)) window.confidence = pick(['High', 'Medium', 'Low', 'Other', 1]);
    if (maybe(3)) window.calibrated_confidence = pick([0, 0.5, 0.964, 1, 1.5, -0.1, '0.5', null]);
    windows.push(window);
    if (label === 'AI-Generated') count.ai++;
    else if (label === 'AI-Assisted') count.assisted++;
    else count.human++;
    at = maybe(20) ? to + 1 : to;
  }
  const answer = { [pick(['windows', 'segments'])]: maybe(8) ? windows.toReversed() : windows };
  if (source !== text || maybe(2)) answer.text = maybe(60) ? source + ' more' : source;
  if (maybe(3)) answer.stage = maybe(10) ? 'STAGE_FAILED' : 'STAGE_SUCCESS';
  if (maybe(3)) answer.num_ai_segments = count.ai + (maybe(20) ? 1 : 0);
  if (maybe(3)) answer.num_ai_assisted_segments = count.assisted;
  if (maybe(3)) answer.num_human_segments = maybe(30) ? null : count.human;
  if (maybe(20)) answer.truncated = pick([true, false, 0, 1, '', 'yes', null]);
  if (maybe(20)) answer.segments_truncated = pick([true, false, {}, []]);
  return answer;
}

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
      assert.equal(read(text, answer), expected, `${name}, seed ${seed}, round ${round}: ${JSON.stringify(text)} ${answer}`);
  }
  // Both kinds have to be there, or this compares nothing.
  assert.ok(found > 300 && refused > 300, `${found} found, ${refused} refused`);
});

test('how sure Pangram is', () => {
  const shares = [0, 1, 0.9995, 0.99949999, Number.MIN_VALUE, 1e-7];
  for (let n = 0; n <= 1000; n++) shares.push(n / 1000, n / 1000 - 1e-16, n / 1000 + 1e-16);
  for (let n = 0; n < 5000; n++) shares.push(below(1e9) / 1e9);
  for (const share of shares.filter((x) => x >= 0 && x <= 1))
    for (const { advice } of [checked, fast])
      assert.equal(advice(share), describe(share), `seed ${seed}: ${share}`);
});
