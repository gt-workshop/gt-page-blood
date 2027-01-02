// How long the app takes to end right after the last letter, many times over, with a quiet and with a busy disk.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { closeSync, fsyncSync, mkdtempSync, openSync, readFileSync, readdirSync, rmSync, statSync, writeSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { programIn } from '../../apps/native/build/program.ts';
import { tell } from '../../apps/native/test/smoke/door.ts';
import { pageOf } from '../../apps/native/test/smoke/page.ts';

const [app, rounds, atOnce, busy] = process.argv.slice(2);
const program = programIn(app);
const times = [], flushes = [];
let bad = 0;
/** How long the disk takes for a small file. */
function flush(folder) {
  const start = performance.now();
  const file = openSync(join(folder, 'small'), 'w');
  writeSync(file, 'x'.repeat(4000)); fsyncSync(file); closeSync(file);
  return performance.now() - start;
}
async function once_(i) {
  const top = mkdtempSync(join(tmpdir(), 'leaving-'));
  const folder = join(top, 'GT Page');
  const began = performance.now();
  const child = spawn(program, [`--user-data-dir=${folder}`], { env: { ...process.env, GT_PAGE_AUTOMATION: '1' }, stdio: 'inherit' });
  const ended = once(child, 'exit').then(([code]) => code);
  const page = pageOf(folder);
  try { await page.find('Button', 'Welcome to GT Page · GT Page document'); } catch (error) {
    console.log(`${error.message}. It has ${JSON.stringify((await page.things()).map(({ role, name }) => `${role} ${name}`)).slice(0, 3000)}`);
    console.log(readdirSync(folder, { recursive: true }).join(' ').slice(0, 1500));
    process.exit(1);
  }
  const ready = performance.now();
  await tell(folder, 'choose New Document');
  await page.find('Button', 'Untitled · GT Page document');
  await page.type('Bread');
  const asked = performance.now();
  await tell(folder, 'choose Exit');
  const code = await ended;
  const end = performance.now();
  flushes.push(flush(top));
  times.push(end - asked);
  if (code !== 0) {
    bad++;
    const all = readdirSync(folder, { recursive: true, withFileTypes: true }).filter((one) => one.isFile());
    console.log(`round ${i}: code ${code}, ready after ${(ready - began).toFixed(0)}, new and typed ${(asked - ready).toFixed(0)}, ended after ${(end - asked).toFixed(0)} ms`);
    for (const one of all) { const path = join(one.parentPath, one.name); console.log(`   ${path.slice(folder.length)} ${statSync(path).size} ${new Date(statSync(path).mtimeMs).toISOString()} ${/Bread/.test(readFileSync(path, 'latin1')) ? 'has the text' : ''}`); }
    console.log(`   it is ${new Date().toISOString()}`);
  }
  rmSync(top, { recursive: true, maxRetries: 5, force: true });
}
let isOver = false;
const writers = Array.from({ length: Number(busy) }, async (_, w) => {
  const top = mkdtempSync(join(tmpdir(), 'busy-'));
  const text = Buffer.alloc(8 << 20, 'y');
  const { open } = await import('node:fs/promises');
  for (let n = 0; !isOver; n = (n + 1) % 8) { const file = await open(join(top, `${n}`), 'w'); await file.write(text); await file.sync(); await file.close(); }
  rmSync(top, { recursive: true, force: true });
});
let next = 0;
await Promise.all(Array.from({ length: Number(atOnce) }, async () => { while (next < Number(rounds)) await once_(next++); }));
isOver = true;
await Promise.all(writers);
const say = (name, list) => { list.sort((a, b) => a - b); const at = (q) => list[Math.min(list.length - 1, Math.floor(q * list.length))].toFixed(0); console.log(`${name}: ${list.length}, middle ${at(0.5)}, 90 % ${at(0.9)}, 99 % ${at(0.99)}, most ${at(1)} ms`); };
console.log(`== ${rounds} rounds, ${atOnce} at once, ${busy} writers: ${bad} ended with something unsaved`);
say('from Exit to the end', times); say('a small file to the disk', flushes);
process.exit(0);
