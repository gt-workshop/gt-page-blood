/** Where things are. */
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** This app, `apps/web`. */
export const app = fileURLToPath(new URL('..', import.meta.url));
/** The repository. */
export const root = fileURLToPath(new URL('../../..', import.meta.url));
/** Everything that is built. */
export const dist = join(app, 'dist');
