// What an editor can say in a browser, where a message can hold more than JSON. Whatever it is, the page takes it for the
// same as the original does.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from '../../../../tools/bloodjs/test/build.mjs';
import { Chance, randomDocument, seed } from '../../../doc/test/random.mjs';
import { theirs } from './frame.mjs';

const { fast } = await build(
  `
/// Says what a message means, or \`null\` for one that means nothing.
pub fn read(move message: json.Value) -> json.Value {
    let .Ok(said) = js.attempt({ => page.own.read(message) }) else { return shown(page.own.unreadable()) }
    if said is .Some(s) { shown(s) } else { json.null() }
}
fn shown(said: page.own.Said) -> json.Value {
    let o = json.object()
    match said {
        .Connected => o.put("asks", json.text("document"))
        .Ready => o.put("asks", json.text("changes"))
        .Edit { title, content } => {
            let edit = json.object()
            if title is .Some(text) { edit.put("title", json.text(text)) }
            if content is .Some(d) { edit.put("content", d.clone()) }
            o.put("edit", edit.done())
        }
        .Highlight(blocks) => o.put("code", if blocks is .Some(list) { json.list([block(b) for b in list]) } else { json.null() })
        .Check(text) => o.put("text", if text is .Some(t) { json.text(t) } else { json.null() })
        .Settings(s) => {
            let target = json.object()
            target.put("hard", json.number(s.target.hard.to_f64()))
            target.put("veryHard", json.number(s.target.very_hard.to_f64()))
            let settings = json.object()
            settings.put("target", target.done())
            settings.put("disabled", json.list([json.text(id) for id in s.disabled]))
            o.put("settings", settings.done())
        }
        .Panel(is_open) => o.put("panel", json.boolean(is_open))
        .Width(width) => o.put("width", if width is .Some(w) { json.number(w) } else { json.null() })
        .Wrong(problem) => o.put("problem", json.text(problem.text()))
    }
    o.done()
}
fn block(b: highlight.Block) -> json.Value {
    let o = json.object()
    o.put("lang", json.text(b.lang))
    o.put("text", json.text(b.text))
    o.done()
}`,
  ['highlight', 'json', 'page'],
  { onlyFast: true }
);

/** With TIMES there are more of them. */
const MESSAGES = 4000 * Number(process.env.TIMES ?? 1);

test('an editor can say anything', async (t) => {
  const counts = new Map();
  for (let i = 0; i < MESSAGES; i++) {
    const own = (seed + i) >>> 0;
    const c = new Chance(own);
    const message = spoiledMessage(c);
    // A copy, because attributes of the original have no prototype.
    const expected = structuredClone(await theirs(structuredClone(message)));
    const where = `SEED=${own}`;
    try {
      assert.deepEqual(fast.read(structuredClone(message)), expected, where);
    } catch (error) {
      t.diagnostic(`${where} says`);
      console.dir(message, { depth: 12 });
      throw error;
    }
    const kind =
      expected?.problem ?? Object.keys(expected ?? { nothing: 1 })[0];
    counts.set(kind, (counts.get(kind) ?? 0) + 1);
  }
  t.diagnostic(JSON.stringify(Object.fromEntries(counts)));
});

const SAYINGS = {
  connected: () => undefined,
  ready: () => undefined,
  edit: (c) => ({
    ...(c.is(0.5) && { title: 'Rivers' }),
    ...(c.is(0.8) && { content: randomDocument(c).toJSON() }),
  }),
  highlight: (c) =>
    Array.from({ length: c.below(3) }, () => ({ lang: 'js', text: 'a = 1' })),
  rules: () => 'However, it rained.',
  settings: () => ({ target: { hard: 8, veryHard: 12 }, disabled: ['a.b'] }),
  panel: (c) => c.is(0.5),
  writingWidth: (c) => c.pick([300, 280.5, null]),
  error: () => undefined,
};

/** What is in no message of an editor that works. One window can send all of it to another, and JSON can't hold most. */
const STRANGE = [
  ...[undefined, null, NaN, Infinity, -0, 7, '', 'text', true, false, 10n],
  ...[[], {}, [null], [undefined], { type: 'doc' }, { type: 'text', text: '' }],
  ...[
    Object(true),
    Object('words'),
    Object(3),
    new Date(0),
    /a/,
    new Error(''),
  ],
  ...[new Map([['type', 'doc']]), new Set(['a']), new Uint8Array(2)],
  '\ud83d',
];
/**
 * What the original understands by accident. A type may be a list with its name. A picture whose attributes are an empty
 * text has one for its address. Ours says that both are wrong. A picture can be as wide as a word, which ours leaves out.
 */
const ACCIDENTS = {
  type: (value) => typeof value === 'object',
  attrs: (value) => value === '',
  width: () => true,
  height: () => true,
};

/** Something that an editor may say, with up to three mistakes. */
function spoiledMessage(c) {
  const type = c.is(0.4) ? 'edit' : c.pick(Object.keys(SAYINGS));
  let value = SAYINGS[type](c);
  for (let n = c.below(4); n > 0; n--) value = spoiled(c, value);
  const message = { type, value };
  return c.is(0.1) ? spoiled(c, message) : message;
}
/** The same with something else in one place. */
function spoiled(c, value) {
  const all = { value };
  const [holder, key] = c.pick([...placesIn(all)]);
  const kind = c.below(6);
  if (kind === 0) {
    // No list has an empty place.
    if (Array.isArray(holder)) holder.splice(Number(key), 1);
    else delete holder[key];
    return all.value;
  }
  let next = structuredClone(c.pick(STRANGE));
  if (kind === 1) next = [holder[key]];
  // Something that has itself in it never ends.
  if (kind === 2 && holder !== all) next = holder;
  if (!ACCIDENTS[key]?.(next)) holder[key] = next;
  return all.value;
}
/** Every place in the objects and lists of this one, with what it is in. */
function* placesIn(holder, seen = new Set()) {
  if (seen.has(holder) || !isPlain(holder)) return;
  seen.add(holder);
  for (const key of Object.keys(holder)) {
    yield [holder, key];
    yield* placesIn(holder[key], seen);
  }
}
const isPlain = (value) =>
  Array.isArray(value) ||
  Object.prototype.toString.call(value) === '[object Object]';
