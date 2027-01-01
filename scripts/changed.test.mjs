import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { affected, changedFiles, readPackages } from './changed.mjs';

/**
 * A small repository: `page` uses `doc`, which uses `chars`. The tests of `paint` borrow from those of `doc`, and
 * `paint.native` draws with Blood's `ui`.
 */
const PACKAGES = new Map(
  Object.entries({
    chars: { uses: [], tests: [] },
    doc: { uses: ['chars'], tests: ['js'] },
    js: { uses: [], tests: [] },
    'npm.grader': { uses: ['chars'], tests: [] },
    page: { uses: ['doc'], tests: [] },
    'page.web': { uses: ['page', 'js'], tests: [] },
    paint: { uses: [], tests: ['doc'] },
    'paint.native': { uses: ['paint', 'ui'], tests: [] },
  })
);
const NOTHING = {
  lint: true,
  types: false,
  tools: false,
  compiler: false,
  unit: [],
  web: false,
  app: false,
  npm: false,
  js: [],
};
/** Each change with what it can break, apart from the format of a file. */
const CHANGES = {
  'README.md': {},
  'packages/AGENTS.md': {},
  'packages/doc/README.md': {},
  'packages/doc/test/README.md': {},
  'packages/paint/paint.blood': {
    types: true,
    unit: ['paint', 'paint.native'],
    js: ['paint', 'paint.native'],
  },
  'packages/doc/steps/insert.blood': {
    types: true,
    unit: ['doc', 'page', 'page.web'],
    web: true,
    js: ['doc', 'page', 'page.web', 'paint'],
  },
  'packages/chars/chars.blood': {
    types: true,
    unit: ['chars', 'doc', 'npm.grader', 'page', 'page.web'],
    web: true,
    npm: true,
    js: ['chars', 'doc', 'npm.grader', 'page', 'page.web', 'paint'],
  },
  'packages/doc/doc_tests.blood': { types: true, unit: ['doc'] },
  'packages/doc/test/random.mjs': { js: ['doc', 'paint'] },
  'packages/page/web/test/page.test.mjs': { js: ['page.web'] },
  'blood-lint.json': {},
  'npm/grader/src/grader.ts': { npm: true },
  'apps/web/serve.ts': { web: true, app: true },
  'apps/native/package.ts': { web: true, app: true },
  'apps/docs/content/page/index.md': { web: true },
  'apps/page/src/editor/drag.ts': { web: true, app: true, js: true },
  'tools/compare/play.mjs': { tools: true },
  'tools/ui/README.md': { tools: true },
  'tools/ui/fonts.patch': {
    types: true,
    tools: true,
    unit: ['paint.native'],
    js: ['paint.native'],
  },
  'tools/bloodjs/README.md': { tools: true },
  'tools/bloodjs/js/js_tests.blood': { tools: true, compiler: true },
  'tools/bloodjs/test/build.mjs': { tools: true, js: true },
  'tools/bloodjs/js/emit.blood': {
    tools: true,
    compiler: true,
    web: true,
    app: true,
    npm: true,
    js: true,
  },
  'package.lock': {
    types: true,
    tools: true,
    compiler: true,
    unit: true,
    web: true,
    app: true,
    npm: true,
    js: true,
  },
};

for (const [path, expected] of Object.entries(CHANGES))
  test(`a change of ${path}`, () => {
    const found = affected([path], PACKAGES);
    assert.deepEqual(found, { ...NOTHING, ...expected });
  });

test('no change breaks nothing', () => {
  assert.deepEqual(affected([], PACKAGES), { ...NOTHING, lint: false });
});

test('the packages of this repository', () => {
  const packages = readPackages(fileURLToPath(new URL('..', import.meta.url)));
  const { uses, tests } = packages.get('doc.markdown');
  assert.ok(uses.includes('markdown'), 'from the manifest');
  assert.ok(tests.includes('markdown'), 'from what its tests import');
  assert.ok(packages.get('library').tests.includes('library.files'));
  const { npm, web, js } = affected(
    ['packages/grader/core/core.blood'],
    packages
  );
  assert.ok(npm && web);
  assert.ok(js.includes('page'));
  for (const [name, one] of packages)
    for (const used of [...one.uses, ...one.tests])
      assert.ok(used === 'ui' || packages.has(used), `${name} uses ${used}`);
});

test('changed files are the committed, the edited and the new ones', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'changed-'));
  t.after(() => rmSync(root, { recursive: true }));
  const git = (...args) =>
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t', ...args], {
      cwd: root,
      stdio: 'ignore',
    });
  const write = (path, text) => {
    mkdirSync(join(root, path, '..'), { recursive: true });
    writeFileSync(join(root, path), text);
  };
  const commit = (path) => {
    write(path, path);
    git('add', '.');
    git('commit', '--no-verify', '-m', path);
  };
  git('init', '-b', 'main');
  commit('old.md');
  git('checkout', '-b', 'work');
  commit('ours/committed.md');
  git('checkout', 'main');
  commit('theirs.md');
  git('checkout', 'work');
  write('old.md', 'edited');
  write('ours/new.md', 'new');
  assert.deepEqual(changedFiles(root, 'main').sort(), [
    'old.md',
    'ours/committed.md',
    'ours/new.md',
  ]);
});
