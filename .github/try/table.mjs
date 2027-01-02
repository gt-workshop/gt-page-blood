// Both apps on one machine, in turns: how long they take and how much memory they need. table.mjs ORIGINAL OURS ROUNDS [memory]
// ORIGINAL is the program of the Electron app, OURS the folder (or .app) of ours. Nobody sees either of them.
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { cpus, tmpdir, totalmem } from 'node:os';
import { join, resolve } from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as pause } from 'node:timers/promises';
import { programIn } from '../../apps/native/build/program.ts';
import { quit, say } from '../../apps/native/test/smoke/door.ts';
import { PROSE } from '../../tools/bench/draft.mjs';
const { _electron } = createRequire(resolve('apps/desktop/package.json'))('playwright-core');

const [original, ours, rounds = '2', part = 'speed,memory'] = process.argv.slice(2);
const METRICS = ['coldStart', 'typing', 'initialGrade', 'regrade', 'reopen'];
console.log(`${cpus()[0].model} (${cpus().length}), ${(totalmem() / 2 ** 30).toFixed(0)} GB, ${process.platform} ${process.arch}`);

const run = (args, env) => {
  const { stdout, stderr, status } = spawnSync(process.execPath, args, { encoding: 'utf8', env: { ...process.env, ...env }, maxBuffer: 2 ** 26 });
  const from = stdout.indexOf('{');
  if (from < 0) { console.log(`ended with ${status}: ${stdout}\n${stderr}`.slice(0, 4000)); return undefined; }
  return JSON.parse(stdout.slice(from));
};
const kinds = {
  original: () => run(['apps/desktop/bench/run.mjs', '--target', 'desktop', '--runs', '3', '--json', '--executable', original])?.results,
  ours: () => run(['tools/bench/run.mjs', '--only', 'app', '--runs', '3', '--json'], { APP: ours })?.results.app,
};
const found = { original: [], ours: [] };
if (part.includes('speed')) {
  for (let i = 0; i < Number(rounds); i++)
    for (const kind of i % 2 ? ['ours', 'original'] : ['original', 'ours']) {
      const rows = kinds[kind]();
      if (!rows) continue;
      found[kind].push(rows);
      console.log(`${kind.padEnd(9)} ${METRICS.map((name) => { const row = rows.find((one) => one.metric === name); return `${name} ${name === 'typing' ? `median ${row.median} p95 ${row.p95}` : row.median}`; }).join(', ')}`);
    }
  const middle = (kind, name, what) => { const all = found[kind].map((rows) => rows.find((one) => one.metric === name)[what]).sort((a, b) => a - b); return all.length ? ((all[Math.floor((all.length - 1) / 2)] + all[Math.ceil((all.length - 1) / 2)]) / 2).toFixed(1) : '-'; };
  console.log('\n| | The original | Ours |\n|---|---:|---:|');
  for (const [name, what, words] of [['coldStart', 'median', 'Start'], ['typing', 'median', 'A letter, median'], ['typing', 'p95', 'A letter, 95th percentile'], ['initialGrade', 'median', 'First grade'], ['regrade', 'median', 'Grade after a change'], ['reopen', 'median', 'Opening again']])
    console.log(`| ${words} | ${middle('original', name, what)} | ${middle('ours', name, what)} |`);
}

/** All programs that belong to this one. */
function family(pid) {
  const text = process.platform === 'win32'
    ? execFileSync('powershell', ['-NoProfile', '-Command', 'Get-CimInstance Win32_Process | ForEach-Object { "$($_.ProcessId) $($_.ParentProcessId)" }'], { encoding: 'utf8' })
    : execFileSync('ps', ['-axo', 'pid=,ppid='], { encoding: 'utf8' });
  const all = text.trim().split(/\r?\n/).map((line) => line.trim().split(/\s+/).map(Number));
  const own = [pid];
  for (let i = 0; i < own.length; i++) own.push(...all.filter(([, parent]) => parent === own[i]).map(([one]) => one));
  return own;
}
/** What the system's own list of programs shows for them, in MB: shared memory counts once. */
function memory(pid) {
  const own = family(pid);
  let bytes = 0;
  if (process.platform === 'win32') {
    const text = execFileSync('powershell', ['-NoProfile', '-Command', `Get-CimInstance Win32_PerfFormattedData_PerfProc_Process | Where-Object { @(${own.join(',')}) -contains $_.IDProcess } | ForEach-Object { $_.WorkingSetPrivate }`], { encoding: 'utf8' });
    bytes = text.trim().split(/\r?\n/).reduce((sum, one) => sum + Number(one), 0);
  } else if (process.platform === 'linux') {
    for (const one of own) { try { bytes += Number(/^Pss:\s+(\d+)/m.exec(execFileSync('sudo', ['cat', `/proc/${one}/smaps_rollup`], { encoding: 'utf8' }))[1]) * 1024; } catch { /* It has ended. */ } }
  } else {
    const text = execFileSync('footprint', own.flatMap((one) => ['-p', String(one)]), { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    for (const [, n, unit] of text.matchAll(/Footprint: ([\d.]+) (KB|MB|GB)/g)) bytes += Number(n) * { KB: 1024, MB: 2 ** 20, GB: 2 ** 30 }[unit];
  }
  return `${(bytes / 2 ** 20).toFixed(0)} MB in ${own.length}`;
}
const LENGTHS = [1, 50];
async function inOriginal(folder) {
  const app = await _electron.launch({ executablePath: original, env: { ...process.env, GT_PAGE_AUTOMATION: '1' }, args: [`--user-data-dir=${folder}`] });
  const page = await app.firstWindow(); page.setDefaultTimeout(60000);
  const editor = page.locator('.ProseMirror[contenteditable=true]'); await editor.focus();
  const said = [];
  let at = 0;
  for (const length of LENGTHS) {
    for (; at < length; at++) { if (at) await page.keyboard.press('Enter'); await page.keyboard.insertText(PROSE); }
    const words = `${(1000 * length).toLocaleString('en-US')}`;
    let count = ''; for (const end = Date.now() + 40000; Date.now() < end; await pause(200)) { const now = await page.locator('.word-count').textContent(); if (now === count && now.startsWith(words.slice(0, 2))) break; count = now; }
    await pause(5000); said.push(`${count}: ${memory(app.process().pid)}`);
  }
  await app.close();
  return said;
}
async function inOurs(folder) {
  const app = spawn(programIn(ours), [`--user-data-dir=${join(folder, 'GT Page')}`], { env: { ...process.env, GT_PAGE_AUTOMATION: '1' }, stdio: 'inherit' });
  const ended = once(app, 'exit'), home = join(folder, 'GT Page');
  const things = async () => { const text = await say(home, 'things'); return text ? JSON.parse(text) : []; };
  for (const end = Date.now() + 20000; Date.now() < end && !(await things()).some(({ role, h }) => role === 'Article' && h > 0); ) await pause(20);
  await say(home, `copy ${PROSE}`);
  const said = [];
  let at = 0;
  for (const length of LENGTHS) {
    for (; at < length; at++) { if (at) await say(home, 'key Enter'); await say(home, 'key Mod+v'); await say(home, 'version'); }
    let count = ''; for (const end = Date.now() + 40000; Date.now() < end; await pause(200)) { const now = (await things()).find(({ name }) => / words$/.test(name))?.name ?? ''; if (now === count && now.startsWith(String(length))) break; count = now; }
    await pause(5000); said.push(`${count}: ${memory(app.pid)}`);
  }
  await quit(home); await ended;
  return said;
}
if (part.includes('memory')) for (const [name, use] of [['original', inOriginal], ['ours', inOurs]]) {
  const folder = mkdtempSync(join(tmpdir(), 'gt-page-memory-'));
  try { console.log(`memory, ${name}: ${(await use(folder)).join('; ')}`); } catch (why) { console.log(`memory, ${name}: NOT MEASURED, ${why.stack}`); }
  rmSync(folder, { recursive: true, force: true, maxRetries: 5 });
}
