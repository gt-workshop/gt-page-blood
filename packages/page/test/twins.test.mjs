// The whole page does the same in the app and on the website, whatever somebody does and in whatever order the work that it
// asks for is done. And it works without what only the app has.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { twins } from '../../../tools/bloodjs/test/twins.mjs';
import { seedOr } from '../../../tools/bloodjs/test/seeds.mts';

const seed = seedOr(1);

const play = twins(
  `namespace page

/// One of the random lives in the folder \`lives\`, with all that is so after each step. With "any" characters besides plain
/// ASCII.
pub fn play(mut r: std.rand.Rng, steps: u64, given: str) needs { twins.Out, Around, library.Store } {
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
    for e in library.Store.list() ?? [] { twins.Out.say("saved", "$e \${library.Store.read(e.document.id) ?? .None}") }
    for file in host.Saved.files() { twins.Out.say("file", "$file") }
    twins.Out.say("github", "\${github.Hub.site()}")
    for book in Books.books() { twins.Out.say("google", "$book") }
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
    layers: [
      'Machine, github.Session.Brief, library.Store.Brief([])',
      'Listed(seed % 4 < 2), Crayons, Dice(seed), Internet, view.Files.Told(FILE_TEXTS.clone()), library.Downloads.Straight, library.files.Pictures.Fetched',
    ],
    tests: [
      'page/person_tests.blood',
      'page/connections/person_tests.blood',
      'page/editor/notes',
      'page/lives',
    ],
    // What reads Markdown is a function that the website loads, and a browser hides the access to Google in another one.
    shown: { 'page.editor.clipboard.Reader': '', 'google.Token': 'x.reveal()' },
  }
);

// What is different on purpose. An editor that somebody has made for themselves hears `null` from the app when no heading was
// chosen, and nothing about that in a browser, see `packages/page/own/telling.blood`.
const plain = (line) => line.replaceAll(/,?"jump":null/g, '');
// As soon as a text isn't plain ASCII, there is more. Positions in a document are bytes natively and units of UTF-16 in
// JavaScript, and so a grade doesn't always take over as much of the last one, such as the numbers of its findings. What
// lies at all these positions is compared anyway: the page, the document and what is selected. In the text that Pangram
// gets, a space stands for each of them that is code. Where a text gets too long, only JavaScript can cut a character in two.
const any = (line) => {
  const own = plain(line)
    .replaceAll('\ufffd', '')
    .replaceAll(/\bfix-(help-)?\d+/g, 'fix-$1_');
  if (!/^(state|hears|asked|request) /.test(own)) return own;
  const text = own.replaceAll(/ +/g, ' ');
  return own.startsWith('request ')
    ? text
    : text
        .replace(/(GradeChange \{ score.*?\}), before: .*/, '$1')
        .replaceAll(/digest: \w+/g, 'digest')
        .replaceAll(/-?\d+/g, '_');
};

test('the app and the website show the same page', async () => {
  const seeds = [0, 1, 2, 3].map((i) => seed + i);
  await Promise.all(
    seeds.map((seed, i) =>
      i % 2
        ? play({ seed, steps: 400, given: 'any', alike: any })
        : play({ seed, steps: 400, alike: plain })
    )
  );
});

// The accounts that a website can't keep safe, with the sites where somebody signs in to them.
const ONLY_IN_THE_APP =
  /url: https:\/\/(?:api\.github|[\w.-]+\.(?:openai|authkit|pangram))\./;
// Anybody may list the files of a public repository, and a website does, to follow a link from one of them to another.
const isPublic = (request) =>
  /api\.github\.com\/repos\/[^/]+\/[^/]+\/git\/trees\//.test(request) &&
  !request.includes('(Authorization, ');

test('a website never asks for an account that only the app has', async () => {
  // Now and then somebody asks for nothing in a whole life, and that proves nothing.
  let asking = 0;
  for (let life = 4; life < 20 && asking < 2; life++) {
    const given = life % 2 ? 'any' : '';
    const said = await play({
      seed: seed + life,
      steps: 400,
      given,
      isWebsite: true,
    });
    const requests = said.match(/^request .*/gm) ?? [];
    if (requests.length) asking++;
    assert.deepEqual(
      requests.filter((own) => ONLY_IN_THE_APP.test(own) && !isPublic(own)),
      []
    );
  }
  assert.equal(asking, 2);
});
