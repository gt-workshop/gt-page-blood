import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join, relative } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import again, { failedIn, tell } from './again.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const TESTS = `
  import { test } from 'node:test';
  const fail = (why) => () => { throw new Error(why); };
  console.log('SEED=42');
  test('works', () => {});
  test('names its seed', fail('SEED=7: 3 is not 4'));
  test('names none', fail('3 is not 4'));
  test('has parts', (t) => t.test('a part with seed 8', fail('3 is not 4')));
`;
/** What Blood says about tests, on a Mac whose system says something in between. */
const NATIVE = `spelling.native.a Mac says which words are wrong (depth 0, Direct) native
  fail cases=1: 2027-01-01 11:32:57.741 52d5ce99.bin[93459:127773] NSSpellServer dataFromCheckingString timed out
2027-01-01 11:32:57.912 52d5ce99.bin[93459:127773] NSSpellServer dataFromCheckingString succeeded
blood failure: assert failed in spelling.native:spelling.native.a Mac says which words are wrong (packages/spelling/native/system_tests.blood:27)
4 != 5

  rerun: blood test 'spelling.native.a Mac says which words are wrong' --engine native
styles.a part that stands in another tree looks as it does in one tree with it (depth 0, Direct) native
  pass cases=8
styles.looks that are remembered are those that they would be (depth 0, Direct) native
  fail cases=8: blood failure: assert failed (packages/styles/looks_tests.blood:118)
seed 374689

  rerun: blood test 'styles.looks that are remembered are those that they would be' --engine native
urls.a part like 1.5 stays as it is (depth 0, Direct) native
  fail cases=1 seed=5: blood failure: assert failed in std.test.assert_eq (std/asserts.blood:127)
expected: "1.5"
     got: "1"

  original: bt1_34_urls.a part like 1.5 stays as it is_5
  rerun: blood test --replay 'bt1_34_urls.a part like 1.5 stays as it is_5' --engine native
listed=0 picked=2037 executed=2037 passed=2034 failed=3 skipped=0 refused=0
`;

test('each test that failed has a command that plays it again', (t) => {
  const folder = realpathSync(mkdtempSync(join(tmpdir(), 'again-')));
  t.after(() => rmSync(folder, { recursive: true }));
  const file = join(folder, 'some.test.mjs');
  writeFileSync(file, TESTS);
  const play = (env) =>
    spawnSync(
      process.execPath,
      ['--test', '--test-reporter=./scripts/again.mjs', file],
      {
        cwd: root,
        encoding: 'utf8',
        // With the last one of these, its tests would report to the process that runs this test.
        env: { ...process.env, ...env, NODE_TEST_CONTEXT: undefined },
      }
    ).stdout;
  const path = relative(root, file).replaceAll('\\', '/');
  const here = { CHROME: '', GITHUB_ACTIONS: '', TIMES: '' };
  assert.equal(
    play(here),
    `
What failed, and how to play it again:
  names its seed
    SEED=7 node --test ${path}
  names none
    SEED=42 node --test ${path}
  a part with seed 8
    SEED=8 node --test ${path}
`
  );
  assert.match(
    play({ CHROME: 'beta', GITHUB_ACTIONS: 'true' }),
    /^\n::error file=\S+,line=6,title=names its seed::CHROME=beta SEED=7 node --test \S+\n::error /
  );
  assert.match(
    play({ ...here, CHROME: '/Some Chrome', TIMES: '10' }),
    / CHROME='\/Some Chrome' TIMES=10 SEED=7 /
  );
  // Tests that are written in a module beside the file, as where several files play the same ones in other browsers.
  writeFileSync(join(folder, 'shared.mjs'), TESTS);
  writeFileSync(file, `import './shared.mjs';`);
  assert.match(
    play(here),
    / names none\n {4}SEED=42 node --test \S+some\.test\.mjs\n/
  );
  assert.match(
    play({ ...here, GITHUB_ACTIONS: 'true' }),
    /^\n::error file=\S+shared\.mjs,line=6,/
  );
  writeFileSync(file, `import 'node:test';`);
  assert.equal(play(here), '');
});

test('the command is the one for the folder that a test is in', async () => {
  const commands = {
    'packages/doc/html/test/random.test.mjs':
      'pnpm alone doc.html node --test packages/doc/html/test/random.test.mjs',
    'apps/web/test/fonts.test.ts':
      'pnpm --filter gt-page-web exec node --test test/fonts.test.ts',
    'tools/bloodjs/test/notes.test.mjs':
      'node --test tools/bloodjs/test/notes.test.mjs',
  };
  for (const [path, command] of Object.entries(commands)) {
    const details = { error: new Error('Differs with SEED=5') };
    const data = { file: join(root, path), line: 3, name: 'x', details };
    const said = await Array.fromAsync(again([{ type: 'test:fail', data }]));
    assert.ok(said.join('').endsWith(`SEED=5 ${command}\n`), String(said));
  }
});

test('native tests are found in what Blood says about them', (t) => {
  const failures = [
    {
      name: 'spelling.native.a Mac says which words are wrong',
      path: 'packages/spelling/native/system_tests.blood',
      line: '27',
      command: 'pnpm alone spelling.native test',
    },
    {
      name: 'styles.looks that are remembered are those that they would be',
      path: 'packages/styles/looks_tests.blood',
      line: '118',
      command: 'SEED=374689 pnpm alone styles test',
    },
    {
      name: 'urls.a part like 1.5 stays as it is',
      path: 'packages',
      line: 1,
      command: 'SEED=5 pnpm alone urls test',
    },
  ];
  assert.deepEqual(failedIn(NATIVE), failures);
  assert.deepEqual(failedIn(NATIVE.replaceAll('\n', '\r\n')), failures);
  assert.deepEqual(failedIn('blood: no such package'), []);
  t.after(() => delete process.env.SANITIZER);
  process.env.SANITIZER = 'asan';
  assert.equal(
    failedIn(NATIVE)[1].command,
    'SANITIZER=asan SEED=374689 pnpm alone styles test'
  );
});

test('the check tells them, although Blood names them where errors go', (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'again-'));
  t.after(() => rmSync(folder, { recursive: true }));
  const says = `#!/bin/sh\ncat >&2 <<'EOF'\n${NATIVE}EOF\nexit 1\n`;
  writeFileSync(join(folder, 'blood'), says, { mode: 0o755 });
  const { status, stdout } = spawnSync(
    process.execPath,
    ['scripts/check-blood.mjs', 'test', 'styles'],
    {
      cwd: root,
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `${folder}${delimiter}${process.env.PATH}`,
        GITHUB_ACTIONS: '',
      },
    }
  );
  assert.equal(status, 1);
  assert.match(stdout, / {4}SEED=374689 pnpm alone styles test\n/);
});

test('GitHub shows one error for each command', () => {
  const failures = ['a: 1, 2', 'b', 'c'].map((name, i) => ({
    name,
    path: 'packages/doc/test/doc.test.mjs',
    line: i,
    command: i < 2 ? 'SEED=1 pnpm alone doc js' : 'pnpm alone doc js',
  }));
  assert.equal(
    tell(failures, true),
    `
::error file=packages/doc/test/doc.test.mjs,line=0,title=a%3A 1%2C 2%2C and 1 more::SEED=1 pnpm alone doc js
::error file=packages/doc/test/doc.test.mjs,line=2,title=c::pnpm alone doc js
`
  );
  assert.equal(tell([], true), '');
});
