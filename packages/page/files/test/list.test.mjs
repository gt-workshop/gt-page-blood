// A page in a browser keeps the elements of the library until they aren't like they were. Whatever somebody does, it shows
// and hears the same as one that draws everything, as an app does.
import { test } from 'node:test';
import { twins } from '../../../../tools/bloodjs/test/twins.mjs';

const seed = Number(process.env.SEED ?? Date.now() % 1e6);
console.log(`SEED=${seed}`);

const play = twins(
  `namespace page.files

/// Plays with as many documents as are \`given\`.
pub fn play(mut r: std.rand.Rng, steps: u64, given: str) needs { twins.Out, page.Desk } {
    let count = std.text.parse_u64(given) ?? 0
    provide { library.Store.Brief(made_up(count)) } { provide { page.google.Around } { play_with(count, mut r, steps) } }
}
fn play_with(count: u64, mut r: std.rand.Rng, steps: u64) needs { twins.Out, google.SignIn, library.Store, page.Desk } {
    let p = if count < LARGE { early("d1") } else { page.open_page(1280.0) }
    if count >= LARGE { sort_in(mut p.s) }
    p.tell(.Nothing)
    let m = Memory {}
    // Only a browser counts the units of a text like this.
    let is_browser = "é".len() == 1
    for _ in 0..steps {
        twins.Out.step("")
        plays(mut p, mut r)
        let t = p.tree()
        twins.Out.say("shows", if is_browser { m.shows(p.s) } else { t.to_html() })
        for wrong in wrong_parts(t) { twins.Out.say("problem", wrong) }
        for _ in 0..4 {
            let (listener, event) = something(p.s, t, mut r) ?? break
            let heard = if is_browser { m.hears(p.s, listener, move event) } else { view.hear<page.Msg>(listener, move event) { mut v => page.draw(p.s, mut v) } }
            twins.Out.say("hears", "\${heard.sent} \${heard.prevented}")
        }
    }
    if m.drawn.to_u64() > steps * (8 + count / 8) { twins.Out.say("problem", "It has drawn \${m.drawn} elements in $steps steps.") }
}

/// Something that can happen in the list, often to the row that the pointer has.
fn something(s: page.State, t: view.Tree, mut r: std.rand.Rng) -> Option<(u32, view.Event)> {
    let held = if s.files.held is .Some(h) && r.below(2) == 0 { row_of(h.id) } else { "" }
    let from = t.nodes.find_index { n => n.name == (if held.is_empty() { AREA } else { held }) }?
    let all: Vec<u32> = []
    for i in from..t.nodes[from].end.to_u64() { for listener in t.nodes[i].hears_from..t.nodes[i].hears_to { all.push(listener) } }
    let listener = all[r.below(all.len())]
    let keys = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Home", "Escape"]
    let box = view.Bounds { left: 0.0, top: 0.0, right: 200.0, bottom: 30.0 }
    .Some((listener, match t.hears[listener.to_u64()] {
        .KeyDown | .KeyDownFirst => .Key(view.Key { key: keys[r.below(if held.is_empty() { 6 } else { 2 })].clone(), held: view.Held { alt: r.below(3) > 0 } })
        .Drag => .Drag(view.Drag { step: .Press, x: 0.0, y: 0.0, from: box, grab: 0.0 })
        .Dismiss => .On(r.below(2) == 0)
        _ => .Pointer(view.Pointer {})
    }))
}

/// A page that remembers the elements that are kept, by the keys on the way to them. The page itself has no name.
struct Memory { parts: Map<str, Part> = Map.new(), drawn: u32 = 0 }
struct Part { kept: Option<view.Kept>, html: str, hears: Vec<Spot> }
/// A listener, or an element that is kept and has listeners of its own.
enum Spot { Own(u32), Inside(str) }

fn Memory.shows(mut m: Memory, s: page.State) -> str needs { twins.Out } {
    m.read("", .None, view.draw_split<page.Msg> { mut v => page.draw(s, mut v) })
    if m.parts.get_view("") is .Some(page) { page.html.clone() } else { "" }
}
/// Takes a tree in which only those elements are new that aren't like they were.
fn Memory.read(mut m: Memory, own: str, kept: Option<view.Kept>, move t: view.Tree) needs { twins.Out } {
    let hears: Vec<Spot> = []
    for i in 0..t.nodes.len() {
        for listener in t.nodes[i].hears_from..t.nodes[i].hears_to { hears.push(.Own(listener)) }
        let inner = t.nodes[i].kept ?? continue
        let (tag, class, key) = (t.nodes[i].tag, t.nodes[i].class.clone(), t.nodes[i].key.clone())
        let name = "$own/$key"
        if !(m.parts.get_view(name) is .Some(Part { kept: .Some(was), .. }) && inner.is_like(was)) {
            m.drawn += 1
            if !is_start_of(inner.draw_start(tag, class), inner.draw(tag, class)) { twins.Out.say("problem", "$name changes when it is filled.") }
            m.read(name, .Some(inner), inner.draw(tag, class))
        }
        t.nodes[i].tag = .Text
        t.nodes[i].text = "\\u{1}$name\\u{1}"
        hears.push(.Inside(move name))
    }
    let html = t.to_html()
    for spot in hears { if spot is .Inside(name) { if m.parts.get_view(name) is .Some(part) { html = html.replace("\\u{1}$name\\u{1}", part.html) } } }
    m.parts.insert(own.clone(), Part { kept, html, hears })
}

/// Whether an element that is filled later has all that it is given before that.
fn is_start_of(start: view.Tree, move full: view.Tree) -> bool {
    if start.nodes[0].fills_later {
        full.nodes.truncate(1)
        full.nodes[0].end = 1
    }
    start.to_html() == full.to_html()
}

/// What the page hears when something happens. An element that is kept answers as it did when it was drawn.
fn Memory.hears(m: Memory, s: page.State, listener: u32, move event: view.Event) -> view.Heard<page.Msg> {
    let all: Vec<(str, u32)> = []
    m.add_listeners("", mut all)
    let (name, number) = all[listener.to_u64()].clone()
    if m.parts.get_view(name) is .Some(Part { kept: .Some(kept), .. }) { return kept.hear<page.Msg>(number, move event) }
    view.hear_split<page.Msg>(number, move event) { mut v => page.draw(s, mut v) }
}
/// The listeners in something and in everything inside of it, each with the name of what has it.
fn Memory.add_listeners(m: Memory, own: str, mut all: Vec<(str, u32)>) {
    let .Some(part) = m.parts.get_view(own) else { return }
    for spot in part.hears { match spot { .Own(listener) => all.push((own.clone(), listener)), .Inside(name) => m.add_listeners(name.clone(), mut all) } }
}`,
  [],
  {
    layers: 'page.Desk',
    tests: [
      'page/person_tests.blood',
      'page/links/links_tests.blood',
      'page/google/google_tests.blood',
      'page/links/links_tests.blood',
      'page/files/drag_tests.blood',
      'page/files/files_tests.blood',
      'page/files/arrival_tests.blood',
      'page/files/list_tests.blood',
    ],
    shown: {},
  }
);

test('a page whose elements are kept is never old', async () => {
  const lives = [0, 1].map((i) => ({ seed: seed + i, steps: 300, given: '7' }));
  // With so many, long lists are in groups.
  lives.push({ seed: seed + 2, steps: 100, given: '150' });
  await Promise.all(lives.map(play));
});
