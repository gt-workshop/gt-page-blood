/** Where things are. */
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** This app, `apps/web`. */
export const app = fileURLToPath(new URL('..', import.meta.url));
/** The repository. */
export const root = fileURLToPath(new URL('../../..', import.meta.url));
/** Everything that is built. */
export const dist = join(app, 'dist');
/** What builds keep for the next ones, as `tools/bloodjs/kept.mjs` does too. */
export const cache =
  process.env.GT_PAGE_CACHE ?? join(homedir(), '.cache/gt-page');
