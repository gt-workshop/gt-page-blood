// The whole page does the same in the app and on the website, whatever somebody does and in whatever order the work that it
// asks for is done.
import { test } from 'node:test';
import { IN_ORDER, twins } from '../../../tools/bloodjs/test/twins.mjs';

const seed = Number(process.env.SEED ?? Date.now() % 1e6);
console.log(`SEED=${seed}`);

const play = twins(
  `namespace page

/// One of the random lives in \`random_tests.blood\`, with all that is so after each step. With "any" characters besides
/// plain ASCII.
pub fn play(mut r: std.rand.Rng, steps: u64, given: str) needs { twins.Out, Desk, library.Store } {
    let was: Vec<(str, str)> = []
    twins.Out.step("open GT Page")
    let l = born(r.clone(), given == "any", .Some(Ears { told, asked }))
    tell_all(mut l, mut was)
    for _ in 0..steps {
        l.step { doing => twins.Out.step(doing) }
        tell_all(mut l, mut was)
        if l.problem() is .Some(problem) { twins.Out.say("problem", problem) }
    }
    for request in host.Asked.requests() { twins.Out.say("request", "$request") }
    for document in library.Store.list() ?? [] { twins.Out.say("saved", "$document") }
}
fn told(msg: Msg) -> str { "$msg" }
fn asked(c: view.Commands<Msg, Job>) -> str { "$c" }
/// Says all that has changed.
fn tell_all(mut l: Life, mut was: Vec<(str, str)>) needs { twins.Out, host.Window } {
    for text in std.mem.take(mut l.heard) { twins.Out.say("hears", text) }
    let now: Vec<(str, str)> = [
        ("state", "\${l.p.s}"), ("page", l.p.html()), ("address", host.Window.address()), ("work", names_of(l.p.work))
        ("timers", names_of(l.p.timers)), ("asked", "\${l.p.asked}")
    ]
    if l.p.s.editor.open is .Some(o) {
        let (root, selected) = (o.now.doc, o.now.selection)
        now.push(("document", o.pool.to_json(root).write()))
        now.push(("selected", "\${o.pool.to_units(root, selected.anchor())} \${o.pool.to_units(root, selected.head())}"))
    }
    for one in now { if !was.contains(one) { twins.Out.say(one.0, one.1) } }
    was = move now
}
fn names_of<T>(work: Vec<(str, T)>) -> str { std.text.join([name.clone() for (name, _) in work], ", ") }`,
  [],
  {
    layers: `Crayons, ${IN_ORDER}, std.sys.Clock.Test, Dice(seed), Glass, host.Clipboard.Brief, host.Settings.Brief, host.Net.Bare, library.Downloads.Relayed, library.Store.Brief([])`,
    tests: [
      'page/person_tests.blood',
      'page/random_tests.blood',
      'page/paper_tests.blood',
      'page/samples_tests.blood',
    ],
    // What reads Markdown is a function that the website loads.
    shown: { 'page.editor.clipboard.Reader': '' },
  }
);

// Positions in a document are bytes natively and units of UTF-16 in JavaScript, so the state has the same numbers only as
// long as all texts are plain ASCII. What lies there is compared anyway: the page, the document and what is selected.
const withoutNumbers = (line) =>
  /^(state|hears|asked) /.test(line) ? line.replaceAll(/\d+/g, '_') : line;

test('the app and the website show the same page', async () => {
  const seeds = [0, 1, 2, 3].map((i) => seed + i);
  await Promise.all(
    seeds.map((seed, i) =>
      i % 2
        ? play({ seed, steps: 400, given: 'any', alike: withoutNumbers })
        : play({ seed, steps: 400 })
    )
  );
});
