// Editors and checks of somebody's own, against the original, which still has the code that makes them.
import { test } from 'node:test';
import {
  canUndo,
  changeBuild,
  readBuild,
} from '../../../apps/page/src/remix/revisions.ts';
import { parseRule, ruleLimits } from '../../../apps/page/src/remix/rules.ts';
import { ruleStorageErrors } from '../../../apps/page/src/remix/errors.ts';
import { both } from './both.mjs';
import { library } from './program.mjs';
import { chance, pick, random, seed, some } from './random.mjs';

const [ask, askNatively] = await both(
  `
pub fn answer(q: Vec<str>) -> str { if q[0] == "rules" { rules(q[1]) } else { editor(q[0], q[1], json.try_decode<Kept>(q[2]) ?? Kept {}) } }

@derive(json.Json)
struct Rule { id: str, name: str, description: str, color: str, source: str }
@derive(json.Json)
struct Rules { rules: Vec<Rule> = [], problem: str = "" }
fn rules(text: str) -> str {
    let saved = try { json.parse(text)?.items() } catch { json.Bad { .. } => [] }
    json.encode(match try library.read_rules(saved) {
        .Ok(rules) => Rules { rules: [Rule { id: r.id, name: r.name, description: r.description, color: r.color, source: r.source } for r in move rules] }
        .Err(why) => Rules { problem: why.problem().text() }
    })
}

/// What the browser keeps of an editor.
@derive(json.Json)
struct Kept { local: Option<str> = .None, session: Option<str> = .None }
@derive(json.Json)
struct Editor { id: str = "", js: str = "", css: str = "", is_current: bool = false, problem: str = "", can_undo: bool = false, kept: Kept }

fn editor(what: str, id: str, kept: Kept) -> str {
    provide { library.Editors.Brief(kept.local, kept.session) } {
        let now = library.OwnEditor { id: id.clone(), js: "", css: "", is_current: true }
        let answer = match try change(what, now) {
            .Ok(.Some(e)) => Editor { id: e.id, js: e.js, css: e.css, is_current: e.is_current, kept: Kept {} }
            .Ok(.None) => Editor { kept: Kept {} }
            .Err(why) => Editor { problem: why.problem().text(), kept: Kept {} }
        }
        answer.can_undo = library.can_undo_editor(now)
        answer.kept = Kept { local: library.Editors.current(), session: library.Editors.previous() }
        json.encode(answer)
    }
}
fn change(what: str, now: library.OwnEditor) -> Option<library.OwnEditor> needs { library.Editors } fails { library.NoEditor } {
    match what {
        "undo" => library.undo_editor(now)?
        "reset" => { library.reset_editor(now)?; .None }
        _ => library.own_editor()?
    }
}
`,
  library
);

const ids = ['one', 'two', ''];
const build = () => ({
  id: pick([...ids, 'one', 7]),
  js: pick(['run()', 'run()', "load('é')", null]),
  css: pick(['p {}', 'p {}', '', 1]),
  sources: pick([{ 'Page.tsx': 'x' }, { 'Page.tsx': 'x' }, { 'Page.tsx': 1 }]),
  documentVersion: pick([4, 4, 3, '4', undefined]),
});
const text = () =>
  chance(0.8)
    ? JSON.stringify(build())
    : pick(['', 'null', '{', '[]', '7', JSON.stringify({ id: 'one' })]);

/** What `localStorage` does, for one item at a time. */
const storage = (items) => ({
  getItem: (key) => items[key] ?? null,
  setItem: (key, text) => (items[key] = text),
  removeItem: (key) => delete items[key],
});

test('editors of somebody’s own', () => {
  for (let i = 0; i < 1500; i++) {
    const kept = {
      ...(chance(0.9) && { local: text() }),
      ...(chance(0.7) && { session: pick(ids) + pick(['\n', '']) + text() }),
    };
    const [what, id] = [pick(['read', 'undo', 'undo', 'reset']), pick(ids)];
    const question = [what, id, JSON.stringify(kept)];
    const local = { 'gt-page-build': kept.local };
    const session = { 'gt-page-previous-build': kept.session };
    const now = { id };
    let answer = {};
    try {
      const own =
        what === 'read'
          ? readBuild(storage(local))
          : changeBuild(storage(local), storage(session), now, what);
      if (own)
        answer = {
          ...{ id: own.id, js: own.js, css: own.css },
          isCurrent: own.documentVersion === 4,
        };
    } catch (error) {
      answer = { problem: error.message };
    }
    ask(
      question,
      {
        ...{ id: '', js: '', css: '', isCurrent: false, problem: '' },
        ...answer,
        canUndo: canUndo(storage(session), now),
        kept: {
          local: local['gt-page-build'],
          session: session['gt-page-previous-build'],
        },
      },
      `seed ${seed}: ${JSON.stringify(question)}`
    );
  }
});

const rule = () => ({
  id: pick(['a', 'no-however', 'x'.repeat(48), 'b-1']),
  name: pick(['However', 'é'.repeat(64), '👩‍🚀'.repeat(12)]),
  description: pick(['Use less.', 'd'.repeat(240)]),
  color: pick(['#aB12cd', '#000000']),
  source: pick(['function* detect() {}', 's'.repeat(16384)]),
  ...(chance(0.1) && { sample: 'However' }),
});
const wrong = {
  id: ['', '-a', 'A', 'a b', 'a.b', 'é', 'x'.repeat(49), 7, null],
  name: ['', ' \t', 'é'.repeat(65), '👩‍🚀'.repeat(13), 1, undefined],
  description: ['', '\u00a0', 'd'.repeat(241), []],
  color: ['pink', '#fff', '#ffaa0011', '#ffffff; display:none', '#gggggg', 0],
  source: ['', '\n', 's'.repeat(16385), {}],
};

test('checks of somebody’s own', () => {
  for (let i = 0; i < 600; i++) {
    const rules = some(0, pick([2, 2, 21]), rule);
    if (chance(0.5) && rules.length) {
      const key = pick(Object.keys(wrong));
      rules[random(rules.length)][key] = pick(wrong[key]);
    }
    if (chance(0.05)) rules.push(pick([null, [], 'bad', 1, {}]));
    let answer;
    try {
      if (rules.length > ruleLimits.count)
        throw new Error(
          ruleStorageErrors.limit.replace('{limit}', ruleLimits.count)
        );
      answer = { rules: rules.map(parseRule), problem: '' };
    } catch (error) {
      answer = { rules: [], problem: error.message };
    }
    const question = ['rules', JSON.stringify(rules)];
    ask(question, answer, `seed ${seed}: ${question[1].slice(0, 2000)}`);
  }
});

test('the native program gives the same answers', () => askNatively());
