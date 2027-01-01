// The connection to Pangram does the same in the app and on the website, whatever happens and in whatever order.
import { test } from 'node:test';
import { IN_ORDER, twins } from '../../../tools/bloodjs/test/twins.mjs';
import { seedOr } from '../../../tools/bloodjs/test/seeds.mts';

const seed = seedOr(1);

const play = twins(
  `namespace pangram

/// One of the random lives in \`random_tests.blood\`, with all that is so after each step.
pub fn play(mut r: std.rand.Rng, steps: u64, _given: str) needs { twins.Out, Around, Sessions } {
    let l = Life { world: World.start(HERE), random: r.clone(), can_lock: r.below(2) == 0 }
    if r.below(5) > 0 { l.world.connect(true) }
    l.world.held = KINDS.clone()
    l.open()
    for _ in 0..steps {
        twins.Out.step("")
        l.step()
        twins.Out.say("life", "$l")
        twins.Out.say("button", "\${l.world.state.button()}")
        if l.world.state.marks() is .Some(marks) {
            let text = l.text ?? ""
            for p in marks.passages { twins.Out.say("mark", "\${chars.units(text[0..p.from])} \${text[p.from..p.to]} \${p.confidence}") }
            for p in marks.waiting ?? [] { twins.Out.say("waits", "\${chars.units(text[0..p.from])} \${text[p.from..p.to]}") }
        }
    }
    for request in host.Asked.requests() { twins.Out.say("request", "$request") }
}`,
  [],
  {
    layers: `${IN_ORDER}, std.sys.Clock.Test, Counted, host.Settings.Brief, host.Secrets.Guarded, host.Accounts.Brief, host.Browser.Bare, Memory.Brief, Moody(seed, 5)`,
    tests: ['pangram'],
    shown: {},
  }
);

test('the app and the website live the same lives with Pangram', async () => {
  const seeds = [0, 1, 2, 3].map((i) => seed + i);
  await Promise.all(seeds.map((seed) => play({ seed, steps: 250 })));
});
