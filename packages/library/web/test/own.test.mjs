// Editors and checks of somebody's own in Chrome, which the original made and ours uses.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildFast, workspace } from '../../test/program.mjs';
import { chrome } from '../../test/chrome.mjs';

const demo = workspace(
  `
pub struct Editor { pub id: str = "", pub css: str = "", pub is_current: bool = false, pub can_undo: bool = false, pub problem: str = "" }
pub fn editor(what: str, id: str) -> Editor {
    provide { library.web.Stored } {
        let now = library.OwnEditor { id: id.clone(), js: "", css: "", is_current: true }
        match try change(what, now) {
            .Ok(.Some(e)) => Editor { can_undo: library.can_undo_editor(e), id: e.id, css: e.css, is_current: e.is_current }
            .Ok(.None) => Editor {}
            .Err(why) => Editor { problem: why.problem().text() }
        }
    }
}
fn change(what: str, now: library.OwnEditor) -> Option<library.OwnEditor> needs { library.Editors } fails { library.NoEditor } {
    match what {
        "undo" => library.undo_editor(now)?
        "reset" => { library.reset_editor(now)?; .None }
        _ => library.own_editor()?
    }
}
/// What the page looks for before it shows anything.
pub fn look() -> str { match library.web.look_for_editor() { .None => "nothing", .Old => "old", .Usable => "usable" } }

pub struct Answer { pub ids: Vec<str> = [], pub source: str = "", pub problem: str = "" }
pub fn rules() -> Answer needs { std.tasks.Tasks } {
    provide { library.web.SavedRules } {
        match try library.Rules.list() {
            .Ok(rules) => Answer { ids: [r.id.clone() for r in rules], source: if rules.is_empty() { "" } else { rules[0].source.clone() } }
            .Err(why) => Answer { problem: why.problem().text() }
        }
    }
}
`,
  ['library.web']
);
const { open } = await chrome(
  `export { changeBuild } from './remix/revisions.ts';
   export { writeRule } from './remix/rules.ts';`,
  buildFast(demo)
);

test('an editor that an older GT Page made can be used, undone and given up', async () => {
  const page = await open();
  const [none, ...steps] = await page.evaluate(() => {
    const { original, ours } = window;
    const build = (id) => ({
      ...{ id, js: 'run()', css: id, sources: { 'Page.tsx': '' } },
      documentVersion: id === 'one' ? 3 : 4,
    });
    const save = (now, next) =>
      original.changeBuild(localStorage, sessionStorage, now, { save: next });
    const seen = [ours.editor('read', '')];
    save(undefined, build('one'));
    save(build('one'), build('two'));
    seen.push(
      ours.editor('read', ''),
      ours.editor('undo', 'one'),
      ours.editor('undo', 'two'),
      ours.editor('undo', 'one'),
      ours.editor('reset', 'one'),
      ours.editor('read', ''),
      { left: localStorage.length + sessionStorage.length }
    );
    return seen;
  });
  const nothing = { id: '', css: '', isCurrent: false, canUndo: false };
  assert.deepEqual(none, { ...nothing, problem: '' });
  const [two, other, one, over, reset, gone, { left }] = steps;
  const usable = { isCurrent: true, canUndo: true, problem: '' };
  assert.deepEqual(two, { id: 'two', css: 'two', ...usable });
  assert.match(other.problem, /another tab/);
  assert.deepEqual(one, { ...nothing, id: 'one', css: 'one', problem: '' });
  assert.match(over.problem, /no matching editor version/);
  assert.deepEqual([reset, gone, left], [none, none, 0]);
});

test('a quick look finds an editor that can be used', async () => {
  const page = await open();
  const found = await page.evaluate(() =>
    [
      undefined,
      '',
      '{',
      'null',
      '{"documentVersion":3}',
      '{"documentVersion":4}',
    ].map((text) => {
      localStorage.clear();
      if (text !== undefined) localStorage.setItem('gt-page-build', text);
      return window.ours.look();
    })
  );
  assert.deepEqual(found, [
    'nothing',
    'nothing',
    'nothing',
    'old',
    'old',
    'usable',
  ]);
});

test('checks that an older GT Page saved are there', async () => {
  const page = await open();
  const [none, some, invalid] = await page.evaluate(async () => {
    const { original, ours } = window;
    const rule = (id) => ({
      ...{ id, name: 'However', description: 'Use less.', color: '#aB12cd' },
      source: `function* ${id}() {\n}`,
    });
    const seen = [await ours.rules()];
    for (const id of ['b', 'a']) await original.writeRule(null, rule(id));
    seen.push(await ours.rules());
    const database = await new Promise((done) => {
      const open = indexedDB.open('gt-page-rules');
      open.onsuccess = () => done(open.result);
    });
    const change = database.transaction('rules', 'readwrite');
    change.objectStore('rules').put({ ...rule('c'), color: 'pink' });
    await new Promise((done) => (change.oncomplete = done));
    return [...seen, await ours.rules()];
  });
  assert.deepEqual(none, { ids: [], source: '', problem: '' });
  const source = 'function* a() {\n}';
  assert.deepEqual(some, { ids: ['a', 'b'], source, problem: '' });
  assert.match(invalid.problem, /six-digit highlight color/);
});
