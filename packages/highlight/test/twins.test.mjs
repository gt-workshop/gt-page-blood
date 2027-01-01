// Code has the same colors in the app and on the website. Whether they are those of the original is for `highlight.test.mjs`.
import { test } from 'node:test';
import { twins } from '../../../tools/bloodjs/test/twins.mjs';
import { files as grammars } from '../scripts/grammars.mjs';
import { Chance, seed } from './chance.mjs';
import { code, samples } from './texts.mjs';

console.log(`SEED=${seed}`);

const play = twins(
  `namespace highlight

/// Colors a piece of code in each step, all with one highlighter. What is given are the names and the texts of the grammars,
/// and then the languages and the texts of the pieces.
pub fn play(mut _r: std.rand.Rng, steps: u64, given: str) needs { twins.Out } {
    let halves = given.splitn("\\u{1d}", 2)
    let (grammars, pieces) = (halves[0].split("\\u{1e}"), halves[1].split("\\u{1e}"))
    let h = Highlighter.new()
    for step in 0..steps {
        let blocks: Vec<Block> = [Block { lang: pieces[2 * step].clone(), text: pieces[2 * step + 1].clone() }]
        twins.Out.step(blocks[0].lang)
        twins.Out.say("code", blocks[0].text)
        for name in h.missing(blocks) { if grammars.find_index({ own => own == name }) is .Some(i) { h.add(name, grammars[i + 1]) } }
        let (at, units) = (0u64, 0u64)
        for range in h.colors(blocks).get_cloned(0) ?? [] {
            units += chars.units(blocks[0].text[at..range.from])
            at = range.from
            twins.Out.say("color", "$units \${css(range.color)} \${blocks[0].text[range.from..range.to]}")
        }
    }
}`
);

test('code has the same colors in the app and on the website', async () => {
  const c = new Chance(seed);
  const all = grammars();
  const langs = [...samples.keys()];
  const pieces = Array.from({ length: 300 }, () => {
    const lang = c.pick(langs);
    // A grammar without patterns only includes others.
    const { patterns } = JSON.parse(all.get(lang));
    const own = patterns.length ? patterns : ['foo \\w+'];
    return [lang, code(c, samples.get(lang), own, [...samples.values()])];
  });
  const given = [[...all], pieces]
    .map((list) => list.flat().join('\x1e'))
    .join('\x1d');
  await play({ seed, steps: pieces.length, given });
});
