/**
 * Builds the app as it is now and opens it. What it is started with goes on
 * to the app, such as `pnpm dev --safe`.
 */
import { makeFolder, makeLocalMacApp } from './build/app.ts';
import { open } from './build/open.ts';
import { HERE } from './build/program.ts';

open(
  process.platform === 'darwin'
    ? await makeLocalMacApp(HERE, 'development')
    : await makeFolder(HERE)
);
