// The grader in an app says the same as the one on the website: for real texts and for made ones, with any settings, and
// after any edits.
import { test } from 'node:test';
import { twins } from '../../../tools/bloodjs/test/twins.mjs';
import { Chance } from '../../../tools/bloodjs/test/chance.mts';
import { seedOr } from '../../../tools/bloodjs/test/seeds.mts';
import { corpus, MARKS, nearMisses, WORDS } from './texts.mjs';

const seed = seedOr(1);

const play = twins(
  `namespace demo

/// Grades all texts as they are, and then others with other settings, while a session follows edits.
pub fn play(mut r: std.rand.Rng, steps: u64, given: str) needs { twins.Out } {
    let all: Vec<Vec<str>> = json.decode(given) ?? []
    let usual = grader.Grader.new()
    for text in all[0] {
        twins.Out.step("grade \${std.text.fmt_quoted(text)}")
        says(text, usual.grade(text))
    }
    let text = ""
    let session = grader.Session.new()
    for _ in 0..steps {
        let next = random_text(mut r, all)
        let opaque = random_ranges(mut r, next)
        let settings = random_settings(mut r)
        match r.below(40) {
            0 => {
                twins.Out.step("begin a session with \${told_settings(settings)}")
                session = grader.Session.new(settings)
                text = ""
            }
            1 | 2 => {
                twins.Out.step("show the session \${told_text(next, opaque)}")
                session.update(next, opaque)
                text = next
            }
            n if n < 20 && chars.units(text) < 4000 => {
                let insert = if r.below(3) == 0 { next } else { all[1 + r.below(2)][r.below(40)].clone() }
                let inside: Option<Vec<grader.core.TextRange>> = if r.below(2) == 0 { .Some(random_ranges(mut r, insert)) } else { .None }
                let from = random_place(mut r, text, 0)
                let to = if r.below(2) == 0 { from } else { random_place(mut r, text, from) }
                twins.Out.step("put \${told_text(insert, inside ?? [])} at \${told(text, [.{ start: from, end: to }])}")
                session.apply(.{ from, to, insert: insert.clone(), opaque: inside }) ?? ()
                text = "\${text[0..from]}$insert\${text[to..text.len()]}"
            }
            _ => {
                twins.Out.step("grade \${told_text(next, opaque)} with \${told_settings(settings)}")
                says(next, grader.Grader.new(settings).grade(next, opaque))
                continue
            }
        }
        twins.Out.say("text", text)
        says(text, session.grade())
    }
}

/// An offset as JavaScript counts it.
priv fn units(text: str, at: u64) -> u64 { chars.units(text[0..at]) }
priv fn told(text: str, ranges: [grader.core.TextRange]) -> str {
    std.text.join(["\${units(text, range.start)}-\${units(text, range.end)}" for range in ranges], " ")
}
priv fn told_settings(s: grader.Settings) -> str {
    "\${s.difficulty} \${std.text.join([rule.name().clone() for rule in s.rules], " ")}"
}
priv fn told_text(text: str, opaque: [grader.core.TextRange]) -> str {
    "\${std.text.fmt_quoted(text)}\${if opaque.is_empty() { "" } else { " but for \${told(text, opaque)}" }}"
}
/// Says every part of a grade, with the names that people read.
priv fn says(text: str, grade: grader.core.Grade<grader.Plain>) needs { twins.Out } {
    let out = "\${grade.score}, \${grade.counts}"
    for issue in grade.issues {
        let label = for (code, label) in grader.en_us.LABELS { if code == issue.code { break label } } else { "no label" }
        let place = told(text, [.{ start: issue.start, end: issue.end }])
        out.push("; \${issue.check} \${issue.code} ($label) $place \${text[issue.start..issue.end]}")
    }
    twins.Out.say("grade", out)
}

/// A real text, a few of them, or words and marks in any order.
priv fn random_text(mut r: std.rand.Rng, all: Vec<Vec<str>>) -> str {
    let out = ""
    match r.below(4) {
        0 => out = all[0][r.below(all[0].len())].clone()
        1 => for _ in 0..r.below(6) { out.push("\${all[0][r.below(all[0].len())]}\${if r.below(2) == 0 { "\\n" } else { " " }}") }
        _ => for _ in 0..r.below(16) + 1 {
            out.push(if r.below(3) == 0 { all[2][r.below(all[2].len())].clone() } else { all[1][r.below(all[1].len())].clone() })
            if r.below(2) == 0 { out.push(" ") } else if r.below(4) == 0 { out.push(all[2][r.below(all[2].len())]) }
        }
    }
    let end = chars.units_after(out, 0, 2000)
    // JavaScript counts the two halves of some characters, and can stop between them.
    if !chars.is_edge(out, end) { end -= 1 }
    out[0..end].clone()
}
/// A place from \`from\` on that is not inside of a character. It is the same one in both builds, which count in other units.
priv fn random_place(mut r: std.rand.Rng, text: str, from: u64) -> u64 {
    let at = from
    for _ in 0..r.below(chars.count(text[from..text.len()]) + 1) { at += chars.width(chars.at(text, at)) }
    at
}
priv fn random_ranges(mut r: std.rand.Rng, text: str) -> Vec<grader.core.TextRange> {
    let out: Vec<grader.core.TextRange> = []
    let end: u64 = 0
    while r.below(3) > 0 && end < text.len() {
        let start = random_place(mut r, text, end)
        end = random_place(mut r, text, start)
        if start < end { out.push(.{ start, end }) }
    }
    out
}
priv fn random_settings(mut r: std.rand.Rng) -> grader.Settings {
    let hard = r.below(17) + 1
    let difficulty: Option<grader.core.Thresholds> = if r.below(5) == 0 { .None } else { .Some(.{ hard, very_hard: hard + 1 + r.below(18 - hard), min_words: r.below(20) }) }
    let rules = grader.all_rules()
    if r.below(3) > 0 { rules.retain({ _ => r.below(3) > 0 }) }
    if r.below(3) == 0 { r.shuffle(mut rules) }
    .{ difficulty, rules }
}
`,
  ['chars', 'grader', 'grader.core', 'grader.en', 'grader.en_us', 'json'],
  { shown: {} }
);

test('an app and the website give the same grades', async () => {
  const real = corpus();
  const [chance, nearMiss] = [new Chance(seed), nearMisses(real)];
  const roll = (sides) => chance.below(sides);
  const near = Array.from({ length: 1000 }, () => nearMiss(roll));
  const given = JSON.stringify([[...real, ...near], WORDS, MARKS]);
  await play({ seed, steps: 3000, given });
});
