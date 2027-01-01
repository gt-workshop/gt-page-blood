/**
 * Opens the app that `pnpm dev` built last. What it is started with goes on to
 * the app, such as `pnpm start --safe`.
 */
import { existsSync } from 'node:fs';
import { lastApp } from './build/app.ts';
import { open } from './build/open.ts';

const path = lastApp();
if (existsSync(path)) open(path);
else {
  console.error('There is no app yet. `pnpm dev` builds and opens it.');
  process.exitCode = 1;
}
