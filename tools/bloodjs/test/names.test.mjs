// The names that the JavaScript in a binding makes for itself. Whatever is put in there may have the same name and means
// something else.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from './build.mjs';

const { checked, fast, text } = await build(
  `
/// Adds 10, with names of each kind.
priv fn more(n: u32) -> u32 {
    js.expr("[{ at: 8 }].map(({ at, by = 2 }, i) => { const most = at + by + i; return most + #0; })[0]")
}
pub fn sums(at: u32, by: u32, i: u32, most: u32) -> Vec<u32> { [more(at), more(by), more(i), more(most)] }

priv fn of_ten(f: |u32| -> u32) -> u32 { js.expr("[10].map((ten, half, all) => #0(ten))[0]") }
pub fn ten(n: u32) -> u32 { n + 10 }
pub fn twenty() -> u32 { of_ten(ten) }
pub fn five() -> u32 { of_ten(demo.parts.half) }
pub fn plus(all: u32) -> u32 { of_ten { n => n + all } }

pub fn tell_all(all: js.Listeners<u32>, listener: js.Fn<fn(u32) -> ()>) {
    all.each { own =>
        own.call1(1)
        listener.call1(2)
    }
}
pub fn wait_for(stop: js.Signal) needs { std.tasks.Tasks } { stop.wait() }

priv fn letters(text: str) -> u32 { js.expr("((text, i) => text.length + i)(#0, 0)", pure: true) }
pub fn size(text: str, i: u32) -> u32 { letters(text) + i }`,
  [],
  { more: { 'demo.parts': 'pub fn half(n: u32) -> u32 { n / 2 }' } }
);

test('what is put into a binding keeps its meaning', async () => {
  for (const code of [checked, fast]) {
    assert.deepEqual(code.sums(1, 2, 3, 4), [11, 12, 13, 14]);
    const given = [code.plus(7), code.twenty(), code.five(), code.ten(3)];
    assert.deepEqual(given, [17, 20, 5, 13]);
    const heard = [];
    const all = new Set([(n) => heard.push(`own ${n}`)]);
    code.tellAll(all, (n) => heard.push(`listener ${n}`));
    assert.deepEqual(heard, ['own 1', 'listener 2']);
    await code.waitFor(AbortSignal.abort());
  }
});

test('a name that no such name can meet stays as it is', () => {
  assert.match(text, /function size\(text, i\)/);
  assert.equal(fast.size('four', 3), 7);
});
