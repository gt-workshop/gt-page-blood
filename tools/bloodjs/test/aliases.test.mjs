// What has two names: a clone and its original, or a value and what looks at it. Whatever changes under one name never
// shows in what was cloned or read before under the other, however late the code that is printed reads it.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from './build.mjs';
import { native } from './native.mjs';
import { WORKSHOP } from './programs.mjs';
import { seedOr } from './seeds.mts';

const SEED = seedOr(1);

/** Asks all three builds what each function says for some seeds. */
async function agree(source) {
  const names = [...source.matchAll(/^fn (\w+)\(mut seed: u64\) -> str/gm)].map(
    ([, name]) => name
  );
  const program = `${WORKSHOP}
fn bag(mut seed: u64) -> Bag { bagged(roll(mut seed, 50), "b") }
${source}
pub fn answer(question: str) -> str {
    let space = std.text.find(question, " ") ?? 0
    let seed = std.text.parse_u64(question[space + 1..question.len()]) ?? 1
    match question[0..space] {
        ${names.map((name) => `"${name}" => ${name}(mut seed)`).join('\n        ')}
        _ => "?"
    }
}`;
  const questions = names.flatMap((name) =>
    Array.from({ length: 20 }, (_, i) => `${name} ${SEED + i * 7919 + 1}`)
  );
  const { checked, fast } = await build(program);
  const answers = native(program)(questions);
  questions.forEach((question, i) => {
    assert.equal(checked.answer(question), answers[i], `checked: ${question}`);
    assert.equal(fast.answer(question), answers[i], `fast: ${question}`);
  });
}

test('a clone stays as it is when its original goes on under another name', () =>
  agree(`
enum Held { Full(Bag), Two { a: Bag, b: Bag }, Empty }
fn renamed(mut seed: u64) -> str { let a = bag(mut seed); let b = a.clone(); let c: Bag = a; c.n = 500; c.items.push(7); "$b $c" }
fn lent(mut seed: u64) -> str { let a = bag(mut seed); let b = a.clone(); let c: Bag = a; let _ = alter(mut c, 3); "$b $c" }
fn filled(mut seed: u64) -> str { let a = bag(mut seed); let all = Vec.filled(3, a.clone()); let c: Bag = a; c.n = 500; "$all $c" }
fn viewed(mut seed: u64) -> str { let a = bag(mut seed); let w: view Bag = a; let b = w.to_owned(); let c: Bag = a; c.n = 500; "$b $c" }
fn chosen(mut seed: u64) -> str { let a = bag(mut seed); let b = a.clone(); let c: Bag = if b.n > 20 { a } else { Bag { n: 1 } }; c.n = 500; "$b $c" }
fn paired(mut seed: u64) -> str { let a = bag(mut seed); let b = a.clone(); let (c, n): (Bag, u64) = (a, 1); c.n = 500; "$b $c $n" }
fn assigned(mut seed: u64) -> str { let a = bag(mut seed); let b = a.clone(); let c = Bag { n: 1 }; out_of(mut c); c = a; c.n = 500; "$b $c" }
fn out_of(mut b: Bag) { b.items.push(3) }
fn part_of(mut seed: u64) -> str { let a = bag(mut seed); let b = a.clone(); let s = Shop { main: a }; s.main.n = 500; "$b $s" }
fn listed(mut seed: u64) -> str {
    let (a, out) = (bag(mut seed), "")
    let b = a.clone()
    let all: Vec<Bag> = [a]
    for c in move all { c.n = 500; out.push("$c ") }
    "$out$b"
}
fn in_block(mut seed: u64) -> str {
    let (a, all): (Bag, Vec<Bag>) = (bag(mut seed), [])
    each(made(3)) { _ => all.push(a.clone()) }
    let c: Bag = a
    c.n = 500
    "$all $c"
}
fn in_rounds(mut seed: u64) -> str {
    let (a, all): (Bag, Vec<Bag>) = (bag(mut seed), [])
    for _ in 0..3 { all.push(a.clone()) }
    let c: Bag = a
    for _ in 0..3 { c.n += 1; all.push(c.clone()) }
    "$all $c"
}
fn opened(mut seed: u64) -> str {
    let o: Option<Bag> = .Some(bag(mut seed))
    let p = o.clone()
    let .Some(c) = move o else { return "nothing" }
    c.n = 500
    "$p $c"
}
fn matched(mut seed: u64) -> str {
    let o: Option<Bag> = .Some(bag(mut seed))
    let p = o.clone()
    match move o { .Some(c) => { c.n = 500; "$p $c" }, .None => "nothing" }
}
fn instead(mut seed: u64) -> str {
    let o: Option<Bag> = .Some(bag(mut seed))
    let n = if o is .Some(b) { b.n } else { 0 }
    let p = o.clone()
    let c: Bag = (move o) ?? Bag {}
    c.n = 500
    "$n $p $c"
}
fn variants(mut seed: u64) -> str {
    let k: Held = match roll(mut seed, 3) { 0 => .Empty, 1 => .Full(bag(mut seed)), _ => .Two { a: bag(mut seed), b: bag(mut seed) } }
    let j = k.clone()
    let out = ""
    match move k { .Full(b) => { b.n = 500; out.push("$b ") }, .Two { a, b } => { a.n = 500; b.items.push(1); out.push("$a $b ") }, .Empty => () }
    match j { .Full(b) => out.push("$b"), .Two { a, b } => out.push("$a $b"), .Empty => () }
    out
}
fn fields(mut seed: u64) -> str {
    let s = Shop { main: bag(mut seed), bags: [bag(mut seed)] }
    let r = s.clone()
    let Shop { main, bags, .. } = move s
    main.n = 500
    bags.push(Bag { n: 1 })
    "$r $main $bags"
}
fn halves(mut seed: u64) -> str {
    let p: (Bag, Bag) = (bag(mut seed), bag(mut seed))
    let q = p.clone()
    let (x, y) = move p
    x.n = 500
    y.items.push(4)
    "\${q.0} \${q.1} $x $y"
}
fn keeps(mut all: Vec<Bag>, n: u64) -> Bag { let a = bagged(n, "b"); all.push(a.clone()); a }
fn given_back(mut seed: u64) -> str { let all: Vec<Bag> = []; let c = keeps(mut all, roll(mut seed, 50)); c.n = 500; "$all $c" }
fn lists(mut seed: u64) -> str {
    let a: Vec<Vec<u64>> = [made(roll(mut seed, 9)), [2]]
    let b = a.clone()
    let c: Vec<Vec<u64>> = a
    c[1].push(9)
    for x in mut c { x.push(7) }
    "$b $c"
}`));

test('what was read stays as it was, whatever it was read through', () =>
  agree(`
fn in_struct(mut seed: u64) -> str { let a = bag(mut seed); let g: Glance = Glance { bag: a, at: 1 }; let n = g.bag.n + g.bag.items.len(); let _ = alter(mut a, 3); "$n $a" }
fn in_call(mut seed: u64) -> str { let a = bag(mut seed); let g = glance(a); let h: Glance = g; let n = h.bag.n; a.n = 500; "$n $a" }
fn in_tuple(mut seed: u64) -> str { let a = bag(mut seed); let g: (view Bag, u64) = (a, 1); let n = g.0.spot.x + g.0.n; a.spot.x = 400; a.n = 500; "$n $a" }
fn in_option(mut seed: u64) -> str { let a = bag(mut seed); let o: Option<view Bag> = .Some(a); let n = if o is .Some(b) { b.n } else { 0 }; a.n = 500; "$n $a" }
fn in_list(mut seed: u64) -> str { let (a, b) = (bag(mut seed), bag(mut seed)); let all: Vec<view Bag> = [a, b]; let n = all[1].n; b.n = 500; "$n $a $b" }
fn either(mut seed: u64) -> str {
    let (a, b) = (bag(mut seed), bag(mut seed))
    let w: view Bag = if a.n > 20 { a } else { b }
    let n = w.n
    a.n = 500
    b.n = 501
    "$n $a $b"
}
fn side_by_side(mut seed: u64) -> str { let (a, b) = (bag(mut seed), bag(mut seed)); let n = match (a, b) { (x, y) => x.n * 2 + y.n }; a.n = 500; b.n = 501; "$n $a $b" }
fn taken_apart(mut seed: u64) -> str { let a = bag(mut seed); let n = match a { Bag { n, items, .. } => n * 9 + items.len() }; a.items.push(5); a.n = 500; "$n $a" }
fn best_of(mut seed: u64) -> str { let xs = [bag(mut seed), bag(mut seed)].to_vec(); let n = if best(xs) is .Some(o) { o.n } else { 0 }; for x in mut xs { x.n = 500 }; "$n $xs" }
fn by_place(mut seed: u64) -> str {
    let (xs, t): (Vec<Bag>, u64) = ([bag(mut seed), Bag {}], 0)
    for i in 0..3 { let first: view Bag = xs[0]; let was = first.n; xs[0].n = was + i; t += was * 3 }
    "$t $xs"
}
fn shorter(mut seed: u64) -> str {
    let (xs, t): (Vec<Bag>, u64) = ([bag(mut seed), bag(mut seed), bag(mut seed)], 0)
    loop {
        let .Some(last) = best(xs) else { break }
        let was = last.n
        xs.truncate(xs.len() - 1)
        t = t * 7 + was
    }
    "$t $xs"
}
// A view may also end in the middle of its block.
fn while_open(mut seed: u64) -> str {
    let (o, out): (Option<Bag>, str) = (.Some(bag(mut seed)), "")
    if o is .Some(b) { let n = b.n; o = .None; out.push("$n ") }
    "$out$o"
}
fn while_going(mut seed: u64) -> str {
    let (xs, out): (Vec<Bag>, str) = ([bag(mut seed), Bag { n: 200 }], "")
    for x in xs { if x.n > 30 { let n = x.n; xs[0].n = 500; xs[1].n = 501; out.push("$n "); break } }
    "$out$xs"
}
fn variant(mut seed: u64) -> str {
    let (k, out) = (kind(roll(mut seed, 90)), "")
    let n = match k { .Many(xs) => xs.len() + 100, .Pair { a, b } => a + b.len(), .Count(n) => n, .Empty => 3 }
    let _ = vary(mut k, 5)
    if k is .Many(xs) { let m = xs.len(); k = .Count(4); out.push("$m ") }
    "$n $out$k"
}
fn slice(mut seed: u64) -> str { let xs = made(roll(mut seed, 90)); xs.push(3); let last: view [u64] = xs[xs.len() - 1..xs.len()]; let n = last[0]; xs[xs.len() - 1] = 500; "$n $xs" }`));

test('what a loop gives away can get a new value', () =>
  agree(`
fn replaced(mut seed: u64) -> str {
    let (all, out): (Vec<Bag>, str) = ([bag(mut seed), bag(mut seed)], "")
    let old = all.clone()
    for x in move all { x.n += 10; if x.n > 30 { x = Bag { n: 1 } }; out.push("$x ") }
    "$out$old"
}
fn added(mut seed: u64) -> str { let (all, out) = (made(roll(mut seed, 90)), ""); for x in move all { if x > 3 { x += 10 }; out.push("$x ") }; out }`));
