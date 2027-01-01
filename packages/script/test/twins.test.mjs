// The machine that runs saved rules does the same in the app and on the website. Much in it is made in two ways: texts,
// numbers, regular expressions, lists and maps are JavaScript's own where there is JavaScript.
import { test } from 'node:test';
import { twins } from '../../../tools/bloodjs/test/twins.mjs';
import { program } from './player.mjs';
import { Programs } from './programs.mjs';
import { Chance, seed } from './random.mjs';
import { parsers } from './original.mjs';

const play = twins(
  `namespace script.machine

/// Time goes on by half a millisecond with every look at the clock, and clocks are changed every few months.
layer Ticking(): World {
    let looks: std.sync.Atomic<u64> = std.sync.Atomic.new<u64>(0)
    fn now() -> u64 { looks.fetch_add(1, .Relaxed) * 500_000 }
    fn date() -> f64 { 1_735_689_600_123.0 }
    fn zone(date: f64) -> f64 { if (date / 1e10).floor() % 2.0 == 0.0 { 120.0 } else { -210.0 } }
    fn chance() -> f64 { 0.375 }
}

/// The first text given is the player, and the others are programs.
pub fn play(mut r: std.rand.Rng, steps: u64, given: str) needs { twins.Out } {
    let parts = given.split("\\u{1}")
    provide { Ticking() } {
        for program in parts[1..] {
            twins.Out.step(program)
            let m = started(parts[0], r.below(1_000_000))
            twins.Out.say("gives", m.told(program, if r.below(2) == 0 { .Strict } else { .Loose }))
            twins.Out.say("leaves", m.told("[a, b, c, x, y]", .Loose))
        }
        let m = started(parts[0], r.below(1_000_000))
        twins.Out.step("look at the library")
        twins.Out.say("library", m.told("own.table()", .Loose))
        for i in 0..steps {
            // What programs change stays changed, and one that ran out of time stops for good.
            if i % 20 == 19 || m.is_stopped { m = started(parts[0], r.below(1_000_000)) }
            twins.Out.step("step")
            for line in m.told("own.step()", .Loose).split("\\n") { twins.Out.say("call", line) }
        }
    }
}
/// A machine with the player and a few values for programs.
fn started(player: str, seed: u64) -> Machine needs { World } {
    let m = Machine.new()
    m.stop_at(World.now() + 1_000_000_000)
    let _ = try m.evaluate("var own = ($player)($seed); var [a, b, c, x, y] = own.values(); 0", .Loose)
    m
}
/// What a program is worth, as the player writes it. A text is given as it is.
fn Machine.told(mut m: Machine, program: str, rigor: Rigor) -> str needs { World } {
    m.stop_at(World.now() + 50_000_000)
    match try m.evaluate(program, rigor) {
        .Ok(.Text(t)) => m.str_of(t)
        .Ok(value) => m.shown(value)
        .Err(_) => {
            let error = m.thrown
            if m.is_stopped { "stopped" } else { "throws \${m.shown(error)}" }
        }
    }
}
fn Machine.shown(mut m: Machine, v: Value) -> str needs { World } {
    let value = m.keep(v)
    let show = m.evaluate("own.show", .Loose) ?? .Undefined
    match try m.call(show, .Undefined, [value]) {
        .Ok(.Text(t)) => m.str_of(t)
        _ => "nothing that can be shown"
    }
}`
);

/** Random programs without mistakes that can be seen before they run. */
function* programs(count) {
  const chance = new Chance();
  const some = new Programs(chance, { module: false });
  while (count > 0) {
    const source = some.program(1 + chance.below(4));
    // Rules are strict, and so the machine has no `with`.
    if (
      !source.isWellFormed() ||
      source.length > 3000 ||
      /\bwith \(/.test(source)
    )
      continue;
    try {
      parsers.plain.parse(source, { ecmaVersion: 2024 });
    } catch {
      continue;
    }
    count--;
    yield source;
  }
}

// What is different on purpose: natively a program is a text of Blood's, which has `�` in the place of half a character, and
// an error about one shows it.
const alike = (line) =>
  line.replaceAll(
    /(?<=Unexpected character ')(?:\\+ud[89a-f]..|\ufffd)(?=')/g,
    'half'
  );

test('random programs and calls do the same', async () => {
  const steps = Number(process.env.STEPS ?? 100);
  const given = [program, ...programs(steps)].join('\u{1}');
  await play({ seed, steps, given, alike });
});
