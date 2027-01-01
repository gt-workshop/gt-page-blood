import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { needsTurn } from './turns.mjs';

const turns = new URL('./turns.mjs', import.meta.url);
/** A process that says when it has its turn, and keeps it until somebody writes to it. */
const WAITS = `
  const { takeTurn } = await import('${turns}');
  await takeTurn(process.argv[1], 1);
  console.log('mine');
  process.stdin.once('data', () => process.exit());
`;

test('one comes after the other, and who is gone holds nobody up', async (t) => {
  const line = mkdtempSync(join(tmpdir(), 'turns-'));
  t.after(() => rmSync(line, { recursive: true }));
  // A process of this number can't be there.
  writeFileSync(join(line, `${Date.now() - 1000}-99999999`), '');
  // This one has been there for longer than anything takes.
  writeFileSync(join(line, `1000000000000-${process.pid}`), '');

  const start = () => {
    const one = spawn(process.execPath, ['-e', WAITS, line]);
    t.after(() => one.kill());
    return one;
  };
  const first = start();
  await once(first.stdout, 'data');
  const second = start();
  const [said] = await once(second.stderr, 'data');
  assert.equal(String(said), 'Waiting for other builds on this computer: 1\n');
  let hasTurn = false;
  const its = once(second.stdout, 'data').then(() => (hasTurn = true));
  assert.equal(hasTurn, false);
  first.stdin.write('go');
  await its;
  assert.equal(readdirSync(line).length, 1);
  second.kill('SIGKILL');
  await once(second, 'exit');
  const third = start();
  await once(third.stdout, 'data');
  assert.equal(readdirSync(line).length, 1);
});

test('what builds natively needs a turn, also in a line for a shell', () => {
  const builds = [
    ['blood', 'test', 'json.*'],
    ['blood', 'map', 'json'],
    ['/usr/local/bin/blood', 'lint', 'json'],
    ['node', 'scripts/check-blood.mjs', 'js', 'json'],
    ['node', '--test', 'packages/json/test/json.test.mjs'],
    ['sh', '-c', "cd packages; blood test 'json.*' && echo done"],
    ['zsh', '-c', 'node scripts/check-blood.mjs check json'],
  ];
  for (const command of builds)
    assert.ok(needsTurn(command), command.join(' '));
  const others = [
    ['bloodjs', 'build', 'json', '--emit', 'js'],
    ['grep', '-r', 'blood', 'packages'],
    ['node', '-p', "fs.readdirSync('packages').join()"],
  ];
  for (const command of others)
    assert.ok(!needsTurn(command), command.join(' '));
});
