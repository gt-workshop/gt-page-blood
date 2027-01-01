// Whether the app's memory, its threads and what it has of the system grow: at rest, while somebody works, and when the page starts over.
import { execFileSync } from 'node:child_process';
import { setTimeout as pause } from 'node:timers/promises';
import { homeFor, start } from '../apps/native/test/smoke/door.ts';
import { pageOf } from '../apps/native/test/smoke/page.ts';

const ends: (() => unknown)[] = [];
const t = { after: (f: () => unknown) => ends.push(f) } as never;
const folder = homeFor(t);
const app = start(t, folder);
const page = pageOf(folder);
const id = app.program.pid!;
app.program.once('exit', (code, signal) => console.log('The app ended with', code, signal));
const isMac = process.platform === 'darwin';
const run = (program: string, ...args: string[]) => {
  try {
    return execFileSync(program, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 28 });
  } catch (error) {
    return String((error as { stdout?: string }).stdout ?? error);
  }
};
const WINDOWS = `
Add-Type 'using System; using System.Runtime.InteropServices; public static class Gui { [DllImport("user32.dll")] public static extern uint GetGuiResources(IntPtr p, uint kind); }'
$p = Get-Process -Id ${id}
"$([int]($p.PrivateMemorySize64 / 1KB)) KB, set $([int]($p.WorkingSet64 / 1KB)) KB, $($p.HandleCount) handles, $($p.Threads.Count) threads, GDI $([Gui]::GetGuiResources($p.Handle, 0)), USER $([Gui]::GetGuiResources($p.Handle, 1)), $([int]$p.TotalProcessorTime.TotalMilliseconds) ms"`;
function measure(what: string) {
  let said: string;
  if (isMac) {
    const whole = /phys_footprint: (\S+ \S+)/.exec(run('footprint', String(id)))?.[1] ?? /Footprint: (\S+ \S+)/.exec(run('footprint', String(id)))?.[1];
    const [rss, time] = run('ps', '-o', 'rss=,time=', '-p', String(id)).trim().split(/\s+/);
    const nodes = /All zones: (\d+) nodes \((\d+ bytes)\)/.exec(run('heap', '-s', String(id)));
    const threads = run('ps', '-M', '-p', String(id)).trim().split('\n').length - 1;
    const ports = run('lsof', '-p', String(id)).trim().split('\n').length - 1;
    said = `footprint ${whole}, rss ${rss} KB, ${nodes?.[1]} nodes in ${nodes?.[2]}, ${threads} threads, ${ports} files, ${time}`;
  } else said = run('pwsh', '-NoProfile', '-Command', WINDOWS).trim();
  console.log(`${new Date().toISOString().slice(14, 19)} ${what}: ${said}`);
}

try {
  await page.find('Button', 'Welcome to GT Page · GT Page document');
  await pause(5000);
  measure('has started');
  for (let i = 1; i <= 1; i++) {
    await pause(20_000);
    measure(`after ${i * 20} s of rest`);
    // An automatic run that hears nothing for two minutes ends.
    await app.tell('version');
  }
  await app.tell('choose New Document');
  await page.find('Button', 'Untitled · GT Page document');
  for (let i = 1; i <= 10; i++) {
    for (let k = 0; k < 20; k++) {
      await page.type('Rain falls. ');
      await page.press('Mod+A');
      await page.press('Mod+B');
      await app.tell('copy Snow');
      await app.tell('copied');
      await page.press('Mod+V');
      await app.tell('things');
      await app.tell('choose Zoom In');
      await app.tell('choose Actual Size');
      await page.click('Button', 'Settings');
      await page.find('Dialog', 'Settings');
      await page.press('Escape');
      await page.gone('Dialog', 'Settings');
      await app.tell('underlined');
      await page.press('Mod+A');
      await page.press('Backspace');
    }
    await pause(1500);
    measure(`after ${i * 20} rounds of work`);
  }
  for (let i = 1; i <= 8; i++) {
    for (let k = 0; k < 10; k++) {
      await app.tell('choose Reload');
      await page.find('Button', 'Settings');
    }
    await pause(1500);
    measure(`after ${i * 10} new starts of the page`);
  }
  await pause(40_000);
  measure('after 40 s of rest');
  await app.tell('version');
  if (isMac) console.log(run('leaks', '--groupByType', String(id)).slice(0, 30_000));
  console.log('ends with', await app.quit());
} catch (error) {
  console.log(error);
  process.exitCode = 1;
} finally {
  for (const end of ends.reverse()) await end();
}
