// In code that ships, the structs and enums that no other JavaScript can look into have short names: a letter for each
// field and a number for each variant.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { build } from './build.mjs';
import { native } from './native.mjs';
import { seedOr } from './seeds.mts';

const SEED = seedOr(1);

test('structs and enums with short names do what they did', async () => {
  const names =
    'shapes cards absent moves updates nested failing lent tables generic'.split(
      ' '
    );
  const source = `
fn roll(mut seed: u64, n: u64) -> u64 { seed = (seed * 48271) % 2147483647; (seed / 7) % n }
fn seed_of(question: str) -> u64 { std.text.parse_u64(question[(std.text.find(question, " ") ?? 0) + 1..question.len()]) ?? 1 }
// The first variant is the number 0, which JavaScript takes for false.
@derive(Copy, Eq, Ord, Hash, Show) enum Suit { Clubs, Hearts, Spades, Stars }
@derive(Eq, Ord, Hash, Show) enum Shape { Dot, Line { length: u64, bold: bool }, Area(u64, u64), Named { name: str, suit: Option<Suit> }, Group(Vec<Shape>), Gap }
@derive(Eq, Ord, Hash, Show) struct Card { suit: Suit, rank: u64, label: Option<str> = .None, at: (u64, Suit) }
fn suit(mut seed: u64) -> Suit { [Suit.Clubs, .Hearts, .Spades, .Stars][roll(mut seed, 4)] }
fn maybe(mut seed: u64) -> Option<Suit> { if roll(mut seed, 2) == 0 { .None } else { .Some(suit(mut seed)) } }
fn shape(mut seed: u64, deep: u64) -> Shape {
    match roll(mut seed, if deep == 0 { 5 } else { 6 }) {
        0 => .Dot
        1 => .Line { length: roll(mut seed, 3), bold: roll(mut seed, 2) == 0 }
        2 => .Area(roll(mut seed, 3), roll(mut seed, 3))
        3 => .Named { name: ["a", "b"][roll(mut seed, 2)].clone(), suit: maybe(mut seed) }
        4 => .Gap
        _ => .Group([shape(mut seed, deep - 1) for _ in 0..roll(mut seed, 4)])
    }
}
fn card(mut seed: u64) -> Card { Card { suit: suit(mut seed), rank: roll(mut seed, 3), label: if roll(mut seed, 3) == 0 { .Some("x") } else { .None }, at: (roll(mut seed, 2), suit(mut seed)) } }
fn sign(o: Ordering) -> str { match o { .Less => "<", .Equal => "=", .Greater => ">" } }
fn area(s: Shape) -> u64 {
    match s {
        .Dot | .Gap => 1
        .Line { length, bold: true } => length * 2
        .Line { length, .. } => length
        .Area(w, h) if w == h => w * 100
        .Area(w, _) => w
        .Named { suit: .Some(.Clubs), .. } => 1000
        .Named { name, suit } => name.len() + (if suit is .Some { 1u64 } else { 0 })
        .Group(all) => { let sum: u64 = 0; for x in all { sum += area(x) }; sum }
    }
}
fn shapes(mut seed: u64) -> str {
    let all = [shape(mut seed, 2) for _ in 0..8]
    let out = "\${all[0]} \${all[0] == all[1]} \${sign(all[0].cmp(all[1]))} \${all[2].hash() == all[3].hash()} \${area(all[4])} "
    all.sort()
    let once: Set<Shape> = Set.new()
    for s in all { if once.insert(s.clone()) { out.push("\${area(s)},") } }
    "$out \${once.contains(.Dot)} \${all[7]}"
}
fn cards(mut seed: u64) -> str {
    let all = [card(mut seed) for _ in 0..12]
    let (count, last): (Map<Suit, u64>, Map<Card, u64>) = (Map.new(), Map.new())
    for i in 0..all.len() { count.insert(all[i].suit, (count.lookup(all[i].suit) ?? 0) + 1); last.insert(all[i].clone(), i) }
    let out = "\${all[0]} \${all[0] == all[1]} \${all[0] < all[1]} \${count.get(.Clubs) ?? 0}\${count.get(.Stars) ?? 0} \${last.get(all[3]) ?? 99} \${last.len()} "
    all.sort_by { a, b => a.suit.cmp(b.suit).then(b.rank.cmp(a.rank)) }
    for c in all { out.push("\${c.suit}\${c.rank}") }
    "$out \${all.any { c => c.suit == .Clubs }} \${[c.suit for c in all].contains(.Hearts)}"
}
fn absent(mut seed: u64) -> str {
    let (a, b) = (maybe(mut seed), maybe(mut seed))
    let out = "$a \${a == b} \${a is .Some} \${a is .Some(.Clubs)} \${a ?? .Stars} \${a.map { move s => s == .Clubs } ?? false} "
    if a is .Some(x) { out.push("has $x ") } else { out.push("none ") }
    let first = [x for x in [a, b] if x is .Some]
    let all = [maybe(mut seed) for _ in 0..4]
    let found: Option<Suit> = .None
    for x in all { if x is .Some(s) && found is .None { found = .Some(s) } }
    let m: Map<u64, Suit> = Map.new()
    for i in 0..all.len() { if all[i] is .Some(s) { m.insert(i, s) } }
    "$out \${first.len()} $found \${m.get(1) ?? .Hearts} \${m.lookup(2)} \${(a ?? b ?? .Clubs) == .Clubs}"
}
enum State { Idle, Busy { since: u64, with: Vec<Suit> }, Done(Result<u64, Suit>) }
enum Event { Start(Suit), Add(Suit), Stop, Fail }
fn step(move s: State, e: Event, at: u64) -> State {
    match (move s, e) {
        (.Idle, .Start(x)) => .Busy { since: at, with: [x] }
        (.Busy { since, with }, .Add(x)) => { with.push(x); .Busy { since, with } }
        (.Busy { since, .. }, .Stop) => .Done(.Ok(at - since))
        (.Busy { with, .. }, .Fail) => .Done(.Err(with[0]))
        (.Done(.Err(x)), .Start(y)) if x == y => .Idle
        (other, _) => move other
    }
}
fn moves(mut seed: u64) -> str {
    let (s, out): (State, str) = (.Idle, "")
    for i in 0..20 {
        let e: Event = match roll(mut seed, 5) { 0 => .Start(suit(mut seed)), 1 | 2 => .Add(suit(mut seed)), 3 => .Stop, _ => .Fail }
        s = step(move s, e, i)
        out.push(match s { .Idle => "i", .Busy { with, .. } => "b\${with.len()}", .Done(.Ok(n)) => "d$n", .Done(.Err(x)) => "e$x" })
    }
    out
}
struct Page { title: str, cards: Vec<Card>, open: Option<Card> = .None, state: Suit = .Clubs }
fn raise(mut c: Card, by: u64) { c.rank += by; c.at.0 += 1; if c.label is .None { c.label = .Some("r") } }
fn updates(mut seed: u64) -> str {
    let p = Page { title: "t", cards: [card(mut seed), card(mut seed), card(mut seed)] }
    let before = p.cards[0].clone()
    raise(mut p.cards[0], roll(mut seed, 5))
    for c in mut p.cards { if c.suit == .Clubs { c.suit = .Stars } else { c.at.1 = .Clubs } }
    p.open = .Some(p.cards[1].clone())
    let was = std.mem.take(mut p.open)
    if was is .Some(c) { let d = c.clone(); d.rank = 77; p.open = .Some(d) }
    p.state = if roll(mut seed, 2) == 0 { .Hearts } else { p.state }
    let other = Card { rank: 5, ..p.cards[2].clone() }
    "$before \${p.cards[0]} \${p.cards[1]} \${p.open} \${p.state} $other \${p.title}"
}
struct Tree { value: Suit, left: Option<std.Box<Tree>> = .None, right: Option<std.Box<Tree>> = .None }
fn grown(mut seed: u64, deep: u64) -> Tree {
    let t = Tree { value: suit(mut seed) }
    if deep > 0 && roll(mut seed, 3) > 0 { t.left = .Some(std.Box.new(grown(mut seed, deep - 1))) }
    if deep > 0 && roll(mut seed, 3) > 0 { t.right = .Some(std.Box.new(grown(mut seed, deep - 1))) }
    t
}
fn told(t: Tree) -> str { "(\${if t.left is .Some(l) { told(l.view()) } else { "-" }}\${t.value}\${if t.right is .Some(r) { told(r.view()) } else { "-" }})" }
fn nested(mut seed: u64) -> str { told(grown(mut seed, 3)) }
struct Missing { what: Suit, tries: u64 }
struct Broken { shape: Shape }
fn find(all: [Card], what: Suit) -> u64 fails { Missing } { for i in 0..all.len() { if all[i].suit == what { return i } }; fail Missing { what, tries: all.len() } }
fn checked_area(s: Shape, all: [Card]) -> u64 fails { Missing, Broken } { if s is .Gap { fail Broken { shape: .Group([s.clone()]) } }; find(all, .Clubs)? + area(s) }
fn failing(mut seed: u64) -> str {
    let all = [card(mut seed) for _ in 0..3]
    let out = "\${find(all, .Hearts) ?? 9} "
    for _ in 0..4 {
        out.push(try { "\${checked_area(shape(mut seed, 1), all)?} " } catch { Missing { what, tries } => "no $what in $tries ", Broken { shape } => "broken $shape " })
    }
    out
}
fn change(mut c: Card, f: |mut Card| -> ()) { f(mut c) }
fn lent(mut seed: u64) -> str {
    let c = card(mut seed)
    let list: Vec<Card> = [c.clone(), c.clone()]
    let by = roll(mut seed, 4)
    change(mut list[1]) { mut x => x.rank += by; x.suit = .Clubs }
    let best = [(x.rank, x.suit) for x in list]
    "$c \${list[0]} \${list[1]} \${best.len()} \${best[1].0}\${best[1].1}"
}
const ORDER: [Suit; 3] = [.Stars, .Clubs, .Hearts]
@derive(Eq, Show) struct Stamp { suit: Suit, rank: u64, by: Option<Suit> = .None }
const START: Stamp = Stamp { suit: .Spades, rank: 1 }
fn tables(mut seed: u64) -> str {
    let s = suit(mut seed)
    let at = for i in 0..ORDER.len() { if ORDER[i] == s { break i } } else { 9 }
    "$at \${START} \${START.suit == s} \${ORDER.any({ x => x == s })} \${match s { .Clubs => "c", .Hearts => "h", .Spades => "s", .Stars => "*" }}"
}
struct Pair<A, B> { first: A, second: B }
fn swapped<A, B>(move p: Pair<A, B>) -> Pair<B, A> { let Pair { first, second } = move p; Pair { first: second, second: first } }
fn largest<T: Ord + Clone>(all: [T]) -> Option<T> { let best: Option<T> = .None; for x in all { if best is .Some(b) && b >= x { continue }; best = .Some(x.clone()) }; best }
fn generic(mut seed: u64) -> str {
    let p = swapped(Pair { first: suit(mut seed), second: card(mut seed) })
    "\${p.first} \${p.second} \${largest([suit(mut seed), suit(mut seed)])} \${largest([shape(mut seed, 1), shape(mut seed, 1)])} \${largest([p.first.clone(), card(mut seed)])}"
}
pub fn answer(question: str) -> str {
    let seed = seed_of(question)
    ${names.map((name) => `if question.starts_with("${name} ") { return ${name}(mut seed) }`).join('\n    ')}
    "?"
}`;
  // As a page is built: only the function that it starts with can be called.
  const { checked, fast, text } = await build(source, [], {
    entry: 'demo.answer',
  });
  const questions = names.flatMap((name) =>
    Array.from({ length: 60 }, (_, i) => `${name} ${SEED + i * 7919 + 1}`)
  );
  const answers = native(source)(questions);
  questions.forEach((question, i) => {
    assert.equal(checked.answer(question), answers[i], `checked: ${question}`);
    assert.equal(fast.answer(question), answers[i], `fast: ${question}`);
  });
  // None of the names is left, and each variant is its place in the list.
  for (const name of ['.suit', '.rank', '.bold', 'since:', '"Clubs"', '"Busy"'])
    assert.ok(!text.includes(name), `${name}\n${text}`);
});

test('what JavaScript can see keeps its names', async () => {
  const { text, types, fast, folder } = await build(
    `
/// What a caller gives and gets, with all that is in it.
pub struct Order { item: Item, notes: Vec<Note>, by: (str, Who) }
pub struct Item { title: str, size: Size }
pub enum Size { Small, Large { meters: u64 } }
pub struct Note { words: str }
pub struct Who { handle: str }
pub struct TooMuch { limit: u64 }
/// Only the code here has these.
priv struct Plan { steps: Vec<Step>, total: u64 }
priv enum Step { Pack, Send { after: u64 }, Call(str) }
/// Given to a library, and read from one.
priv struct Query { words: str, most: u64 }
priv struct Answer { count: u64 }
/// Put in an object that only passes them on.
priv struct Kept { seen: u64, title: str }
priv struct Loose { label: str }

priv fn plan_of(o: Order) -> Plan {
    let steps: Vec<Step> = [.Pack, .Call(o.by.1.handle.clone())]
    if o.item.size is .Large { meters } { steps.push(.Send { after: meters }) }
    Plan { total: steps.len(), steps }
}
priv fn told(p: Plan) -> str { std.text.join([match s { .Pack => "pack", .Send { after } => "send $after", .Call(who) => "call $who" } for s in p.steps], ", ") }
pub fn run(o: Order, f: js.Fn<fn(Note) -> ()>) -> str fails { TooMuch } {
    let p = plan_of(o)
    if p.total > 2 && o.notes.len() > 1 { fail TooMuch { limit: p.total } }
    for n in o.notes { f.send(n.clone()) }
    told(p)
}
priv fn ask(q: Query) -> Answer { js.expr("((q) => ({ count: q.words.length * q.most }))(#0)") }
pub fn asked(words: str) -> u64 { ask(Query { words: words.clone(), most: 3 }).count }
pub fn kept(title: str) -> str {
    let r = js.Ref.of(Kept { seen: 1, title: title.clone() })
    r.use { mut k => k.seen += 2 }
    r.use { mut k => "\${k.title} \${k.seen}" }
}
pub fn loose(label: str) -> str { js.Value.of(Loose { label: label.clone() }).get("label").to<str>() }
/// JavaScript gives an object that does this.
pub service Seals { fn look(s: Seal) -> Verdict }
pub struct Seal { key: Key, at: u64 }
pub struct Key { bits: Vec<u32> }
pub struct Verdict { fine: bool, why: Option<str> = .None }
priv fn look_at(n: u64) -> Verdict needs { Seals } { Seals.look(Seal { key: Key { bits: [7] }, at: n }) }
pub fn sealed(n: u64) -> str needs { Seals } { let v = look_at(n); "\${v.fine} \${v.why ?? "-"}" }
/// The same for a service of another package.
pub fn stamped(shade: str) -> str needs { stamps.Press } {
    try { stamps.Press.stamp(stamps.Ink { shade: shade.clone(), layers: [stamps.Layer { depth: 3 }] })?.print } catch { stamps.Dry { since } => "dry since $since" }
}
`,
    [],
    {
      packages: {
        stamps: {
          isUsed: true,
          code: `
pub service Press { fn stamp(i: Ink) -> Mark fails { Dry } }
pub struct Ink { pub shade: str, pub layers: Vec<Layer> }
pub struct Layer { pub depth: u64 }
pub struct Mark { pub print: str }
pub struct Dry { pub since: u64 }
`,
        },
      },
    }
  );
  const order = {
    item: { title: 't', size: { $: 'Large', meters: 4 } },
    notes: [{ words: 'n' }],
    by: ['b', { handle: 'h' }],
  };
  const heard = [];
  assert.equal(
    fast.run(order, (note) => heard.push(note)),
    'pack, call h, send 4'
  );
  assert.deepEqual(heard, [{ words: 'n' }]);
  assert.throws(
    () =>
      fast.run({ ...order, notes: [{ words: '' }, { words: '' }] }, () => 0),
    (error) => error.value.limit === 3
  );
  assert.equal(fast.asked('abc'), 9);
  assert.equal(fast.kept('k'), 'k 3');
  assert.equal(fast.loose('l'), 'l');
  const seals = {
    look: ({ key, at }) => ({ fine: key.bits[0] === 7, why: `at ${at}` }),
  };
  assert.equal(fast.sealed(4, seals), 'true at 4');
  const { BloodError } = await import(`${folder}/blood-runtime.js`);
  const press = {
    stamp({ shade, layers }) {
      if (shade === 'none') throw new BloodError('stamps.Dry', { since: 5 });
      return { print: `${shade} ${layers[0].depth}` };
    },
  };
  assert.equal(fast.stamped('red', press), 'red 3');
  assert.equal(fast.stamped('none', press), 'dry since 5');
  for (const name of ['.meters', '.handle', 'most:', '.count', '{ label }'])
    assert.ok(text.includes(name), `${name}\n${text}`);
  for (const name of ['.steps', '.after', '"Pack"', '.seen', '.total'])
    assert.ok(!text.includes(name), `${name}\n${text}`);
  // TypeScript says so too, instead of names that aren't there.
  assert.match(types, /export type Item = \{\n  title: string;/);
});

test('a type with short names says in TypeScript how to use it', async () => {
  const { folder } = await build(
    `pub fn label(title: str) -> str { parts.titled(parts.Part { title: title.clone(), size: 2 }) }`,
    [],
    {
      packages: {
        parts: {
          isUsed: true,
          code: `
/// One of several.
pub struct Part { pub title: str, pub size: u64 }
pub fn titled(p: Part) -> str { "\${p.title} \${p.size}" }`,
        },
      },
    }
  );
  assert.match(
    readFileSync(join(folder, 'parts.d.ts'), 'utf8'),
    /One of several\.\n \*\n \* Only this build knows what is in one\. Build `parts` by itself to make or to read one\.\n/
  );
});
