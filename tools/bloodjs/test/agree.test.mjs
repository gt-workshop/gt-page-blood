// Small programs that do the same in an app, in a checked build and in a fast one: with maps, lists, orders and numbers,
// which each of the three keeps in its own way.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from './build.mjs';
import { native } from './native.mjs';
import { seedOr } from './seeds.mts';

/** Asks all three builds of a program with `answer(question: str) -> str`. */
async function agree(source, questions) {
  const { checked, fast, ...rest } = await build(source);
  const answers = native(source)(questions);
  questions.forEach((question, i) => {
    assert.equal(checked.answer(question), answers[i], `checked: ${question}`);
    assert.equal(fast.answer(question), answers[i], `fast: ${question}`);
  });
  return { checked, fast, ...rest, answers };
}
const SEED = seedOr(1);
/** The name of each function with many seeds. */
const often = (names, times = 40) =>
  names.flatMap((name) =>
    Array.from({ length: times }, (_, i) => `${name} ${SEED + i * 7919 + 1}`)
  );
const random = `
fn roll(mut seed: u64, n: u64) -> u64 { seed = (seed * 48271) % 2147483647; (seed / 7) % n }
fn word(mut seed: u64) -> str { let words = ["a", "b", "é", "ab", "", "😀", "ba", "z"]; words[roll(mut seed, 8)].clone() }
// The length of a text is another number in a browser.
fn is_long(w: str) -> bool { w == "ab" || w == "ba" }
fn seed_of(question: str) -> u64 { std.text.parse_u64(question[(std.text.find(question, " ") ?? 0) + 1..question.len()]) ?? 1 }
`;

test('maps and sets keep what they hold, and its order', async () => {
  const names =
    'own walked table shifted points folded counted absent sets ordered kept nested'.split(
      ' '
    );
  const { text } = await agree(
    `${random}
@derive(Copy, Eq, Hash, Show) pub struct Point { x: u32, y: u32 }
// Maps of one type are all kept in one way, so the functions below use different numbers. Keys that are the same in any case.
struct Folded { text: str }
impl std.Eq for Folded { fn eq(a: Folded, b: Folded) -> bool { a.text.lower() == b.text.lower() } }
impl std.Hash for Folded { fn hash(x: Folded) -> u64 { x.text.lower().hash() } }
fn own(mut seed: u64) -> str {
    let (m, out): (Map<str, u64>, str) = (Map.new(), "")
    for i in 0..30 {
        let key = word(mut seed)
        match roll(mut seed, 6) {
            0 | 1 => m.insert(key, i)
            2 => out.push("\${m.remove(key) ?? 99} ")
            3 => out.push("\${m.lookup(key) ?? 77} \${m.contains(key)} ")
            4 => { let had = m.modify(key) { mut v => v += 100 }; out.push("$had \${m.get(key) ?? 55} ") }
            _ => { let _ = m.update_or_insert(key, { => 5 }) { mut v => v *= 2 } }
        }
        out.push("\${m.len()} ")
    }
    out
}
fn walked(mut seed: u64) -> str {
    let (m, out): (Map<str, u32>, str) = (Map.with_capacity(4), "")
    for i: u32 in 0..20 { m.insert(word(mut seed), i) }
    for (k, v) in m.entries() { out.push("$k=$v ") }
    for k in m.keys_view() { out.push("$k ") }
    for v in m.values_view() { out.push("$v ") }
    m.for_each { k, v => out.push("$k:$v ") }
    m.for_each_mut { k, mut v => if is_long(k) { v = 0 } }
    m.retain { k, v => v != 0 || k == "ab" }
    out.push("\${m.len()} \${std.text.join(m.keys(), "|")}")
    out
}
fn table(mut seed: u64) -> str {
    let (m, out): (Map<str, i64>, str) = (Map.new(), "")
    for i: i64 in 0..30 {
        let key = word(mut seed)
        if roll(mut seed, 3) == 0 { out.push("\${m.remove(key) ?? 99} ") } else { m.insert(key, i) }
        for (k, v) in m.entries() { out.push("$k$v ") }
    }
    { let all = m.values_view_mut(); for v in mut all { v += 1 } }
    for v in m.values_view() { out.push("$v ") }
    out
}
fn shifted(mut seed: u64) -> str {
    let (m, out): (Map<str, i32>, str) = (Map.new(), "")
    for i: i32 in 0..30 {
        let key = word(mut seed)
        if roll(mut seed, 3) == 0 { out.push("\${m.shift_remove(key) ?? 99} ") } else { m.insert(key, i) }
        for (k, v) in m.entries() { out.push("$k$v ") }
    }
    out
}
fn points(mut seed: u64) -> str {
    let (m, out): (Map<Point, str>, str) = (Map.new(), "")
    for _ in 0..20 {
        let p = Point { x: roll(mut seed, 3).to_u32(), y: roll(mut seed, 2).to_u32() }
        if roll(mut seed, 4) == 0 { out.push(m.remove(p) ?? "none") } else { m.insert(p, word(mut seed)) }
        out.push(" \${m.contains(Point { x: 1, y: 1 })} ")
    }
    for (p, w) in m.entries() { out.push("\${p.x},\${p.y}=$w ") }
    out
}
fn folded(mut seed: u64) -> str {
    let m: Map<Folded, u64> = Map.new()
    for i in 0..12 { let w = word(mut seed); m.insert(Folded { text: if roll(mut seed, 2) == 0 { w.upper() } else { w } }, i) }
    let out = "\${m.len()} "
    for k in m.keys_view() { out.push("\${k.text} ") }
    for v in m.values_view() { out.push("$v ") }
    out
}
fn count_all<K: std.Eq + std.Hash>(move xs: Vec<K>) -> Map<K, u16> {
    let m: Map<K, u16> = Map.new()
    for x in move xs { let _ = m.update_or_insert(x, { => 1 }) { mut n => n += 1 } }
    m
}
fn counted(mut seed: u64) -> str {
    let words = count_all([word(mut seed) for _ in 0..9])
    let places = count_all([Point { x: roll(mut seed, 2).to_u32(), y: 0 } for _ in 0..5])
    let out = ""
    for (k, n) in words.entries() { out.push("$k$n ") }
    for (k, n) in places.entries() { out.push("\${k.x}:$n ") }
    out
}
fn absent(mut seed: u64) -> str {
    let (m, out): (Map<str, Option<u64>>, str) = (Map.new(), "")
    for i in 0..20 {
        let key = word(mut seed)
        match roll(mut seed, 4) {
            0 => m.insert(key.clone(), .None)
            1 => m.insert(key.clone(), .Some(i))
            2 => out.push(match m.remove(key) { .None => "nothing ", .Some(.None) => "none ", .Some(.Some(x)) => "$x " })
            _ => out.push(match m.lookup(key) { .None => "nothing ", .Some(.None) => "none ", .Some(.Some(x)) => "$x " })
        }
        out.push("\${m.contains(key)} ")
    }
    out
}
fn sets(mut seed: u64) -> str {
    let (a, b, out): (Set<str>, Set<u64>, str) = (Set.new(), Set.new(), "")
    for _ in 0..20 {
        let key = word(mut seed)
        out.push("\${if roll(mut seed, 3) == 0 { a.remove(key) } else { a.insert(key) }} ")
        out.push("\${b.insert(roll(mut seed, 9))} \${a.len()} ")
    }
    for x in b.items_view() { out.push("$x ") }
    b.retain { x => x % 2 == 0 }
    for x in b.items() { out.push("$x ") }
    let more: Set<u64> = Set.new()
    for i in 0..4 { let _ = more.insert(i) }
    for x in b.union(more).items_view() { out.push("$x ") }
    out
}
fn ordered(mut seed: u64) -> str {
    let (m, out): (std.OrderedMap<str, u64>, str) = (std.OrderedMap.new(), "")
    for i in 0..20 {
        let key = word(mut seed)
        if roll(mut seed, 3) == 0 { out.push("\${m.remove(key) ?? 99} ") } else { m.insert(key, i) }
    }
    for (k, v) in m.entries() { out.push("$k$v ") }
    out
}
struct Held { names: Map<str, u8> = Map.new(), other: Map<str, u8> = Map.new() }
fn kept(mut seed: u64) -> str {
    let (held, out) = (Held {}, "")
    for i: u8 in 0..12 {
        let key = word(mut seed)
        if i == 6 { held.other = std.mem.take(mut held.names) }
        held.names.insert(key.clone(), i)
        out.push("\${held.other.remove(key) ?? 99} \${held.names.len()} ")
    }
    for k in held.names.keys_view() { out.push("$k ") }
    out
}
fn nested(mut seed: u64) -> str {
    let (m, out): (Map<str, Vec<u64>>, str) = (Map.new(), "")
    for i in 0..15 { let key = word(mut seed); m.push_entry(key.clone(), i); let _ = m.modify(key) { mut v => v.push(7) } }
    let deep: Map<u64, Map<str, i16>> = Map.new()
    for i: i16 in 0..8 { let _ = deep.update_or_insert(roll(mut seed, 3), { => Map.new() }) { mut inner => inner.insert("k$i", i) } }
    for (k, v) in m.entries() { out.push("$k\${v.len()}\${v[0]} ") }
    for (k, v) in deep.entries() { out.push("$k\${std.text.join(v.keys(), ",")} ") }
    out
}
pub fn answer(question: str) -> str {
    let seed = seed_of(question)
    ${names.map((name) => `if question.starts_with("${name} ") { return ${name}(mut seed) }`).join('\n    ')}
    "?"
}`,
    often(names)
  );
  // Only one that is removed from and walked has a table of its own, and keys that JavaScript tells apart otherwise.
  const maps = (name) =>
    text
      .slice(text.indexOf(`function ${name}(seed) {`))
      .match(/new (.*?)\(/)[1];
  assert.deepEqual(['own', 'walked', 'shifted', 'absent', 'nested'].map(maps), [
    'Map',
    'Map',
    'Map',
    'Map',
    'Map',
  ]);
  assert.deepEqual(['table', 'points', 'folded'].map(maps), [
    '$.BloodMap',
    '$.BloodMap',
    '$.BloodMap',
  ]);
});

test('lists and orders', async () => {
  const names =
    'ends finds sorts orders structs texts absent taken lent loops halves'.split(
      ' '
    );
  await agree(
    `${random}
@derive(Copy, Eq, Ord, Show) pub enum Rank { Low, Middle(u32), High }
@derive(Eq, Ord) pub struct Entry { rank: Rank, name: str, at: Option<u32> = .None }
fn rank(mut seed: u64) -> Rank { match roll(mut seed, 3) { 0 => .Low, 1 => .Middle(roll(mut seed, 3).to_u32()), _ => .High } }
fn entry(mut seed: u64) -> Entry { Entry { rank: rank(mut seed), name: word(mut seed), at: if roll(mut seed, 2) == 0 { .None } else { .Some(roll(mut seed, 3).to_u32()) } } }
fn say(o: std.Ordering) -> str { match o { .Less => "<", .Equal => "=", .Greater => ">" } }
fn maybe(x: Option<u64>) -> str { if x is .Some(v) { "$v " } else { "- " } }
fn ends(mut seed: u64) -> str {
    let (xs, out): (Vec<u64>, str) = ([], "")
    for i in 0..25 {
        match roll(mut seed, 7) {
            0 | 1 | 2 => xs.push(i)
            3 => out.push(maybe(xs.try_pop()))
            4 => if xs.len() > 0 { out.push("\${xs[0]} \${xs[xs.len() - 1]} ") }
            5 => out.push(maybe(xs.get_cloned(roll(mut seed, 6))))
            _ => { let at = roll(mut seed, 6); out.push(if xs.get_view(at) is .Some(v) { "$v " } else { "- " }); out.push(maybe(xs.try_remove(at))) }
        }
        out.push("\${xs.len()} \${xs.pop() ?? 50} ")
    }
    out
}
fn finds(mut seed: u64) -> str {
    let xs = [roll(mut seed, 9) for _ in 0..8]
    let ys = [word(mut seed) for _ in 0..8]
    let zs: Vec<f64> = [0.5, std.f64.NAN, 2.0]
    let out = "\${xs.contains(4)} \${ys.contains("ab")} \${zs.contains(2.0)} \${zs.contains(std.f64.NAN)} "
    out.push(maybe(xs.find({ x => x > 5 })))
    out.push("\${ys.find({ y => is_long(y) }) ?? "none"} \${xs.find_index({ x => x > 5 }) ?? 99} \${xs.index_of(3) ?? 99} ")
    for x in xs.filter({ x => x % 2 == 0 }) { out.push("$x,") }
    for y in ys.filter({ y => !y.is_empty() }) { out.push("$y,") }
    out
}
fn sorts(mut seed: u64) -> str {
    let xs = [roll(mut seed, 100) for _ in 0..8]
    let ys = [word(mut seed) for _ in 0..8]
    let zs = [roll(mut seed, 9).to_i64() - 4 for _ in 0..8]
    let fs = [roll(mut seed, 9).to_f64() / 2.0 - 2.0 for _ in 0..8]
    let es = [entry(mut seed) for _ in 0..8]
    let out = ""
    let ds = xs.clone()
    ds.sort_by { a, b => b.cmp(a) }
    let ks = ys.clone()
    ks.sort_by_key { y => !is_long(y) }
    xs.sort(); ys.sort(); zs.sort(); es.sort()
    fs.sort()
    for x in xs { out.push("$x ") }
    for x in ds { out.push("$x ") }
    for y in ys { out.push("$y ") }
    for k in ks { out.push("$k ") }
    for z in zs { out.push("$z ") }
    for f in fs { out.push("$f ") }
    for e in es { out.push("\${e.name}\${e.at ?? 9} ") }
    es.sort_by { a, b => b.rank.cmp(a.rank).then(a.name.cmp(b.name)).then_with({ => b.at.cmp(a.at) }) }
    for e in es { out.push("\${e.name}\${e.at ?? 9} ") }
    out
}
fn orders(mut seed: u64) -> str {
    let (a, b) = (roll(mut seed, 4), roll(mut seed, 4))
    let (x, y) = (a.to_i64() - 2, b.to_i64() - 2)
    let out = "\${say(a.cmp(b))}\${say(x.cmp(y))}\${say(a.cmp(b).reverse())}\${say((a == 1).cmp(b == 1))}"
    out.push(say(a.cmp(b).then(x.cmp(0)).then_with({ => b.cmp(1) })))
    out.push(" \${std.num.min(a, b)} \${std.num.max(a, b)} \${std.num.min(x, y)} \${std.num.clamp(x, -1, 1)}")
    out.push(" \${if a < b { a } else { b }} \${if a >= b { a } else { b }} \${if a > b { a - b } else { 0 }} \${if a <= b { 0 } else { a - b }}")
    let (w, v) = (word(mut seed), word(mut seed))
    out.push(" \${std.num.min(w.clone(), v.clone())} \${std.num.max(w, v)}")
    if a.cmp(b) is .Less { out.push(" less") }
    if a.cmp(b) == x.cmp(y) { out.push(" same") }
    out
}
fn structs(mut seed: u64) -> str {
    let (a, b) = (entry(mut seed), entry(mut seed))
    let (c, d) = (rank(mut seed), rank(mut seed))
    "\${say(a.cmp(b))}\${a == b}\${say(c.cmp(d))}\${c == d}\${c != d}\${say(a.at.cmp(b.at))}\${a.at == b.at} \${say([c, d].cmp([d, c]))}"
}
fn texts(mut seed: u64) -> str {
    let (a, b) = ("\${word(mut seed)}\${word(mut seed)}", "\${word(mut seed)}\${word(mut seed)}")
    "\${say(a.cmp(b))} \${say(std.text.cmp(b, a))} \${a < b} \${a == b} \${a >= b}"
}
fn absent(mut seed: u64) -> str {
    let xs: Vec<Option<u64>> = [if roll(mut seed, 3) == 0 { .None } else { .Some(roll(mut seed, 5)) } for _ in 0..7]
    let out = match xs.get_cloned(6) { .None => "nothing ", .Some(x) => maybe(x) }
    out.push(match xs.find({ x => x.is_none() }) { .None => "nothing ", .Some(x) => maybe(x) })
    out.push("\${xs.contains(.None)} ")
    xs.sort()
    for x in xs { out.push(maybe(x)) }
    for _ in 0..9 { out.push(match xs.try_pop() { .None => "nothing ", .Some(x) => maybe(x) }) }
    out
}
@derive(Copy) struct Cell { n: u64, on: bool = false }
struct Row { cells: Vec<Cell> = [], cell: Cell = Cell { n: 1 }, name: str = "", open: Option<u64> = .None, left: u64 = 3 }
fn taken(mut seed: u64) -> str {
    let rows: Vec<Row> = [Row { name: word(mut seed), open: .Some(i) } for i in 0..3]
    let out = ""
    for _ in 0..12 {
        let at = roll(mut seed, 3)
        match roll(mut seed, 7) {
            0 => out.push("\${std.mem.take(mut rows[at].name)}.")
            1 => out.push(maybe(std.mem.take(mut rows[at].open)))
            2 => out.push("\${std.mem.replace(mut rows[at].cell, Cell { n: 9 }).n} ")
            3 => { rows[at].cells.push(Cell { n: 4 }); let was = std.mem.take(mut rows[at].cells); was.push(Cell { n: 5 }); rows[at].cells = was }
            4 => out.push("\${std.mem.replace(mut rows[at].left, 8)} ")
            5 => { let was = std.mem.replace(mut rows[at], Row { name: "new" }); out.push("\${was.name}\${was.cells.len()} ") }
            _ => rows[at].open = .Some(at)
        }
    }
    for r in rows { out.push("\${r.name}|\${r.cells.len()}|\${r.cell.n}|\${r.left}|\${maybe(r.open)}") }
    out
}
fn grow(mut n: u64, by: u64) -> u64 { n += by; n }
fn turn(mut c: Cell) { c = Cell { n: c.n + 1, on: !c.on } }
fn cut(mut text: str) -> str { let was = std.mem.take(mut text); text = "cut"; was }
fn lent(mut seed: u64) -> str {
    let row = Row { name: word(mut seed), cells: [Cell { n: 1 }, Cell { n: 2 }] }
    let n = roll(mut seed, 5)
    let out = "\${grow(mut n, 2)} $n \${grow(mut row.left, n)} \${row.left} \${cut(mut row.name)} \${row.name} "
    turn(mut row.cell)
    turn(mut row.cells[1])
    std.mem.swap(mut row.cells[0], mut row.cell)
    for c in row.cells { out.push("\${c.n}\${c.on} ") }
    "$out\${row.cell.n}\${row.cell.on}"
}
fn loops(mut seed: u64) -> str {
    let (xs, rows, out): (Vec<u64>, Vec<Row>, str) = ([1, 2, 3], [Row {}, Row { name: "x" }], "")
    for x in mut xs { x += roll(mut seed, 5) }
    for r in mut rows { if roll(mut seed, 2) == 0 { r = Row { name: "fresh", left: 1 } }; r.left += 1; let _ = r.open.is_some() }
    for r in mut rows { let was = std.mem.take(mut r.name); r.name = "$was!" }
    let cells = [Cell { n: i } for i in 0..3]
    for c in mut cells { c.n += 1; if c.n == 2 { c = Cell { n: 20, on: true } } }
    for x in xs { out.push("$x ") }
    for r in rows { out.push("\${r.name}\${r.left} ") }
    for c in cells { out.push("\${c.n}\${c.on} ") }
    out
}
fn halves(mut seed: u64) -> str {
    let out = ""
    for _ in 0..6 {
        let x = (roll(mut seed, 4000000000).to_f64() - 2000000000.0) / 100000.0
        out.push("\${x.to_u64()} \${x.to_i64()} \${x.to_u32()} \${x.to_i32()} \${x.to_u16()} \${x.to_i16()} \${x.to_u8()} \${x.to_i8()} ")
    }
    for x in [std.f64.NAN, std.f64.INFINITY, std.f64.NEG_INFINITY, 0.0, -0.5, 255.5, 256.0, -129.0, 4294967296.0, -2147483649.0, 9007199254740991.0] {
        out.push("\${x.to_u32()} \${x.to_i32()} \${x.to_u16()} \${x.to_i16()} \${x.to_u8()} \${x.to_i8()} ")
        if x < 1e16 && x > -1e16 { out.push("\${x.to_u64()} \${x.to_i64()} ") }
    }
    out
}
pub fn answer(question: str) -> str {
    let seed = seed_of(question)
    ${names.map((name) => `if question.starts_with("${name} ") { return ${name}(mut seed) }`).join('\n    ')}
    "?"
}`,
    often(names, 60)
  );
});

test('a whole number stays the same when it becomes another kind of number', async () => {
  const names = ['zeros', 'shrunk', 'grown'];
  await agree(
    `${random}
fn near(mut seed: u64) -> i32 { roll(mut seed, 7).to_i32() - 3 }
fn far(mut seed: u64) -> i64 { roll(mut seed, 300000000).to_i64() * 8 - 1200000000 }
// JavaScript has a zero with a sign, which shows once it is a float.
fn zeros(mut seed: u64) -> str {
    let (a, b) = (near(mut seed), near(mut seed))
    let (c, d) = (a.to_i64() * 3000000000, b.to_i64())
    let all: Vec<f64> = [(a * b).to_f64(), (a % 3).to_f64(), (a / 4).to_f64(), (-(a - b)).to_f64()]
    for x in [c * d, c % 3, d / 4, -(c * d), -d] { all.push(x.to_f64()) }
    let out = ""
    for x in all { out.push("$x \${1.0 / x} ") }
    out
}
// One past 2^53 is a BigInt there, and its operators take no other numbers beside one.
fn shrunk(mut seed: u64) -> str {
    let x = far(mut seed) * far(mut seed)
    let (m, n) = (near(mut seed) * 700000000, near(mut seed) * 700000000)
    "$x \${x.to_i32()} \${x.to_u32()} \${x.to_i16()} \${x.to_u8()} \${x.to_f32()} \${m.checked_mul(n) ?? 7} \${m.saturating_mul(n)}"
}
fn grown(mut seed: u64) -> str {
    let x = far(mut seed) * 4294967296
    let y = near(mut seed).to_i64() << 52
    let out = "\${x.to_f64().to_i64() == x} $y \${y + 1 - 1 == y} "
    for f in [x.to_f64() / 3.0, 1e300, -1e300, std.f64.NAN, 9007199254740992.0, -0.3] { out.push("\${f.to_i64()} \${f.to_i64() / 1000} ") }
    out
}
pub fn answer(question: str) -> str {
    let seed = seed_of(question)
    ${names.map((name) => `if question.starts_with("${name} ") { return ${name}(mut seed) }`).join('\n    ')}
    "?"
}`,
    often(names)
  );
});

test('what finds nothing, with and without a catch', async () => {
  const names =
    'texts passed caught lists maps defaults digests dates longs'.split(' ');
  const { text } = await agree(
    `${random}
fn say(x: Result<str, str>) -> str { match x { .Ok(t) => "<$t>", .Err(e) => "!$e" } }
fn piece(mut seed: u64) -> str { "\${word(mut seed)}\${word(mut seed)}\${word(mut seed)}" }
fn wanted(mut seed: u64) -> str { let all = ["a", "b", "ab", "é", "zz"]; all[roll(mut seed, 5)].clone() }
// What is before and after a place, which is another number in a browser.
fn around(s: str, at: u64) -> str { "\${s[0..at]}|\${s[at..s.len()]}" }
fn texts(mut seed: u64) -> str {
    let (s, w) = (piece(mut seed), wanted(mut seed))
    let out = "\${around(s, std.text.find(s, w) ?? 0)} \${around(s, std.text.rfind(s, w) ?? s.len())} "
    let first = s.find(w) ?? { return "none" }
    out.push("\${around(s, s.find_from(w, first + w.len()) ?? first)} ")
    out.push("\${s.strip_prefix("a") ?? "-"} \${s.strip_suffix(w) ?? s} ")
    if (s.find("") ?? 9) == 0 { out.push("start ") }
    if (s.find_from("", s.len()) ?? 0) == s.len() { out.push("end ") }
    let halves = s.split_once(w) ?? { return out }
    let last = s.rsplit_once(w) ?? { return out }
    "$out\${halves.before}|\${halves.after} \${last.before}|\${last.after}"
}
fn place(s: str, w: str, mut tries: u64) -> u64 fails { std.NotFound } {
    let at = s.find(w)?
    tries += 1
    at
}
fn both(s: str, mut tries: u64) -> str fails { std.NotFound } {
    let a = place(s, "a", mut tries)?
    let b = s.find_from("b", a)?
    // Nobody reads what this finds, and it may still fail.
    let _ = s.find("z")?
    tries += 10
    s[a..b].clone()
}
fn passed(mut seed: u64) -> str {
    let (s, tries): (str, u64) = (piece(mut seed), 0)
    let got = both(s, mut tries) ?? "nothing"
    let n = std.text.parse_u64(["12", "x", "", "99999999999999999999"][roll(mut seed, 4)]) ?? 7
    "$got $tries $n"
}
fn caught(mut seed: u64) -> str {
    let (s, out) = (piece(mut seed), "")
    for w in ["a", "b", "é", "z"] {
        let at = s.find(w) catch { std.NotFound => { out.push("no $w "); continue } }
        out.push("\${around(s, at)} ")
        if at > 0 { break }
    }
    let cut = try { let a = s.find("a")?; let b = s.find_from("b", a)?; s[a..b].clone() } catch { std.NotFound => "neither" }
    "$out$cut"
}
struct Item { name: str, on: bool = false }
fn lists(mut seed: u64) -> str {
    let (xs, ys, out): (Vec<u64>, Vec<Item>, str) = ([1, 2, 3], [Item { name: "first" }], "")
    for i in 0..14 {
        let at = roll(mut seed, 5)
        match roll(mut seed, 8) {
            0 => xs.insert(at, i * 10) ?? ()
            1 => if (xs.insert(at, i) catch { std.NotFound => { out.push("full "); continue } }) == () { out.push("in ") }
            2 => out.push("\${xs.remove(at) ?? 77} ")
            3 => out.push("\${xs.pop() ?? 88} \${xs.get(at) ?? 99} ")
            4 => ys.insert(0, Item { name: "$i" }) ?? ()
            5 => { let was = ys.pop() ?? Item { name: "none" }; out.push("\${was.name} ") }
            6 => { let was = ys.remove(at) ?? { out.push("gone "); continue }; was.on = true; out.push("\${was.name}\${was.on} ") }
            _ => out.push("\${(ys.get_view(at) ?? { continue }).name} ")
        }
    }
    for x in xs { out.push("$x,") }
    for y in ys { out.push("\${y.name},") }
    "$out\${xs.find_index({ x => x > 9 }) ?? 9}\${xs.index_of(2) ?? 9}"
}
fn maps(mut seed: u64) -> str {
    let (m, held, maybe): (Map<str, u64>, Map<str, Vec<str>>, Map<str, Option<u64>>) = (Map.new(), Map.new(), Map.new())
    for i in 0..5 { let w = word(mut seed); m.insert(w.clone(), i); held.insert(w.clone(), [w.clone()]); maybe.insert(w, if i % 2 == 0 { .None } else { .Some(i) }) }
    let out = ""
    for w in ["a", "b", "ab", "q"] {
        out.push("\${m.get(w) ?? 50} \${(held.get(w) ?? []).len()} ")
        let x = maybe.get(w) ?? { out.push("absent "); continue }
        out.push(if x is .Some(n) { "$n " } else { "nothing " })
    }
    let list = held.get("a") ?? ["new"]
    list.push("more")
    "$out\${list.len()} \${(held.get("a") ?? []).len()}"
}
@derive(std.Default, Eq, Show) struct Totals { words: u64, names: Vec<str>, by: Map<str, u64>, last: Option<u64> }
struct Kept { totals: Totals = Totals { words: 1, names: ["x"], by: Map.new(), last: .Some(3) }, open: Option<str> = .Some("open") }
fn defaults(mut seed: u64) -> str {
    let (k, out) = (Kept {}, "")
    for i in 0..5 {
        if roll(mut seed, 2) == 0 { let was = std.mem.take(mut k.totals); out.push("\${was.words}\${was.names.len()}\${was.last ?? 0} ") }
        if roll(mut seed, 2) == 0 { out.push("\${k.open.take() ?? "shut"} "); } else { k.open = .Some("$i") }
        k.totals.words += i
        k.totals.names.push("$i")
    }
    "$out\${k.totals.words}\${k.totals.names.len()}\${k.totals.by.len()}\${k.totals.last ?? 0}\${k.open ?? "-"}\${std.num.clamp(k.totals.words, 2, 5)}"
}
fn digests(mut seed: u64) -> str {
    let text = ""
    for _ in 0..roll(mut seed, 90) { text.push(["a", "é", "xyz", " "][roll(mut seed, 4)]) }
    let bytes = std.bytes.of_str(text)
    let id = std.Uuid { hi: roll(mut seed, 2000000000) * 7919, lo: 0x8000000000000000 + roll(mut seed, 2000000000) }
    "\${std.enc.hex_32(std.crypto.sha256(bytes))} \${std.enc.hex_str(bytes)} \${id.text()}"
}
// A time in nanoseconds is more than a number of JavaScript's holds exactly.
fn longs(mut seed: u64) -> str {
    let start: i64 = 1767222000123456789
    let t = start + roll(mut seed, 4000000000).to_i64() * 1000000 + roll(mut seed, 999999).to_i64()
    let gone = t - start
    let moment = std.time.Timestamp { ns: t }
    let out = "$t $gone \${gone == t - start} \${moment.ns / 1_000_000} \${moment.ns % 86_400_000_000_000} \${(0 - t) / 1000} \${gone / 7} "
    let small = gone / 1_000_000_000
    for i: i64 in -2..3 { small += i * 2 }
    "$out\${gone * 3 - t} \${t > start} \${-small} \${t.to_f64() / 1000000.0 > 1e12} \${small * small * 1_000_003}"
}
fn plain(n: u8) -> u8 { n }
fn dates(mut seed: u64) -> str {
    let out = ""
    for _ in 0..8 {
        let d = std.time.civil_from_days(roll(mut seed, 2000000000).to_i64() % 1000000 - 700000)
        out.push("\${d.year}-\${plain(d.month)}-\${plain(d.day)} ")
    }
    out
}
pub fn answer(question: str) -> str {
    let seed = seed_of(question)
    ${names.map((name) => `if question.starts_with("${name} ") { return ${name}(mut seed) }`).join('\n    ')}
    "?"
}`,
    often(names)
  );
  // Nothing is thrown where the code right after the call says what to do.
  assert.match(text, /\$\.indexIn\(s, w\) \?\? 0/);
  const tries = (name) =>
    new RegExp(`function ${name}\\(seed\\) \\{[^]*?\n\\}\n`)
      .exec(text)[0]
      .split('try {').length - 1;
  for (const name of ['texts', 'caught', 'lists'])
    assert.equal(tries(name), 0, name);
  // A map that holds options can have a key with nothing.
  assert.equal(tries('maps'), 1);
});

test('what is lent, moves on, or is left by a failure', async () => {
  const names =
    'listed told counted found reached left left_by_loop places blocks before parts put_in pushed unread once once_or'.split(
      ' '
    );
  await agree(
    `${random}
@derive(Eq, Show) struct Bag { n: u64 = 0, name: str = "", items: Vec<u64> = [] }
@derive(Copy, Eq, Show) struct Spot { x: u64, y: u64 }
struct Odd { n: u64 }
fn some(mut seed: u64) -> Vec<u64> { let xs: Vec<u64> = []; for _ in 0..12 { xs.push(roll(mut seed, 6)) }; xs }
fn must(n: u64) -> u64 fails { Odd } { if n % 3 == 0 { fail Odd { n } }; n }
fn until(n: u64, stop: |u64| -> bool) -> u64 { for i in 0..n { if stop(i) { return i } }; n }
fn note(mut seen: Vec<u64>, x: u64) -> u64 { seen.push(x); if seen.len() > 5 { seen.clear() }; seen.len() }
fn tell(mut bag: Bag, x: u64) -> u64 { bag.n += x; if bag.n > 20 { bag.n = 0 }; bag.n }
fn count(mut n: u64, x: u64) -> u64 { n += x; if n > 20 { n = 0 }; n }
fn shift(mut p: Spot, by: u64) -> u64 { p.x += by; p.x }
fn first(mut seen: Set<u64>, x: u64) -> bool { if seen.len() > 5 { seen.clear() }; seen.insert(x) }

// What a loop lends is one thing in all of its rounds.
fn listed(mut seed: u64) -> str { let xs = some(mut seed); let seen: Vec<u64> = []; let out = ""; for x in xs { out.push("\${note(mut seen, x)} ") }; out }
fn told(mut seed: u64) -> str { let xs = some(mut seed); let bag = Bag {}; let out = ""; for x in xs { out.push("\${tell(mut bag, x)} ") }; out }
fn counted(mut seed: u64) -> str { let xs = some(mut seed); let n: u64 = 0; let out = ""; for x in xs { out.push("\${count(mut n, x)} ") }; out }
fn found(mut seed: u64) -> str { let xs = some(mut seed); let seen: Set<u64> = Set.new(); "\${[x for x in xs if first(mut seen, x)]}" }
fn reached(mut seed: u64) -> str { let xs = some(mut seed); let seen: Vec<u64> = []; for x in xs { if note(mut seen, x) > 4 { return "$x" } }; "none" }

// What was written before a failure is there after it.
fn left(mut seed: u64) -> str {
    let out = ""
    let a = roll(mut seed, 9)
    let b: u64 = try {
        out.push("\${must(a)?} ")
        a
    } catch { Odd { n } => n + 100 }
    "$out$b"
}
fn left_by_loop(mut seed: u64) -> str {
    let out = "start "
    for _ in 0..9 {
        let b = must(roll(mut seed, 9)) catch { Odd { .. } => break }
        out.push("$b ")
    }
    out
}

// A block changes the item of the loop around it, whether that is a number, a small struct or one with a list.
fn places(mut seed: u64) -> str {
    let xs = some(mut seed)
    let spots = [Spot { x, y: 1 } for x in xs]
    for x in mut xs { let _ = until(4) { i => x += i; x > 5 } }
    for spot in mut spots { let _ = until(4) { i => shift(mut spot, i) > 5 } }
    "$xs $spots"
}
fn blocks(mut seed: u64) -> str {
    let bags = [Bag { n: x } for x in some(mut seed)]
    for bag in mut bags { let _ = until(4) { i => bag.items.push(i); tell(mut bag, i) > 5 } }
    for bag in mut bags { let n = until(4) { i => bag.items.len() < i }; bag.name.push("$n") }
    "$bags"
}

// What was read before a value moved on doesn't see what its new owner does.
fn before(mut seed: u64) -> str { let bag = Bag { n: roll(mut seed, 9), name: word(mut seed) }; let n = bag.n; let next: Bag = bag; next.n = 77; "$n $next" }
fn parts(mut seed: u64) -> str { let bag = Bag { items: some(mut seed) }; let n = bag.items[0]; let items: Vec<u64> = bag.items; items[0] = 77; "$n $items" }
fn put_in(mut seed: u64) -> str { let xs = some(mut seed); let n = xs[0]; let bag = Bag { items: xs }; bag.items[0] = 77; "$n $bag" }
fn pushed(mut seed: u64) -> str { let xs = some(mut seed); let n = xs.len(); let all: Vec<Vec<u64>> = []; all.push(xs); all[0].push(77); "$n $all" }

// What is made, changed once and never read.
fn unread(mut seed: u64) -> str {
    let n = roll(mut seed, 9)
    for i in 0..2 { let bag = Bag { n }; bag.name = "$i" }
    let bag = Bag { n }
    bag.items = some(mut seed)
    "$n $seed"
}

// A loop that always leaves in its first round, and more to do after it.
fn once(mut seed: u64) -> str {
    let out = ""
    for x in some(mut seed) {
        let n = x
        while n < 2 { n += 1; if true { return "\${out}left at $x" } }
        if roll(mut seed, 4) == 0 { break }
        out.push("$x ")
    }
    "\${out}end"
}
fn once_or(mut seed: u64) -> str {
    let out = ""
    for x in some(mut seed) { let n = x; while n < 2 && x == 1 { n += 1; if true { return "\${out}left at $n" } } }
    for x in some(mut seed) { while true { if x > 3 { break }; if true { return "$out$x" } }; out.push("$x ") }
    "\${out}end"
}
pub fn answer(question: str) -> str {
    let seed = seed_of(question)
    match question[0..std.text.find(question, " ") ?? 0] {
        ${names.map((name) => `"${name}" => ${name}(mut seed)`).join('\n        ')}
        _ => "?"
    }
}`,
    often(names)
  );
});
