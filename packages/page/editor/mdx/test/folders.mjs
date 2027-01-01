// Where things are.
import { realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = fileURLToPath(new URL('../../../../..', import.meta.url));
/** The original. */
export const app = realpathSync(join(root, 'apps/page'));
/** The libraries for driving browsers and for putting modules together are installed for the desktop app. */
export const require = createRequire(join(root, 'apps/desktop/package.json'));
