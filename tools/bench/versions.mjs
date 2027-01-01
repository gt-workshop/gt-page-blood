// The versions of GT Page that can be measured. `start` gets one ready and gives
//
//   measure()    one run in a fresh profile: { coldStart, typing: [..], initialGrade, regrade, reopen }, in milliseconds,
//                and more lists or numbers by the names in report.mjs
//   stop()       ends what `start` has begun
//
// The native app gets an entry here that drives its window in its own way and gives the same numbers.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Built, serve } from '../../apps/web/serve/server.ts';
import { measure } from './page.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));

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
        measure: () => measure(url),
        stop: () => new Promise((done) => server.close(done)),
      };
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
        measure: () => measure(url),
        async stop() {
          await server.close();
          process.chdir(cwd);
        },
      };
    },
  },
};
