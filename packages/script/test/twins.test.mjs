// The machine that runs saved rules does the same in the app and on the website. Much in it is made in two ways: texts,
// numbers, regular expressions, lists and maps are JavaScript's own where there is JavaScript.
import { test } from 'node:test';
import { twins } from '../../../tools/bloodjs/test/twins.mjs';
import { RiskyBuffers } from './buffers.mjs';
import { CASES } from './cases.mjs';
import { Dates } from './dates.mjs';
import { Losses } from './losses.mjs';
import { Patterns } from './patterns.mjs';
import { program } from './player.mjs';
import { Programs } from './programs.mjs';
import { Chance, seed } from './random.mjs';
import { parsers } from './original.mjs';
import { SHOW, Stories } from './stories.mjs';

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

/// The first text given is the player. The second one writes values for programs that have all names to themselves, which
/// start with U+2. The others find a few values.
pub fn play(mut r: std.rand.Rng, steps: u64, given: str) needs { twins.Out } {
    let parts = given.split("\\u{1}")
    provide { Ticking() } {
        for program in parts[2..] {
            twins.Out.step(program)
            let rigor: Rigor = if r.below(2) == 0 { .Strict } else { .Loose }
            if program.starts_with("\\u{2}") {
                let m = ready("var own = { show: \${parts[1]} }")
                twins.Out.say("gives", m.told(program[1..].clone(), rigor))
                continue
            }
            let m = started(parts[0], r.below(1_000_000))
            twins.Out.say("gives", m.told(program, rigor))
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
    ready("var own = ($player)($seed); var [a, b, c, x, y] = own.values()")
}
/// A machine that has run a program.
fn ready(program: str) -> Machine needs { World } {
    let m = Machine.new()
    m.stop_at(World.now() + 1_000_000_000)
    let _ = try m.evaluate("$program; 0", .Loose)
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

/** Each function of `Math` that takes one number, where it has its edges. The last digits depend on the system. */
const EDGES = `"abs acos acosh asin asinh atan atanh cbrt ceil clz32 cos cosh exp expm1 f16round floor fround log log10 log1p log2 round sign sin sinh sqrt tan tanh trunc"
  .split(' ').map(name => name + ' ' + [0, 5e-324, 1e-300, 1e-10, 2 ** -27, 0.1, 0.5, 1 - 2 ** -53, 1, 1 + 2 ** -52, 1.5, 2, 2.5, 3, 10, 709.7, 710, 710.5, 745.2, 2 ** 27, 2 ** 32, 2 ** 53, 77682718634605.4, 1e22, 1e155, Number.MAX_VALUE, Infinity, NaN]
    .map(x => [x, -x].map(x => Math[name](x)).map(y => Object.is(y, -0) ? '-0' : Number.isFinite(y) ? Number(y.toPrecision(12)) : y)).join(' ')).join(', ')`;

// What is different on purpose: natively a program is a text of Blood's, which has `�` in the place of half a character, and
// an error about one shows it.
const alike = (line) =>
  line.replaceAll(
    /(?<=Unexpected character ')(?:\\+ud[89a-f]..|\ufffd)(?=')/g,
    'half'
  );

/** Whatever shows an error says where it comes from too. */
const withStack = (text) =>
  text.replaceAll(
    "v.name + ': ' + v.message",
    "v.name + ': ' + v.message + ' ' + String(v.stack).slice(0, 300)"
  );

/** Programs for which `engine.test.mjs` compares the JavaScript with the original. */
function* compared(count) {
  for (const { programs } of CASES) yield* programs;
  const chance = new Chance();
  for (let i = 0; i < count; i++)
    for (const Kind of [Stories, Losses, Patterns, Dates, RiskyBuffers])
      yield new Kind(chance).program();
}

test('random programs and calls do the same', async () => {
  const steps = Number(process.env.STEPS ?? 100);
  const given = [
    ...[program, `(() => { ${SHOW} return show })()`, EDGES],
    ...programs(steps),
    ...Array.from(compared(steps), (program) => `\u{2}${program}`),
  ]
    .map(withStack)
    .join('\u{1}');
  await play({ seed, steps, given, alike });
});
