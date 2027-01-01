// The connection to GitHub does the same in the app and on the website, whatever happens and in whatever order.
import { test } from 'node:test';
import { twins } from '../../../tools/bloodjs/test/twins.mjs';

const seed = Number(process.env.SEED ?? Date.now() % 1e6);
console.log(`SEED=${seed}`);

const play = twins(
  `namespace github

/// One of the random lives in \`random_tests.blood\`, with all that is so after each step.
pub fn play(mut r: std.rand.Rng, steps: u64, _given: str) needs { twins.Out, Around, Session, library.Store, Weather } {
    Hub.put(busy_place())
    let l = Life { random: r.clone() }
    l.world.hear(.Start)
    if r.below(4) > 0 { l.world.begin("example/manual") }
    l.world.held = EVERY_KIND.clone()
    Weather.turn(false)
    for _ in 0..steps {
        twins.Out.step("")
        l.step()
        twins.Out.say("life", "$l")
        twins.Out.say("menu", "\${l.world.state.menu(l.world.entry())}")
        twins.Out.say("screen", "\${l.world.status()} \${l.world.title()} \${l.world.error()} \${l.world.state.panel()} \${l.world.state.tree_rows()}")
    }
    twins.Out.say("site", "\${Hub.site()}")
    for request in host.Asked.requests() { twins.Out.say("request", "$request") }
}`,
  [],
  {
    layers: `std.sys.Clock.Test, Dice(seed), Board, host.Secrets.Guarded, Tabs, Moody(seed), Session.Brief, library.Store.Brief([]), Picture`,
    tests: ['github'],
    shown: {},
  }
);

test('the app and the website live the same lives with GitHub', async () => {
  const seeds = [0, 1, 2, 3].map((i) => seed + i);
  await Promise.all(seeds.map((seed) => play({ seed, steps: 250 })));
});
