// What the pointer looks like over each thing in both installed apps, one after the other, with the same moves of a real mouse:
//   pointers.mjs ORIGINAL OURS OUT
// Where things are comes from the original's page. Ours has to have them in the same places.
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { setTimeout as pause } from 'node:timers/promises';

const [original, ours, out] = process.argv.slice(2);
const isWindows = process.platform === 'win32';
mkdirSync(out, { recursive: true });
const began = performance.now();
const log = (...words) => console.log(`${((performance.now() - began) / 1000).toFixed(2).padStart(6)} s `, ...words);
const sh = (name, ...args) => spawnSync(name, args.map(String), { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).stdout?.trim() ?? '';

async function windows() {
  const shell = spawn('powershell', ['-NoProfile', '-NoLogo', '-ExecutionPolicy', 'Bypass', '-File', resolve(import.meta.dirname, 'hands.ps1')], { stdio: ['pipe', 'pipe', 'inherit'] });
  const lines = createInterface({ input: shell.stdout })[Symbol.asyncIterator]();
  const answer = async () => { const said = []; for (;;) { const { value, done } = await lines.next(); if (done || value === '<<ready>>') return said.join('\n').trim(); said.push(value); } };
  await answer();
  const tell = async (what) => { shell.stdin.write(`${what}\n`); const said = await answer(); if (said.includes('NOT DONE')) log(what, said); return said; };
  log(await tell(`. '${resolve(import.meta.dirname, 'pointer.ps1')}'`));
  let w = '';
  return {
    at: (x, y) => tell(`[Hand]::SetCursorPos(${Math.round(x)}, ${Math.round(y)}) | Out-Null`),
    down: () => tell('[Hand]::mouse_event(2, 0, 0, 0, [UIntPtr]::Zero)'),
    up: () => tell('[Hand]::mouse_event(4, 0, 0, 0, [UIntPtr]::Zero)'),
    async middle() { await tell('[Hand]::mouse_event(32, 0, 0, 0, [UIntPtr]::Zero)'); await pause(50); await tell('[Hand]::mouse_event(64, 0, 0, 0, [UIntPtr]::Zero)'); },
    escape: () => tell(`keys '{ESC}'`),
    home: () => tell(`keys '^{HOME}'`),
    async paste(text) { await tell(`Set-Clipboard -Value ([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${Buffer.from(text).toString('base64')}')))`); await tell(`keys '^v'`); },
    look: (name) => tell(`picture '${resolve(out, name)}.png'`),
    pointer: (name) => tell(`pointer '${resolve(out, name)}.png'`),
    async window() {
      for (let i = 0; i < 80; i++) { w = (await tell('window')).split(' ')[1]?.trim() ?? ''; if (w) break; await pause(500); }
      await pause(2500); await tell(`[Hand]::SetForegroundWindow([IntPtr]${w}) | Out-Null`); await pause(300);
      const [x, y, width, height] = (await tell(`place ${w}`)).split(' ').map(Number); return { x, y, width, height };
    },
    end: () => shell.stdin.end(),
  };
}
function linux() {
  return {
    at: (x, y) => sh('xdotool', 'mousemove', Math.round(x), Math.round(y)), down: () => sh('xdotool', 'mousedown', 1), up: () => sh('xdotool', 'mouseup', 1), escape: () => sh('xdotool', 'key', 'Escape'), home: () => sh('xdotool', 'key', 'ctrl+Home'),
    async paste(text) { spawnSync('xclip', ['-selection', 'clipboard'], { input: text, stdio: ['pipe', 'ignore', 'ignore'] }); await pause(200); sh('xdotool', 'key', 'ctrl+v'); },
    look: (name) => sh('scrot', '-p', '-o', `${resolve(out, name)}.png`),
    pointer(name) { const file = `${resolve(out, name)}.pam`; const said = sh(resolve(import.meta.dirname, 'pointer-x'), file); return said; },
    async window() {
      let id = ''; for (let i = 0; i < 80 && !id; i++) { id = sh('xdotool', 'search', '--onlyvisible', '--name', 'GT Page').split('\n').at(-1) ?? ''; if (!id) await pause(500); }
      await pause(2500); sh('xdotool', 'windowactivate', '--sync', id);
      const said = sh('xwininfo', '-id', id), of = (name) => Number(said.match(new RegExp(`${name}:\\s+(-?\\d+)`))[1]);
      return { x: of('Absolute upper-left X'), y: of('Absolute upper-left Y'), width: of('Width'), height: of('Height') };
    },
    end() {},
  };
}
const hands = isWindows ? await windows() : linux();
const FILM = 'https://media.w3.org/2010/05/sintel/trailer.mp4';
const TEXT = `A line of plain words with [a link to somewhere](https://example.com/there) in it.\n\n<Callout title="Mind">\n  Some words in a box.\n</Callout>\n\n<Video src="${FILM}" />\n\n<Custom name="one">\n  Words in something else.\n</Custom>\n\n${Array.from({ length: 30 }, (_, i) => `Line ${i} of what comes at the end.`).join('\n\n')}\n`;
const places = {}, seen = { original: {}, ours: {} };

async function play(whose) {
  const folder = mkdtempSync(join(tmpdir(), 'gt-page-pointers-'));
  let app, page;
  if (whose === 'original') {
    const { _electron } = createRequire(resolve('apps/desktop/package.json'))('playwright-core');
    app = await _electron.launch({ executablePath: original, args: [`--user-data-dir=${join(folder, 'GT Page')}`], timeout: 90000 });
    page = await app.firstWindow(); page.setDefaultTimeout(20000); await page.waitForSelector('.ProseMirror');
  } else { app = spawn(ours, [`--user-data-dir=${join(folder, 'GT Page')}`], { stdio: 'inherit' }); app.on('exit', (code, signal) => log('our app ended', code ?? signal)); }
  const from = await hands.window();
  // The bar with the menus is a part of the window, above the page.
  const inner = page ? await page.evaluate(() => innerHeight) : places.inner;
  places.inner = inner;
  const top = from.height - inner;
  log(whose, JSON.stringify(from), 'the page begins', top, 'further down');
  let last = [from.width / 2, from.height / 2];
  const go = async ([x, y]) => { const [a, b] = last; for (let i = 1; i <= 8; i++) await hands.at(from.x + a + ((x - a) * i) / 8, from.y + top + b + ((y - b) * i) / 8); last = [x, y]; await pause(120); };
  const click = async (at) => { await go(at); await hands.down(); await pause(50); await hands.up(); await pause(150); };
  /** Where this is, in the page. `find` runs in the original's page. */
  const at = async (name, find, ...words) => { if (page) places[name] = await page.evaluate(find, ...words); if (!places[name]) log(whose, 'IS NOWHERE:', name); return places[name] ?? [5, 5]; };
  const middle = (selector) => { const b = document.querySelector(selector)?.getBoundingClientRect(); return b && [b.x + b.width / 2, b.y + b.height / 2]; };
  const look = async (name, ms = 350) => { await pause(ms); const said = await hands.pointer(`${whose}-${name.replaceAll(' ', '-')}`); seen[whose][name] = said; log(whose.padEnd(9), name.padEnd(40), said); };

  await click([from.width / 2, 300]); await hands.paste(TEXT); await pause(1500); await hands.home(); await pause(600); await hands.look(`${whose}-screen-1-pasted`);
  const letters = (words) => { const walk = document.createTreeWalker(document.querySelector('.ProseMirror'), NodeFilter.SHOW_TEXT); while (walk.nextNode()) { const n = walk.currentNode.data.indexOf(words); if (n >= 0) { const r = document.createRange(); r.setStart(walk.currentNode, n); r.setEnd(walk.currentNode, n + words.length); const b = r.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; } } };
  await go(await at('words', letters, 'plain')); await look('words');
  const [x, y] = places.words; await go([x, y + 400]); await look('below the text');
  await go(await at('link', letters, 'link')); await look('a link');
  await go(await at('button', middle, '.toolbar button:not(:disabled)')); await look('a button of the bar');
  await go(await at('off', middle, '.toolbar button:disabled')); await look('a button that is off');
  await go(await at('size', middle, '.toolbar input')); await look('the field for the size');
  await go(await at('edge', middle, '.sidebar-handle, .resize-handle, [role=separator]')); await look('the edge of the library');
  await go(await at('name', () => { const b = document.querySelector('.document-row:not(:has([aria-current])) > button')?.getBoundingClientRect(); return b && [b.x + b.width / 2, b.y + b.height / 2]; })); await look('a document');
  await go(await at('grip', () => { const b = document.querySelector('.document-row:not(:has([aria-current])) .document-grip')?.getBoundingClientRect(); return b && [b.x + b.width / 2, b.y + b.height / 2]; })); await look('the icon of a document'); await hands.look(`${whose}-screen-2-icon`);
  await hands.down(); await look('the icon is held');
  const [gx, gy] = places.grip ?? [50, 405]; await go([gx + 2, gy + 9]); await look('and pulled a little'); await go([gx + 4, gy + 40]); await look('and pulled further'); await hands.look(`${whose}-screen-3-pulled`);
  await go([gx + 300, gy + 60]); await look('and out of the library'); await go([gx + 4, gy + 30]); await look('and back in it');
  await hands.up(); await look('and dropped', 700); await hands.look(`${whose}-screen-4-dropped`);
  await go(await at('box', letters, 'Some words')); await look('words in a component');
  await go(await at('handle', middle, '.jsx-grip')); await look('the grip of a component'); await hands.down(); await look('the grip is held'); await hands.up(); await hands.look(`${whose}-screen-5-grip`);
  await go(places.box); await pause(300);
  await click(await at('source', () => { const b = document.querySelector('button[aria-label*="JSX source"], button[title*="JSX source"]')?.getBoundingClientRect(); return b && [b.x + b.width / 2, b.y + b.height / 2]; })); await pause(900);
  const field = (part) => { const b = [...document.querySelectorAll('textarea')].find((one) => one.offsetParent)?.getBoundingClientRect(); return b && (part === 'corner' ? [b.right - 6, b.bottom - 6] : [b.x + b.width / 2, b.y + b.height / 2]); };
  await go(await at('field', field, 'middle')); await look('a field with several lines');
  await go(await at('corner', field, 'corner')); await look('the corner of this field'); await hands.look(`${whose}-screen-5-source`);
  await hands.down(); await look('the corner is held'); await hands.up(); await hands.escape(); await pause(600);
  await click(await at('readability', () => { const b = [...document.querySelectorAll('button')].find((one) => /^(Readability|Grade )/.test(one.textContent.trim()))?.getBoundingClientRect(); return b && [b.x + b.width / 2, b.y + b.height / 2]; })); await pause(500);
  const named = (words) => { const b = [...document.querySelectorAll('button')].find((one) => one.textContent.trim() === words)?.getBoundingClientRect(); return b && [b.x + b.width / 2, b.y + b.height / 2]; };
  await click(await at('rules', named, 'Manage rules')); await pause(900);
  await go(await at('title', () => { const e = document.querySelector('dialog[open] h1, dialog[open] h2'); if (!e) return; const r = document.createRange(); r.selectNodeContents(e); const b = r.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; })); await look('the title of a dialog');
  await go(await at('switch', middle, "dialog[open] [role='switch']")); await look('a switch');
  await go(await at('thumb', () => { const one = document.querySelector('.difficulty-slider input'); if (!one) return; const b = one.getBoundingClientRect(), thumb = parseFloat(getComputedStyle(one).getPropertyValue('--thumb')) || 16, part = (one.value - (one.min || 0)) / ((one.max || 100) - (one.min || 0)); return [b.x + thumb / 2 + part * (b.width - thumb), b.y + b.height / 2]; })); await look('the thumb of the slider'); await hands.look(`${whose}-screen-6-thumb`);
  await hands.down(); await look('the thumb is held'); await hands.up(); await hands.escape(); await pause(500); await hands.escape(); await pause(500); await hands.look(`${whose}-screen-6-closed`);

  const play = await at('play', middle, '.jsx-play'); await click(play);
  for (let i = 0; i < 40; i++) { await pause(300); if (page ? await page.evaluate(() => (document.querySelector('video')?.currentTime ?? 0) > 0.3) : i > 12) break; }
  const film = await at('film', middle, 'video'); await go([film[0] - 20, film[1] - 30]); await go(film); await look('a film, right after a move'); await hands.look(`${whose}-screen-7-film`);
  await look('a film, after a rest', 4000); await hands.look(`${whose}-screen-8-rest`);
  await go([film[0] + 15, film[1] + 10]); await look('a film, after another move'); await look('a film, after another rest', 4000);
  await go(places.words); await look('words, after the film');
  if (isWindows) {
    const [mx, my] = places.words, from = [mx, my + 120];
    await go(from); await hands.middle(); await look('the button in the middle scrolls');
    for (const [name, dx, dy] of [['down', 0, 40], ['down and to the right', 60, 60], ['to the right', 60, 0], ['up and to the left', -60, -60], ['up', 0, -40]]) { await go([from[0] + dx, from[1] + dy]); await look(`it scrolls ${name}`); }
    await hands.look(`${whose}-screen-9-scrolls`);
    await hands.down(); await hands.up(); await pause(300); await go(from); await look('it has stopped');
  }
  await hands.look(`${whose}-screen-9-end`);
  if (page) await app.close().catch(() => {}); else app.kill();
  await pause(2500);
}
for (const whose of ['original', 'ours']) try { await play(whose); } catch (why) { log(whose, 'STOPPED:', why.stack); await hands.look(`${whose}-screen-stopped`); }
hands.end();
console.log('\n| Where | The original | Ours | |\n|---|---|---|---|');
let different = 0;
for (const name of new Set([...Object.keys(seen.original), ...Object.keys(seen.ours)])) { const [a, b] = [seen.original[name], seen.ours[name]]; const isSame = a?.replace(/^"[^"]*"/, '') === b?.replace(/^"[^"]*"/, ''); if (!isSame) different++; console.log(`| ${name} | ${a} | ${b} | ${isSame ? 'the same' : 'DIFFERENT'} |`); }
console.log(`\n${different} different`);
process.exit(0);
