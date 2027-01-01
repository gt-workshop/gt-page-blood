// Several rules on one text, beside the original's `runChecks`. Each run has other rules, texts and answers.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runChecks } from '../../../apps/page/src/remix/ruleTools.ts';
import { build } from '../../../tools/bloodjs/test/build.mjs';
import { native } from '../../../tools/bloodjs/test/native.mjs';
import { below, once, pick, seed, some } from './chance.mjs';

const source = `
/// What the rules say, if somebody stops them after the last answer. The question has the text, the names of the rules
/// and their answers, such as \`0-3,5-7\`, or \`x\` for one that fails. A passage is told by its rule, its text and how many
/// characters come before it, which are the same on every platform.
pub fn answer(question: str) -> str {
    let parts = question.split("\\u{1}")
    let text = parts[0]
    let r = rules.Run.new([rules.Rule { id: name.clone(), source: name.clone() } for name in parts[1].split(" ") if !name.is_empty()], text.clone())
    for answer in parts[2].split(" ") {
        if answer.is_empty() || r.source() is .None { break }
        r.hear(if answer == "x" { .Err(.Failed) } else { .Ok([span(mark) for mark in answer.split(",") if !mark.is_empty()]) })
    }
    let found = r.found()
    let marks = ["\${m.rule}\\u{2}\${text[m.start..m.end]}\\u{2}\${chars.count(text[0..m.start])}" for m in found.matches]
    "\${std.text.join(marks, "\\u{1}")}\\u{3}\${std.text.join(found.failed, " ")}"
}
fn span(mark: str) -> rules.Span {
    let ends = mark.split("-")
    rules.Span { start: std.num.parse_u64(ends[0]) ?? 0, end: std.num.parse_u64(ends[1]) ?? 0 }
}`;
const uses = ['chars', 'rules'];
const { checked, fast } = await build(source, uses);

const words = ['a', 'However,', 'café', '😀', '你好', '\n', ' ', 'é', '👩‍🚀'];
/** A text, and a few that are too long or nearly so. */
function text() {
  if (once(40))
    return pick(['x', 'é']).repeat(pick([1_000_000, 1_000_001]));
  const long = once(10);
  return some(long ? 4000 : 20, () => pick(words)).join('');
}
/** The places in a text between two characters. */
function edges(text) {
  const places = [0];
  for (const char of text) places.push(places.at(-1) + char.length);
  return places;
}
/** What a rule marks, as [[rules.Engine]] would give it, or nothing when it fails. */
function marks(places, size) {
  if (once(6) || places.length < 2) return once(2) ? null : [];
  const many = once(8) ? 500 : 12;
  return some(many, () => {
    const from = below(places.length - 1);
    const most = once(3) ? places.length - 1 - from : 5;
    const to = Math.min(places.length - 1, from + 1 + below(most));
    // Most marks are short, and a few take up nearly all that is allowed.
    return size > 500_000 && once(5)
      ? { start: 0, end: places[pick([500_000, 500_001, 999_999])] }
      : { start: places[from], end: places[to] };
  });
}

const asked = [];
test(`rules say together what they say in the original (seed ${seed})`, async () => {
  const end = performance.now() + 8000;
  for (let i = 0; i < 1500 && performance.now() < end; i++) {
    const size = pick([0, 1, 2, 3, 5, 20]);
    const rules = Array.from({ length: size }, (_, n) => ({
      id: `r${n}`,
      source: `source ${n}`,
    }));
    const disabled = rules
      .filter(() => once(4))
      .map(({ id }) => `custom.${id}`);
    const draft = text();
    const places = edges(draft);
    const answers = [];
    // Somebody may change the settings while a rule runs. Then the others don't any more.
    const stop = once(3) ? below(size + 1) : Infinity;
    let now = { rules, disabled };
    const check = runChecks(
      () => now,
      async (source, given) => {
        assert.equal(given, draft);
        const own = marks(places, draft.length);
        answers.push(own);
        if (answers.length === stop) now = { rules, disabled: [...disabled] };
        if (!own) throw Error(source);
        return own;
      }
    );
    const { issues, ruleErrors } = await check(draft);
    const on = rules.filter(({ id }) => !disabled.includes(`custom.${id}`));
    const question = [
      draft,
      on.map(({ id }) => `custom.${id}`).join(' '),
      // An answer is never empty, so that the end of them is clear.
      answers
        .map((own) => own?.map((m) => `${m.start}-${m.end}`).join(',') ?? 'x')
        .map((own) => own || ',')
        .join(' '),
    ].join('\u{1}');
    const shown = issues.map(({ type, start, end }) =>
      [type, draft.slice(start, end), places.indexOf(start)].join('\u{2}')
    );
    const expected = `${shown.join('\u{1}')}\u{3}${ruleErrors.join(' ')}`;
    assert.equal(fast.answer(question), expected, `round ${i}`);
    if (draft.length < 10_000 && i % 10 === 0)
      assert.equal(checked.answer(question), expected, `checked, round ${i}`);
    asked.push({ question, expected });
  }
  assert.ok(asked.length > 200, `only ${asked.length} rounds`);
});

test('the native program says the same', () => {
  const answers = native(source, uses)(asked.map(({ question }) => question));
  assert.equal(answers.length, asked.length);
  for (const [i, { expected }] of asked.entries())
    assert.equal(answers[i], expected, `round ${i}`);
});
