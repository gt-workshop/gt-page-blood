// That `twins` sees when a program does one thing natively and another as JavaScript, and that what its programs use most,
// chance and time, is the same in both.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { seedOr } from './seeds.mts';
import { IN_ORDER, twins } from './twins.mjs';

const seed = seedOr(1);

const chance = twins(
  `namespace demo
pub fn play(mut r: std.rand.Rng, steps: u64, _: str) needs { twins.Out, std.sys.Clock, std.sys.Clock.TestControl, std.tasks.Tasks } {
    for n in 0..steps {
        twins.Out.step("numbers")
        // Every size of number, up to the widest.
        for bits in 1..54 { twins.Out.say("below", "\${r.below(1u64 << bits)}") }
        twins.Out.say("range", "\${r.range_i32(-5, 900)} \${r.range_i64(-70000000000, 12)} \${r.range_u64(5, 6000000000)}")
        // Not normal(): its logarithm and its cosine can have another last digit in JavaScript.
        twins.Out.say("unit", "\${r.unit()} \${r.unit_f32()} \${r.range_f64(-1.0, 3.5)} \${r.range_f32(0.5, 2.5)}")
        let xs: Vec<u32> = [1, 2, 3, 4, 5, 6, 7, 8, 9]
        r.shuffle(mut xs)
        twins.Out.say("order", "$xs \${std.rand.stream_bytes(n, 21)}")

        twins.Out.step("time")
        std.sys.Clock.TestControl.advance(std.time.millis(r.range_i64(1, 100000000)))
        std.sys.Clock.sleep(std.time.seconds(r.range_i64(1, 1000)))
        twins.Out.say("now", "\${std.sys.Clock.now()} \${std.sys.Clock.wall().ns}")

        twins.Out.step("work side by side")
        let sums = std.tasks.par_map(xs, |x: u32| -> u32 { x * x })
        twins.Out.say("sums", "$sums")
    }
}
`,
  [],
  { layers: `std.sys.Clock.Test, ${IN_ORDER}` }
);

test('chance, time and tasks are the same in both', () =>
  chance({ seed, steps: 50 }));

const parts = twins(`namespace demo
pub fn play(mut r: std.rand.Rng, steps: u64, given: str) needs { twins.Out } {
    for _ in 0..steps {
        twins.Out.step("say \${r.below(10)}")
        twins.Out.say("text", given)
    }
    // Natively a text is measured in bytes.
    twins.Out.step("measure")
    twins.Out.say("size", "\${given.len()}")
    if given == "?" { twins.Out.say("problem", "What?") }
    if !is_app() { twins.Out.step("look around on the website") }
}
/// js: IS_APP
fn is_app() -> bool { true }
`);

test('the same text passes, and a difference is shown with its seed', async () => {
  const said = await parts({ seed, steps: 3, given: 'a\\b\nc' });
  assert.match(said, /^#1 say \d\ntext a\\\\b\\nc\n#2 say/);
  await assert.rejects(
    parts({ seed, steps: 2, given: 'été' }),
    ({ message }) => {
      assert.match(message, new RegExp(`^With the seed ${seed} and 2 steps, `));
      assert.match(
        message,
        /the two part in step #3 measure\nsize, after 5 char/
      );
      assert.match(message, /natively: +size 5\n +JavaScript: size 3\n/);
      assert.match(message, /Before that:\n#1 say \d\n#2 say \d$/);
      return true;
    }
  );
  await assert.rejects(
    parts({ seed, steps: 0, given: '?' }),
    /something is wrong in step #1 measure\nproblem What\?$/
  );
});

test('a website plays alone, and only a problem counts', async () => {
  const website = (given) => parts({ seed, steps: 1, given, isWebsite: true });
  const said = await website('été');
  assert.match(said, /\nsize 3\n#3 look around on the website\n$/);
  await assert.rejects(website('?'), /wrong in step #2 measure\nproblem What/);
});
