// Links that someone pastes or follows, against the original's hook while random things happen to both.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { both } from '../../test/both.mjs';
import { root } from '../../test/program.mjs';
import { chance, pick, seed } from '../../test/random.mjs';
import { chrome } from '../../test/chrome.mjs';

const hook = join(root, 'packages/library/web/test/hook.mjs');
const { open } = await chrome(`export * from ${JSON.stringify(hook)};`);
const [ask, askNatively] = await both(
  `
/// What there is around the links: documents, one of which is open, and links that open when a step says so.
struct World {
    links: library.Links = .{}
    docs: Vec<library.Open>
    active: str = ""
    is_busy: bool = false
    is_fixed: bool = false
    place: library.Location
    running: Option<u32> = .None
    stopped: Vec<u32> = []
    calls: Vec<str> = []
}
@derive(json.Json)
struct Seen { calls: Vec<str>, loading: str, is_starting: bool, prompt: str, problem: str, needs_account: bool, active: str }

/// Starts at an address of this site, takes the steps and says what there was to see after each.
pub fn answer(q: Vec<str>) -> str {
    let at = q[1].find("?") ?? q[1].len()
    let w = World {
        docs: [library.Open { id: "a" }, library.Open { id: "b", source: "https://example.org/b.md" }]
        place: library.Location { origin: q[0].clone(), path: q[1][0..at].clone(), query: q[1][at..q[1].len()].clone() }
    }
    if library.source_url(w.place.path, w.place.query) is .Some(url) { w.hear(.Start(link(url))) }
    let steps = json.try_decode<Vec<Vec<str>>>(q[2]) ?? []
    json.encode([w.after(s[0], if s.len() > 1 { s[1].clone() } else { "" }) for s in steps])
}
fn link(text: str) -> Option<library.Link> {
    if text.contains("none") { return .None }
    .Some(library.Link { provider: .Markdown, url: text.clone(), loading: "Opening $text", is_guess: text.contains("guess") })
}

fn World.now(w: World) -> library.Open {
    for d in w.docs { if d.id == w.active { return library.Open { is_busy: w.is_busy, ..d.clone() } } }
    library.Open { id: "" }
}
fn World.has(w: World, id: str) -> bool { w.docs.any { d => d.id == id } }
fn World.hear(mut w: World, move msg: library.LinkMsg) {
    let now = w.now()
    let acts = w.links.on(move msg, now)
    w.carry_out(move acts)
}
fn World.carry_out(mut w: World, move acts: Vec<library.LinkAct>) {
    for act in move acts {
        match move act {
            .Open { link, turn } => w.begin("open \${link.url}", turn)
            .Proceed { link, turn } => w.begin("proceed \${link.url}", turn)
            .Stop => w.stop()
            .Show { id, hash } => {
                w.calls.push("show $id")
                if w.has(id) { w.show(id, hash) }
            }
            .Add { document, hash } => {
                w.calls.push("add \${document.id}")
                w.docs.insert(0, library.Open { id: document.id.clone(), source: document.markdown_url.clone() ?? "" }) ?? ()
                w.show(document.id, hash)
            }
            .ShowLive => w.calls.push("live")
            .PutText(text) => w.calls.push("put $text")
            .Address(source) => if library.address_of(if source.is_empty() { .None } else { .Some(source) }, w.place) is .Some(href) { w.visit(href) }
        }
    }
}
fn World.begin(mut w: World, what: str, turn: u32) {
    w.stop()
    w.calls.push(what.clone())
    w.running = .Some(turn)
}
fn World.stop(mut w: World) {
    if w.running is .Some(turn) {
        w.calls.push("stop")
        w.stopped.push(turn)
    }
    w.running = .None
}
fn World.show(mut w: World, id: str, hash: str) {
    w.active = id.clone()
    if !hash.is_empty() { w.calls.push("heading $id$hash") }
}
fn World.visit(mut w: World, href: str) {
    w.calls.push("address $href")
    if w.is_fixed { w.hear(.Unaddressed); return }
    let at = href.find("?") ?? href.len()
    w.place = library.Location { origin: w.place.origin.clone(), path: href[0..at].clone(), query: href[at..href.len()].clone() }
}
fn World.change(mut w: World, source: Option<str>) {
    for d in mut w.docs {
        if d.id == w.active {
            d.changes += 1
            if source is .Some(own) { d.source = own.clone() }
        }
    }
}
fn World.opened(mut w: World, move what: library.Opened) {
    if std.mem.take(mut w.running) is .Some(turn) { w.hear(.Opened { turn, what: move what }) }
}
fn World.failed(mut w: World, problem: str, needs_account: bool) {
    if std.mem.take(mut w.running) is .Some(turn) { w.hear(.Failed { turn, problem: problem.clone(), needs_account }) }
}
fn prompt(title: str, is_covered: bool) -> library.Opened {
    .Ask(library.Prompt { title: title.clone(), message: "", label: "", pending: "", view: "", is_covered })
}

/// One thing that happens, and what there is to see then. What can't happen now does nothing.
fn World.after(mut w: World, name: str, what: str) -> Seen {
    match name {
        "ready" => if w.active.is_empty() { w.active = "a" }
        "open" => if !w.active.is_empty() && w.has(what) { w.active = what.clone() }
        "edit" => w.change(.None)
        "source" => w.change(.Some(what.clone()))
        "busy" => w.is_busy = what == "true"
        "fixed" => w.is_fixed = what == "true"
        "paste" => if link(what) is .Some(own) { w.hear(.Paste { link: own.clone(), text: what.clone() }) }
        "follow" => if !w.now().source.is_empty() {
            let at = what.find("#") ?? what.len()
            let url = what[0..at].clone()
            w.hear(.Follow { link: link(url), hash: what[at..what.len()].clone() })
        }
        "known" => w.opened(.Known(what.clone()))
        // No two documents have the same id.
        "new" => if !w.has(what) {
            w.opened(.New(library.Document {
                id: what.clone(), markdown_url: .Some("https://example.org/$what.md"), content: library.blank_page(), created_at: 0.0, updated_at: 0.0
            }))
        }
        "live" => w.opened(.Live)
        "ask" => w.opened(prompt(what, false))
        "cover" => w.opened(prompt(what, true))
        "refuse" => w.failed(what, false)
        "lock" => w.failed(what, true)
        "late" => if w.stopped.try_remove(0) is .Some(turn) { w.hear(.Opened { turn, what: .Known(what.clone()) }) }
        "agree" => w.hear(.Agree)
        "cancel" => w.hear(.Cancel)
        "retry" => if w.links.loading().is_empty() && !w.links.is_starting() { w.hear(.Retry) }
        _ => w.hear(.Dismiss)
    }
    let now = w.now()
    let acts = w.links.watch(now)
    w.carry_out(move acts)
    Seen {
        calls: std.mem.take(mut w.calls), loading: w.links.loading(), is_starting: w.links.is_starting(), problem: w.links.problem.clone()
        prompt: if w.links.prompt() is .Some((p, url)) { "\${p.title},$url,\${p.is_busy},\${p.problem}" } else { "" }
        needs_account: w.links.needs_account, active: w.active.clone()
    }
}
`,
  ['library']
);

const texts = [
  ...['https://example.org/b.md', 'https://example.org/c.md'],
  ...['https://guess.org/docs', 'https://none.org/a'],
];
const ids = ['a', 'b', 'c', 'n1', 'n2'];

/** Something that could happen. Links are opened often, and most of them answer. */
function step(missing) {
  const url = pick(texts);
  const id = pick(ids);
  const text = pick(['First', 'Second', 'Third']);
  const isOn = String(chance(0.3));
  const steps = [
    ...[
      ['paste', url],
      ['paste', url],
      ['follow', url + pick(['', '#top', '#top'])],
      ['follow', `${url}#top`],
    ],
    ...[
      ['known', id],
      ['new', pick(['n1', 'n2', 'n3'])],
      ['live'],
      ['ask', text],
    ],
    ...[['cover', text], ['refuse', text], ['lock', missing], ['agree']],
    ...[['agree'], ['late', id], ['retry'], ['retry'], ['dismiss']],
    ...[['ready'], ['ready']],
  ];
  const others = [
    ...[['open', id], ['edit'], ['cancel'], ['busy', isOn], ['fixed', isOn]],
    ...[['source', pick(['', url])]],
  ];
  return chance(0.8) ? pick(steps) : pick(others);
}

test('links while other things happen', async () => {
  const page = await open();
  const missing = await page.evaluate(() => window.original.missing);
  const runs = Array.from({ length: 400 }, () => ({
    address: pick(['/', '/', '/?safe=1', ...texts.map((url) => `/${url}`)]),
    steps: [
      ...Array.from({ length: 3 }, () => step(missing)),
      ['ready'],
      ...Array.from({ length: 30 }, () => step(missing)),
    ],
  }));
  const [origin, seen] = await page.evaluate(async (runs) => {
    const seen = [];
    for (const { address, steps } of runs)
      seen.push(await window.original.replay(address, steps));
    return [location.origin, seen];
  }, runs);
  const calls = new Set(seen.flat().flatMap(({ calls }) => calls));
  for (const name of ['stop', 'show', 'add', 'heading', 'live', 'put'])
    assert.ok(
      [...calls].some((call) => call.startsWith(name)),
      name
    );
  for (const [i, { address, steps }] of runs.entries()) {
    const where = `seed ${seed}: ${address} ${JSON.stringify(steps)}`;
    ask([origin, address, JSON.stringify(steps)], seen[i], where);
  }
});

test('the native program gives the same answers', () => askNatively());
