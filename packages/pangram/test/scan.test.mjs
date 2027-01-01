// What is checked again after an edit, and what is shown meanwhile, compared with the original's for made-up edits.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pangramPassages } from '../../../apps/page/src/library/pangramPassages.ts';
import { build } from '../../../tools/bloodjs/test/build.mjs';
import { SHOWN, USES, below, maybe, pick, prose, seed } from './texts.mjs';

const { checked, fast } = await build(
  `${SHOWN}
/// Checks each version of a text after the last, and says all that the original says about it too. The passages that are
/// found come from \`found\`, as JSON with offsets in units of what is sent.
pub fn follow(versions: Vec<str>, found: str) -> str {
    let all = (try { json.parse(found)? } catch { json.Bad { .. } => json.null() }).items()
    let last: Option<pangram.Scan> = .None
    let out: Vec<json.Value> = []
    for i in 0..versions.len() {
        let text = versions[i].clone()
        let plan = if last is .Some(scan) { scan.plan(text) } else { pangram.Plan {} }
        let left = if last is .Some(scan) { scan.remaining(text) } else { [] }
        let part = pangram.part_to_check(last, text)
        let sent = if part is .Some(at) { text[at.from..at.to].clone() } else { text.clone() }
        last = .Some(pangram.Scan.after(last, text, part, [passage(sent, v) for v in all[i].items()]))
        let o = json.object()
        o.put("kept", json.text(shown(text, plan.kept)))
        o.put("pending", json.text(json.list([one(text, pangram.Passage { from: w.from, to: w.to, confidence: .None }) for w in plan.waiting]).write()))
        o.put("remaining", json.text(shown(text, left)))
        o.put("sent", json.text(sent))
        o.put("ranges", json.text(if last is .Some(scan) { shown(text, scan.passages) } else { "" }))
        out.push(o.done())
    }
    json.list(out).write()
}
fn passage(sent: str, v: json.Value) -> pangram.Passage {
    let c: Option<pangram.Confidence> = .None
    if v.get("confidence") is .Some(found) {
        c = match found.as_str() ?? "" { "High" => .Some(.High), "Medium" => .Some(.Medium), "Low" => .Some(.Low), _ => .Some(.Share(found.as_f64() ?? 0.0)) }
    }
    pangram.Passage { from: offset(sent, v, "start"), to: offset(sent, v, "end"), confidence: c }
}
fn offset(text: str, v: json.Value, key: str) -> u64 {
    let n = if v.get(key) is .Some(x) { x.as_f64() ?? 0.0 } else { 0.0 }
    chars.units_after(text, 0, n.to_u64())
}
`,
  USES
);
// The checked build is much slower, so only some rounds ask it too.
const builds = (round) => (round % 60 ? { fast } : { checked, fast });

/** Another version of a text, after a few edits. */
function edit(text) {
  const lines = text.split('\n');
  for (let n = 1 + below(3); n > 0; n--) {
    const i = below(lines.length);
    const kind = below(6);
    if (kind === 0 && lines.length > 1) lines.splice(i, 1);
    else if (kind === 1)
      lines.splice(i, 0, prose(below(40)).replaceAll('\n', ' '));
    else if (kind === 2) lines.splice(i, 2, lines.slice(i, i + 2).join(''));
    else {
      const chars = Array.from(lines[i]);
      chars.splice(
        below(chars.length + 1),
        below(8),
        ...Array.from(prose(below(3)).replaceAll('\n', ' '))
      );
      lines[i] = chars.join('');
    }
  }
  return lines.join('\n');
}
function findings(sent) {
  const chars = Array.from(sent);
  const out = [];
  let at = 0;
  while (at < chars.length && out.length < 8) {
    const from = at + below(Math.max(1, chars.length >> 2));
    const to = from + 1 + below(Math.max(1, chars.length >> 2));
    if (to > chars.length) break;
    const start = chars.slice(0, from).join('').length;
    const range = { start, end: start + chars.slice(from, to).join('').length };
    const confidence = pick([
      undefined,
      'High',
      'Medium',
      'Low',
      0.2,
      0.9,
      0.9,
    ]);
    out.push(confidence === undefined ? range : { ...range, confidence });
    at = maybe(5) ? to - 1 : to;
  }
  return out;
}

test('what is checked again after an edit', async () => {
  const { signal } = new AbortController();
  let parts = 0;
  for (let round = 0; round < 600; round++) {
    const lines = 1 + below(60);
    // Now and then a paragraph is longer than what is sent otherwise.
    let text = Array.from({ length: lines }, () =>
      prose(below(maybe(200) ? 4000 : 40)).replaceAll('\n', ' ')
    ).join('\n');
    const versions = [];
    const answers = [];
    const expected = [];
    let sent = '';
    const passages = pangramPassages(async (excerpt) => {
      sent = excerpt;
      const found = findings(excerpt);
      answers.push(found);
      return found;
    });
    for (let step = 0; step < 6; step++) {
      // The connection looks at a text that hasn't changed only once.
      if (versions.at(-1) !== text) {
        versions.push(text);
        const { kept, pending } = passages.plan(text);
        const remaining = passages.remaining(text);
        const ranges = await passages.scan(text, signal);
        if (sent !== text) parts++;
        expected.push({
          kept: JSON.stringify(kept),
          pending: JSON.stringify(pending),
          remaining: JSON.stringify(remaining),
          sent,
          ranges: JSON.stringify(ranges),
        });
      }
      text = edit(text);
    }
    for (const [name, { follow }] of Object.entries(builds(round)))
      assert.deepEqual(
        JSON.parse(follow(versions, JSON.stringify(answers))),
        expected,
        `${name}, seed ${seed}, round ${round}`
      );
  }
  assert.ok(parts > 50, `${parts} excerpts`);
});
