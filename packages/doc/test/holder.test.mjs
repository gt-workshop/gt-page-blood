// Who holds nodes has to name them, or `Pool.keep_only` drops them too early. The compiler sees to that.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import {
  copyPackages,
  workspaceOf,
} from '../../../tools/bloodjs/test/packages.mjs';

const dir = mkdtempSync(join(tmpdir(), 'holder-'));
after(() => rmSync(dir, { recursive: true }));

test('whoever forgets a part hears which one', () => {
  const { members, deps } = copyPackages(['doc'], dir);
  mkdirSync(join(dir, 'demo'));
  for (const [name, text] of Object.entries({
    'workspace.blood': workspaceOf(['demo', ...members]),
    'demo/package.blood': `Package { name: "demo", deps: [${deps}] }\n`,
    'demo/demo.blood': `namespace demo

@derive(doc.Holder)
pub struct Desk { title: str, drawer: Option<Drawer> }
struct Drawer { papers: Vec<Paper> }
struct Paper { text: doc.Slice }

@derive(doc.Holder)
pub struct Shelf { books: Map<str, doc.Node> }
`,
  }))
    writeFileSync(join(dir, name), text);
  const { status, stdout, stderr } = spawnSync('blood', ['check'], {
    cwd: dir,
    encoding: 'utf8',
  });
  assert.equal(status, 1);
  const said = stdout + stderr;
  assert.match(
    said,
    /demo\.Drawer has nodes of a document \(papers\.text\.content\), so it needs @derive\(doc\.Holder\) too/
  );
  assert.match(said, /it has nodes in a container that can't name them yet/);
});
