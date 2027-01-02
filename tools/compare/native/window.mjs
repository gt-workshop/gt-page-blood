// A native window that nobody sees, in a program that does what it is told: see packages/page/native/trial.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { HERE } from '../systems.mjs';

const PATIENCE = 240_000;
/** What Settings says about the app and its grader. */
const VERSIONS = ['apps/page', 'npm/grader'].map(
  (path) =>
    JSON.parse(
      readFileSync(
        new URL(`../../../${path}/package.json`, import.meta.url),
        'utf8'
      )
    ).version
);

/** What a scene can say that the system prefers, in the words of Playwright, and a native window hears of too. */
export const PREFERENCES = ['forcedColors', 'colorScheme', 'reducedMotion'];
/** The same in the words of the window. Chrome without a window has one contrast theme for light pages and one for dark ones. */
export const preferred = ({ forcedColors, colorScheme, reducedMotion }) => ({
  contrast: forcedColors === 'active' ? (colorScheme ?? 'light') : 'none',
  still: reducedMotion === 'reduce',
});

/** What a window that nobody sees has to be told on this system, so that it is like every other one. */
function surroundings(resources) {
  // Otherwise its letters have no colored edges, whatever Windows says.
  if (HERE === 'windows') return { BLOOD_UI_CLEARTYPE: '1' };
  if (HERE !== 'linux') return {};
  // A computer without a graphics card has no driver for one, and the app brings one along that draws with the processor.
  // Here every window takes that, so that pictures are the same on all computers.
  const folder = join(resources, 'vulkan');
  const driver = join(folder, 'vk_swiftshader_icd.json');
  return {
    VK_DRIVER_FILES: driver,
    VK_ICD_FILENAMES: driver,
    LD_LIBRARY_PATH: folder,
  };
}

export class NativeWindow {
  #waiting = [];

  /**
   * `home` is the folder with what belongs to the person, see ./home.mjs, and `world` the address of a ./world.mjs. `scale`
   * is how many pixels the window has to a point, `hasBars` says whether its scroll bars stay, and `media` what the system
   * prefers. If it `isHeard`, the person uses a screen reader.
   */
  constructor({
    program,
    resources,
    home,
    size,
    world = '',
    scale = 2,
    hasBars,
    isSafe,
    media = {},
    isHeard,
  }) {
    const { contrast, still } = preferred(media);
    this.child = spawn(
      program,
      [
        ...[resources, home, ...size.map(String), ...VERSIONS, world],
        `--scale=${scale}`,
        ...(hasBars ? ['--bars'] : []),
        `--contrast=${contrast}`,
        ...(still ? ['--still'] : []),
        ...(isSafe ? ['--safe'] : []),
        ...(isHeard ? ['--heard'] : []),
      ],
      {
        env: {
          ...process.env,
          TZ: 'America/New_York',
          ...surroundings(resources),
        },
      }
    );
    this.problems = '';
    this.child.stderr.on('data', (text) => (this.problems += text));
    this.child.stdin.on('error', () => {});
    createInterface({ input: this.child.stdout }).on('line', (line) =>
      this.#waiting.shift()?.resolve(JSON.parse(line))
    );
    this.child.on('close', (code, signal) => {
      this.isGone = `The window is gone (${signal ?? code}). ${this.problems}`;
      for (const { reject } of this.#waiting.splice(0))
        reject(new Error(this.isGone));
    });
  }

  /** Gives an order, and waits until the window has obeyed. */
  async ask(order) {
    if (this.isGone) throw new Error(this.isGone);
    const { promise, resolve, reject } = Promise.withResolvers();
    this.#waiting.push({ resolve, reject });
    this.child.stdin.write(`${JSON.stringify(order)}\n`);
    const late = setTimeout(() => {
      reject(new Error(`No answer to ${JSON.stringify(order)}`));
      this.child.kill();
    }, PATIENCE);
    const began = performance.now();
    return promise.finally(() => {
      clearTimeout(late);
      const took = performance.now() - began;
      if (took > 150) console.error(`TOOK ${took.toFixed(0)} ms: ${JSON.stringify(order).slice(0, 90)}`);
    });
  }

  /** Tells the window what the system would tell it. */
  post = (kind, mods = 0, a = 0, b = 0) =>
    this.ask({ post: [kind, mods, Math.round(a), Math.round(b)] });

  /** Ends the program, and waits until it's gone. */
  async close() {
    this.child.stdin.end();
    if (!this.isGone) await once(this.child, 'close');
  }
}
