// A note `/// js: ..` gives a function another body in fast JavaScript. This finds all functions of ours that have one, and
// calls those that take and give plain values with random ones, natively and as JavaScript. Both have to say the same.
import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { seedOr } from './seeds.mts';
import { packageOf, twins } from './twins.mjs';

const seed = seedOr(1);
const packages = fileURLToPath(new URL('../../../packages', import.meta.url));

/** They have tests of their own that ask native code, with what each function is for. */
const ELSEWHERE = /^(json|script|segments|texts|urls|yaml)\b/;
/** They do something else on purpose, and say so. */
const DIFFERENT = [
  ...['chars.is_whole', 'chars.joined', 'chars.joined_back', 'chars.width'],
  ...['google.has_half', 'grader.en.has_markers', 'page.own.nowhere'],
];
/** They give a number, and not a place in the text. */
const COUNTS = ['chars.units', 'google.bytes'];
/** What to give a parameter of each type. */
const VALUES = {
  str: 'a_text(mut r, chars.END)',
  bool: 'r.below(2) == 1',
  f64: 'a_number(mut r)',
  u64: 'r.below(20)',
  'json.Value': 'a_value(mut r, 0)',
};
/** What some get instead, by their name alone or also by the function, because not everything is meant for them. */
const ONLY = {
  part: 'a_part(mut r, text)',
  date: 'a_date(mut r)',
  key: 'KEYS[r.below(KEYS.len())].clone()',
  'doc.field v': 'an_object(mut r, 0)',
  'doc.two_decimals x': 'a_size(mut r)',
  'doc.html.two_decimals x': 'a_size(mut r)',
  'library.files.base64 text': 'a_text(mut r, 0x7f)',
  'markdown.is_mark c': 'c < 0x10000',
  // Only JavaScript can cut a character of two units in two.
  'chars.units_after text': 'a_text(mut r, 0xffff)',
  'chars.units_before text': 'a_text(mut r, 0xffff)',
};

const NOTED =
  /^\/\/\/ js: .+\n(?:(?:\/\/\/|@).*\n)*(?:pub |priv )?fn ([a-z]\w*)\((.*?)\) -> ([\w.<>]+)/gm;
/** All of these functions: their whole names, the names and types of what they take, and the type of what they give. */
const functions = globSync('**/*.blood', { cwd: packages })
  // What is only for a browser isn't there natively, and the other way round.
  .filter((path) => !/_tests\.blood$|\b(native|trial|web)\//.test(path))
  .sort()
  .flatMap((path) => {
    const text = readFileSync(join(packages, path), 'utf8');
    const space = /^namespace ([\w.]+)/m.exec(text)?.[1];
    return [...text.matchAll(NOTED)].map(([, name, takes, gives]) => ({
      name: `${space}.${name}`,
      takes: [...takes.matchAll(/(\w+): ([^,]+)/g)].map((own) => own.slice(1)),
      gives,
    }));
  })
  .filter(({ name }) => !ELSEWHERE.test(name) && !DIFFERENT.includes(name))
  .filter(({ takes, gives }) =>
    [
      gives.replace(/^Option<(.*)>$/, '$1'),
      ...takes.map(([, type]) => type),
    ].every((type) => type === 'u32' || type in VALUES)
  );

/** A call of one of them, which says what it got and what it gave. */
function call({ name, takes, gives }) {
  const only = (own) => ONLY[`${name} ${own}`] ?? ONLY[own];
  const [[first, type] = []] = takes;
  if (type === 'u32')
    return `if step == 0 { twins.Out.step("${name}"); twins.Out.say("gives", all_of({ ${first} => ${only(first) ?? true} && ${name}(${first}) })) }`;
  // Places are bytes natively and units of UTF-16 in JavaScript.
  const [text] = takes.find(([, type]) => type === 'str') ?? [];
  const hasPlaces = text && !COUNTS.includes(name);
  const place = (own) => `chars.units(${text}[0..${own}])`;
  const given = takes.map(([own, type]) => {
    const isPlace = hasPlaces && type === 'u64' && own !== 'count';
    return {
      own,
      value: isPlace
        ? `an_edge(mut r, ${text}, ${own === 'to' ? 'from' : 0})`
        : (only(own) ?? VALUES[type]),
      said: isPlace
        ? place(own)
        : type === 'json.Value'
          ? `${own}.write()`
          : own,
    };
  });
  const said =
    {
      'json.Value': 'x.write()',
      'Option<json.Value>': '(x ?? json.null()).write()',
      ...(hasPlaces && {
        u64: place('x'),
        'Option<u64>': `if x is .Some(x) { "\${${place('x')}}" } else { "nothing" }`,
      }),
    }[gives] ?? 'x';
  return `{
    ${given.map(({ own, value }) => `let ${own} = ${value}`).join('\n    ')}
    twins.Out.step("${name}(${given.map(({ said }) => `\${${said}}`).join(', ')})")
    let x = ${name}(${given.map(({ own }) => own).join(', ')})
    twins.Out.say("gives", "\${${said}}")
}`;
}

/** Rows of characters that Node's Unicode doesn't have yet. The one in Blood is newer, and has some of them. */
const UNKNOWN = [];
for (let c = 0xa0; c < 0x1f650; c++) {
  if (/\P{Cn}/u.test(String.fromCodePoint(c))) continue;
  const row = UNKNOWN.at(-1);
  if (row?.[1] === c) row[1]++;
  else UNKNOWN.push([c, c + 1]);
}

const play = twins(
  `namespace demo

/// Calls each function once in every step.
pub fn play(mut r: std.rand.Rng, steps: u64, _: str) needs { twins.Out } {
    for step in 0..steps {
${functions.map(call).join('\n')}
    }
}

/// What they look for.
priv const PIECES: Vec<str> = [
    "a", "Z", "word", "NO", " ", "  ", "\\n", "\\r\\n", "\\r", "\\t", "\\u{b}", "\\u{c}", "\\0", "\\u{1b}", "\\u{7f}", "\\\\", "\\\\|", "|", "/", "a/b"
    "&", "&amp;", "<", ">", "\\"", "'", "\`", "*", "_", "[", "]", "{", "}", "~", ".", "!", "?", "-", "0", "12", "%", ":", "#"
]
/// Texts for those that read a number.
priv const NUMERALS: Vec<str> = [
    "-0", ".5", "5.", "+7.25", "1e21", "1e-7", "0x1F", "0b101", "0o17", "0xg", "-0x1", "Infinity", "-Infinity", "infinity", "inf", "nan", "NaN", "1e", "e1"
    "--1", "1 2", "0x", ".", "-", "1e400", "1e-400", "123456789012345678901234567890", "1_000", "1,5", "12px"
]
priv const KEYS: Vec<str> = ["title", "content", "type", ""]
/// Characters that are special to some function, and blocks of others.
priv const SPECIAL: Vec<u32> = [
    0x85, 0xa0, 0x2028, 0x2029, 0xfeff, 0x3000, 0x20e3, 0xfe0f, 0x200d, 0x3a3, 0x3c3, 0x130, 0xdf, 0x149, 0x1f0, 0xfb01, 0x1e9e, 0x345, 0xb2, 0x1f600, 0x1f3fd, 0x1f468
]
priv const BLOCKS: Vec<(u32, u32)> = [
    (0xa0, 0x250), (0x300, 0x530), (0x590, 0x700), (0x900, 0xa00), (0x10a0, 0x1200), (0x1e00, 0x2070), (0x20d0, 0x2200), (0x3000, 0x3100), (0x4e00, 0x4f00)
    (0xac00, 0xad00), (0xfb00, 0xfb50), (0xff00, 0xfff0), (0x10400, 0x10450), (0x1d400, 0x1d500), (0x1f300, 0x1f650)
]
priv const UNKNOWN: Vec<(u32, u32)> = [${UNKNOWN.map(([from, to]) => `(${from}, ${to})`).join(', ')}]
priv const ODD: Vec<f64> = [std.f64.NAN, std.f64.INFINITY, -std.f64.INFINITY, -0.0, 0.125, -0.005, 1.005, 1e21, 999999999999999900000.0, 1e-7, 0.000001, 5e-324, 1.7976931348623157e308]

priv fn a_text(mut r: std.rand.Rng, most: u32) -> str {
    if r.below(5) == 0 {
        let inside = if r.below(2) == 0 { NUMERALS[r.below(NUMERALS.len())].clone() } else { "\${r.below(100000)}.\${r.below(2000)}" }
        return "\${" ".repeat(r.below(2))}$inside\${"\\n".repeat(r.below(2))}"
    }
    let out = ""
    for _ in 0..r.below(10) {
        if r.below(3) > 0 { out.push(PIECES[r.below(PIECES.len())]); continue }
        let c = if r.below(3) == 0 { SPECIAL[r.below(SPECIAL.len())] } else {
            let (from, to) = BLOCKS[r.below(BLOCKS.len())]
            from + r.below((to - from).to_u64()).to_u32()
        }
        if c <= most && !UNKNOWN.any({ row => c >= row.0 && c < row.1 }) { out.push_scalar(c) }
    }
    out
}
/// Something that often is in the text.
priv fn a_part(mut r: std.rand.Rng, text: str) -> str {
    if r.below(3) == 0 { return PIECES[r.below(PIECES.len())].clone() }
    let from = an_edge(mut r, text, 0)
    text[from..an_edge(mut r, text, from)].clone()
}
/// A place from \`from\` on that doesn't cut a character in two.
priv fn an_edge(mut r: std.rand.Rng, text: str, from: u64) -> u64 {
    let i = from
    for _ in 0..r.below(chars.count(text[from..]) + 1) { i += chars.width(chars.at(text, i)) }
    i
}
/// Any number there is.
priv fn a_number(mut r: std.rand.Rng) -> f64 {
    match r.below(4) {
        0 => ODD[r.below(ODD.len())]
        1 => (r.unit() - 0.25) * std.f64.exp2(r.range_i64(-60, 90).to_f64())
        _ => a_size(mut r)
    }
}
/// An ordinary one, often in the middle between two that take fewer digits.
priv fn a_size(mut r: std.rand.Rng) -> f64 {
    let parts: [f64] = [1.0, 8.0, 200.0, 1000.0]
    r.range_i64(-3000, 30000).to_f64() / parts[r.below(4)]
}
priv fn a_value(mut r: std.rand.Rng, deep: u64) -> json.Value {
    match r.below(if deep > 2 { 4 } else { 7 }) {
        0 => json.null()
        1 => json.boolean(r.below(2) == 1)
        2 => {
            let n = a_number(mut r)
            json.number(if std.f64.is_finite(n) { n } else { 1.5 })
        }
        3 => json.text(a_text(mut r, chars.END))
        4 => json.list([a_value(mut r, deep + 1) for _ in 0..r.below(4)])
        _ => an_object(mut r, deep)
    }
}
priv fn an_object(mut r: std.rand.Rng, deep: u64) -> json.Value {
    let o = json.object()
    for key in KEYS { if r.below(2) == 0 { o.put(key, a_value(mut r, deep + 1)) } }
    o.done()
}
/// A time as Google says it.
priv fn a_date(mut r: std.rand.Rng) -> str {
    let two: fn(u64) -> str = { n => if n < 10 { "0$n" } else { "$n" } }
    let day = "\${1970 + r.below(130)}-\${two(1 + r.below(12))}-\${two(1 + r.below(28))}"
    let time = "\${two(r.below(24))}:\${two(r.below(60))}:\${two(r.below(60))}"
    "\${day}T$time\${if r.below(3) == 0 { "" } else { ".\${100 + r.below(900)}" }}\${if r.below(4) == 0 { "+02:00" } else { "Z" }}"
}
/// All characters beyond ASCII that are of a kind, as where each row of them starts and ends.
priv fn all_of(kind: |u32| -> bool) -> str {
    let (out, was) = ("", false)
    for c in 128u32..chars.END + 1 {
        let is = c < chars.END && !(c >= 0xd800 && c < 0xe000) && kind(c)
        if is != was { out.push("$c ") }
        was = is
    }
    out
}
`,
  [
    ...new Set([
      'chars',
      'json',
      ...functions.map(({ name }) => packageOf(name)),
    ]),
  ],
  { open: functions.map(({ name }) => name) }
);

test('functions with another body in JavaScript do the same natively', async (t) => {
  t.diagnostic(functions.map(({ name }) => name).join(', '));
  assert.ok(functions.length > 30);
  await play({ seed, steps: 300 });
});
