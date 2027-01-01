// The versions of GT Page that can be measured. `start` gets one ready and gives
//
//   measure()    one run in a fresh profile: { coldStart, typing: [..], initialGrade, regrade, reopen }, in milliseconds,
//                and more lists or numbers by the names in report.mjs
//   stop()       ends what `start` has begun
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { APP } from '../../apps/native/test/smoke/door.ts';
import { Built, serve } from '../../apps/web/serve/server.ts';
import { measure as inWindow } from './window.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
/** Only this needs Chrome and a built `gt-grader`. */
const inPage = async (url) => (await import('./page.mjs')).measure(url);

export const VERSIONS = {
  ours: {
    isOurs: true,
    async start() {
      const folder = join(root, 'apps/web/dist/page');
      assert.ok(existsSync(folder), 'Run `pnpm build:web` first');
      const built = Promise.resolve(new Built(folder));
      const server = serve(() => built).listen(0, 'localhost');
      await new Promise((ready) => server.once('listening', ready));
      const url = `http://localhost:${server.address().port}/`;
      return {
        measure: () => inPage(url),
        stop: () => new Promise((done) => server.close(done)),
      };
    },
  },
  app: {
    isOurs: true,
    async start() {
      assert.ok(existsSync(APP), 'Run `pnpm build:desktop` first');
      return { measure: () => inWindow(APP), stop() {} };
    },
  },
  original: {
    isOurs: false,
    async start() {
      const folder = join(root, 'apps/page');
      assert.ok(
        existsSync(join(folder, 'dist')),
        'Run `pnpm original:build:web` first'
      );
      const { preview } = createRequire(join(folder, 'package.json'))('vite');
      // Its server looks for its files from where it was started.
      const cwd = process.cwd();
      process.chdir(folder);
      const server = await preview({
        preview: { host: 'localhost', port: 0 },
        logLevel: 'error',
      });
      const [url] = server.resolvedUrls.local;
      return {
        measure: () => inPage(url),
        async stop() {
          await server.close();
          process.chdir(cwd);
        },
      };
    },
  },
};
