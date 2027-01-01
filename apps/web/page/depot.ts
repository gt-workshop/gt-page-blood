/** Where gt.page gets the installers of the desktop app. */
import { lstatSync } from 'node:fs';
import { join } from 'node:path';
import type { Depot } from '#blood/site/site.js';

/** `built` is the folder with those that were built on this machine, when it has any to give. */
export const depot = (built: string | undefined): Depot => ({
  setting: (name) => process.env[name],
  size(file) {
    const found =
      built && lstatSync(join(built, file), { throwIfNoEntry: false });
    return found && found.isFile() ? found.size : 0;
  },
});
