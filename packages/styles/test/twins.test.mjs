// The elements of a tree look the same natively and in JavaScript, whatever goes on in it: with random rules, and with the
// stylesheets of GT Page on elements that have some of their classes.
import { test } from 'node:test';
import { joined, STYLES } from '../../../apps/native/build/styles.ts';
import { twins } from '../../../tools/bloodjs/test/twins.mjs';
import { seedOr } from '../../../tools/bloodjs/test/seeds.mts';

const seed = seedOr(1);

const play = twins(
  `namespace styles

/// Shows a tree in a window and lets something else go on in it in each step. Every now and then there is another one, with
/// other rules unless some are given. Then the first line has the classes that they are about.
pub fn play(mut r: std.rand.Rng, steps: u64, given: str) needs { twins.Out } {
    let (s, known) = (shown("", { _ => () }) ?? return, 0u64)
    let parts = given.splitn("\\n", 2)
    let classes = parts[0].split(" ")
    for step in 0..steps {
        if step % 12 == 0 {
            twins.Out.step("another tree")
            let css = if given.is_empty() { random_sheet(mut r) } else { parts[1].clone() }
            let sheet = read([File { name: "a.css", text: css }]) catch { e => return twins.Out.say("problem", "$e") }
            let contrast = if step % 24 == 0 { Contrast {} } else { NIGHT }
            let window = Window { width: [390.0f64, 820.0, 1440.0][r.below(3)], height: 800.0, contrast }
            let tree = view.draw<u32>({ mut v => if given.is_empty() { random_tree(mut r, mut v, 3) } else { classed_tree(mut r, mut v, classes, 4) } })
            s = Shown { page: Page.new(move sheet), window, tree: move tree }
            s.look(Now {})
            known = 0
            twins.Out.say("tree", s.tree.to_html())
        } else {
            let now = random_now(mut r, s.tree)
            let width = 150.0 * r.below(9).to_f64()
            twins.Out.step("$now in $width")
            s.page.follow(mut s.scene, s.tree, now, { at => every_other(at, width) }, { l => sizes_of(l) })
        }
        let looks = [s.scene.look(at) for at in 0..s.tree.nodes.len().to_u32() if !(s.tree.nodes[at.to_u64()].tag is .Text)]
        twins.Out.say("looks", "$looks")
        while known < s.page.looks.len() {
            twins.Out.say("look", "$known \${s.page.looks[known]}")
            known += 1
        }
        // A random tree can have an anchor after what is put beside it, where GT Page has it before.
        if s.find_wrong() is .Some(at) && !s.page.kinds[s.scene.at(at).kind.to_u64()].needs_anchors {
            twins.Out.say("problem", "The element $at doesn't look as it should.")
        }
    }
}
/// Elements with one or two of these classes each.
fn classed_tree(mut r: std.rand.Rng, mut v: view.View<u32>, classes: Vec<str>, depth: u32) {
    for _ in 0..r.below(5) {
        let tag = [view.Tag.Button, .Span, .Div, .Div, .P, .H2, .Input, .A, .Header, .Aside, .Form][r.below(11)]
        let class = classes[r.below(classes.len())].clone()
        if r.below(3) == 0 { class.push(" \${classes[r.below(classes.len())]}") }
        v.el(tag, class) { mut v =>
            v.flag(.Disabled, r.below(8) == 0)
            if r.below(6) == 0 { v.bool(.AriaPressed, r.below(2) == 0) }
            if r.below(6) == 0 { v.text("text") }
            if depth > 0 && tag != .Input { classed_tree(mut r, mut v, classes, depth - 1) }
        }
    }
}`,
  [],
  {
    tests: [
      'styles/finding/random_tests.blood',
      'styles/finding/shown_tests.blood',
    ],
    shown: {},
  }
);

/** The stylesheets of the app, below the names of all classes in them. */
function ours() {
  const css = Object.values(STYLES).map(joined).join('\n');
  const names = css.matchAll(/\.([a-z][\w-]*)/gi);
  return `${[...new Set([...names].map(([, name]) => name))].join(' ')}\n${css}`;
}

test('random rules look the same in the app and in JavaScript', async () => {
  await Promise.all([0, 1].map((i) => play({ seed: seed + i, steps: 300 })));
});
test('so do the rules of GT Page', () =>
  play({ seed, steps: 120, given: ours() }));
