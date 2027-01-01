// The order of names and the forms of dates, against the browser's own.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from '../../../tools/bloodjs/test/build.mjs';

const { fast } = await build(
  `
pub fn compare(a: str, b: str) -> std.Ordering { texts.compare(a, b) }
pub fn times(ms: f64) -> Vec<str> {
    provide { js.Clock } {
        let t = texts.here(ms)
        [texts.time(t), texts.short_moment(t), texts.exact_moment(t), texts.day_and_time(t), texts.long_date(texts.utc(ms).date), texts.date(texts.utc(ms).date)]
    }
}
pub fn now() -> f64 { provide { js.Clock } { texts.now() } }
`,
  ['chars', 'texts']
);

const seed = Number(process.env.SEED ?? Date.now() % 1e6);
let state = seed;
function random(n) {
  state = (Math.imul(state, 1103515245) + 12345) >>> 0;
  return Math.floor((state / 2 ** 32) * n);
}

test('names are in the order of the browser', () => {
  const { compare } = new Intl.Collator('en-US', { numeric: true });
  const parts = [
    ...'aAbBzZ019 _-./éÉüñ#(øŁßœ–’…ωЯ日',
    '😀',
    '10',
    '02',
    'page',
    'Page',
    'docs/',
  ];
  for (let i = 0; i < 20_000; i++) {
    const word = () =>
      Array.from({ length: random(6) }, () => parts[random(parts.length)]).join(
        ''
      );
    const [a, b] = [word(), word()];
    assert.equal(
      fast.compare(a, b),
      ['Less', 'Equal', 'Greater'][Math.sign(compare(a, b)) + 1],
      `${JSON.stringify([a, b])}, seed ${seed}`
    );
  }
});

test('dates read as the browser writes them', () => {
  const forms = [
    { hour: 'numeric', minute: '2-digit' },
    { dateStyle: 'short', timeStyle: 'short' },
    { dateStyle: 'medium', timeStyle: 'medium' },
    { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' },
    { dateStyle: 'long', timeZone: 'UTC' },
    { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' },
  ].map((form) => new Intl.DateTimeFormat('en-US', form));
  for (let i = 0; i < 2000; i++) {
    const ms = random(2 ** 32) * 800 + random(1000);
    assert.deepEqual(
      fast.times(ms),
      forms.map((form) => form.format(ms)),
      `${ms}, seed ${seed}`
    );
  }
  assert.ok(Math.abs(fast.now() - Date.now()) < 1000);
});
