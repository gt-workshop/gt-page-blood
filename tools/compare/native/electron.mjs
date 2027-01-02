// The original's own Electron, for Linux and Windows. There letters get their edges, their widths and their height from the
// desktop, and a browser that nobody sees has none. A Mac draws the same ones in every program.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const require = createRequire(
  new URL('../../../apps/desktop/package.json', import.meta.url)
);
const WINDOW = fileURLToPath(new URL('electron/window.mjs', import.meta.url));

/**
 * Starts a program that can have one window. Gives it with the address at which Playwright can talk to it, and a function for
 * everything else, which waits until that is done: see electron/window.mjs.
 */
function start(folder, scale, hasBars) {
  const args = [
    '--remote-debugging-port=0',
    `--user-data-dir=${folder}`,
    `--force-device-scale-factor=${scale}`,
    '--lang=en-US',
    // Ubuntu lets no program without a profile of its own make a sandbox.
    '--no-sandbox',
    '--disable-partial-raster',
    '--disable-smooth-scrolling',
    '--host-resolver-rules=MAP localhost localhost, MAP * ~NOTFOUND',
    ...(hasBars ? [] : ['--hide-scrollbars']),
  ];
  const program = spawn(require('electron'), [...args, WINDOW], {
    env: { ...process.env, TZ: 'America/New_York' },
    stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
  });
  let said = '';
  const address = new Promise((found) => {
    program.stderr.setEncoding('utf8').on('data', (text) => {
      said += text;
      const [, address] = said.match(/^DevTools listening on (\S+)/m) ?? [];
      if (address) found(address);
    });
  });
  const hasEnded = new Promise((_, failed) => {
    program.on('error', failed);
    program.on('exit', () => failed(new Error(`Electron has ended: ${said}`)));
  });
  hasEnded.catch(() => {});
  const both = Promise.all([address, once(program, 'message')]);
  const order = async (what, options) => {
    program.send({ order: what, ...options });
    const [{ said }] = await Promise.race([once(program, 'message'), hasEnded]);
    return said;
  };
  return Promise.race([both, hasEnded]).then(([address]) => ({
    program,
    address,
    order,
  }));
}

/**
 * Runs in the page before anything else, and notes whether the pointer is the one for what is below the mouse. Playwright
 * drags without the system, so there the pointer stays as it was until the mouse moves freely again. Chromium doesn't look
 * again below a mouse at rest while the window is behind others or has got another size, and a new page doesn't know yet
 * where the mouse is.
 */
function followPointer() {
  // Only the events of a pointer have parts of a pixel.
  const placeOf = ({ clientX, clientY }) =>
    `${Math.floor(clientX)} ${Math.floor(clientY)}`;
  let places = new Set();
  const lose = () => {
    window.__isPointed = false;
  };
  const move = (event) => {
    // Chromium makes such an event up when something else comes below the mouse.
    if (!window.__isPointed && places.has(placeOf(event))) return;
    places = new Set([placeOf(event)]);
    window.__isPointed = true;
  };
  const drag = (event) => {
    places.add(placeOf(event));
    lose();
  };
  // A page can also drag something by itself.
  let isPulling = false;
  const pull = ({ buttons }) => {
    isPulling = buttons !== 0;
  };
  const release = (event) => isPulling && drag(event);
  addEventListener('mousemove', move, true);
  addEventListener('pointermove', pull, true);
  addEventListener('pointerup', release, true);
  for (const type of ['dragstart', 'dragenter', 'dragover', 'drop', 'dragend'])
    addEventListener(type, drag, true);
  addEventListener('resize', lose);
  addEventListener('blur', ({ target }) => target === window && lose());
}

/**
 * Something like a browser of Playwright's, whose contexts have one page each. Every context that is open has a program for
 * itself, and the next one takes it over. All of them have the clipboard of the computer, so only one scene can play at a
 * time.
 */
export function electron(chromium, scale, hasBars) {
  const folder = mkdtempSync(join(tmpdir(), 'electron-'));
  const programs = [];
  const free = [];
  let count = 0;
  return {
    async newContext({
      viewport = { width: 400, height: 300 },
      ...media
    } = {}) {
      let own = free.pop();
      if (!own) {
        own = await start(
          join(folder, `${programs.length}`),
          ...[scale, hasBars]
        );
        programs.push(own.program);
      }
      const name = `scene-${count++}`;
      await own.order('open', { name, ...viewport });
      const browser = await chromium.connectOverCDP(own.address);
      const [context] = browser.contexts();
      const find = () =>
        context.pages().find((page) => page.url() === `about:blank#${name}`);
      while (!find()) await setTimeout(20);
      const page = find();
      await page.emulateMedia({
        colorScheme: media.colorScheme ?? 'light',
        reducedMotion: media.reducedMotion ?? 'no-preference',
        forcedColors: media.forcedColors ?? 'none',
      });
      await page.setViewportSize(viewport);
      page.turnWindow = (isOn) => own.order(isOn ? 'focus' : 'blur');
      page.pdf = ({ format }) => own.order('print', { pageSize: format });
      await page.addInitScript(followPointer);
      page.pointer = async () =>
        (await page.evaluate(() => window.__isPointed))
          ? own.order('pointer')
          : undefined;
      context.newPage = async () => page;
      context.close = async () => {
        await browser.close();
        free.push(own);
      };
      return context;
    },
    async newPage(options) {
      const context = await this.newContext(options);
      const page = await context.newPage();
      page.close = () => context.close();
      return page;
    },
    async close() {
      for (const program of programs) program.kill();
      // Windows holds on to files for a moment after a program has ended.
      rmSync(folder, { recursive: true, force: true, maxRetries: 9 });
    },
  };
}
