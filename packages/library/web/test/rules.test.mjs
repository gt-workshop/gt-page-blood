// Checks of somebody's own in Chrome, which the original made and ours uses.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildFast, workspace } from '../../test/program.mjs';
import { chrome } from '../../test/chrome.mjs';

const demo = workspace(
  `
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
  `export { writeRule } from './remix/rules.ts';`,
  buildFast(demo)
);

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
