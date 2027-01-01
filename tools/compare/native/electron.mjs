// The original's own Electron, for Linux and Windows. There letters get their edges, their widths and their height from the
// desktop, and a browser that nobody sees has none. A Mac draws the same ones in every program.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(
  new URL('../../../apps/desktop/package.json', import.meta.url)
);
const WINDOW = fileURLToPath(new URL('electron/window.mjs', import.meta.url));

/** Starts a program with one window, and gives it with the address at which Playwright can talk to it. */
function start(args) {
  const program = spawn(require('electron'), args, {
    env: { ...process.env, TZ: 'America/New_York' },
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  return new Promise((found, failed) => {
    let said = '';
    program.stderr.setEncoding('utf8').on('data', (text) => {
      said += text;
      const [, address] = said.match(/^DevTools listening on (\S+)/m) ?? [];
      if (address) found({ program, address });
    });
    program.on('error', failed);
    program.on('exit', () => failed(new Error(`Electron has ended: ${said}`)));
  });
}

/**
 * Something like a browser of Playwright's. Each of its contexts is a program of its own with one window and one page. All
 * of them have the clipboard of the computer, so only one scene can play at a time.
 */
export function electron(chromium, scale, hasBars) {
  const folder = mkdtempSync(join(tmpdir(), 'electron-'));
  let count = 0;
  return {
    async newContext({
      viewport = { width: 400, height: 300 },
      ...media
    } = {}) {
      const { program, address } = await start([
        '--remote-debugging-port=0',
        `--user-data-dir=${join(folder, `${count++}`)}`,
        `--force-device-scale-factor=${scale}`,
        '--lang=en-US',
        // Ubuntu lets no program without a profile of its own make a sandbox.
        '--no-sandbox',
        '--disable-partial-raster',
        '--disable-smooth-scrolling',
        '--host-resolver-rules=MAP localhost localhost, MAP * ~NOTFOUND',
        ...(hasBars ? [] : ['--hide-scrollbars']),
        WINDOW,
        `${viewport.width}x${viewport.height}`,
      ]);
      const browser = await chromium.connectOverCDP(address);
      const [context] = browser.contexts();
      const page = context.pages()[0] ?? (await context.waitForEvent('page'));
      await page.emulateMedia({
        colorScheme: media.colorScheme ?? 'light',
        reducedMotion: media.reducedMotion ?? 'no-preference',
        forcedColors: media.forcedColors ?? 'none',
      });
      await page.setViewportSize(viewport);
      context.newPage = async () => page;
      context.close = async () => {
        const ended = new Promise((go) => program.on('exit', go));
        await browser.close();
        program.kill();
        await ended;
      };
      return context;
    },
    async close() {
      // Windows holds on to files for a moment after a program has ended.
      rmSync(folder, { recursive: true, force: true, maxRetries: 9 });
    },
  };
}
