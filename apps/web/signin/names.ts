/** The names that Google knows GT Page by, for the scripts. None of them is secret. */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { root } from '../build/folders.ts';

/** They come from the environment, or from the files of the original. `GOOGLE.md` there says how to get them. */
export function google() {
  for (const file of ['.env.local', '.env']) {
    const path = join(root, 'apps/page', file);
    if (existsSync(path)) process.loadEnvFile(path);
  }
  const { env } = process;
  return {
    client: env.VITE_GOOGLE_CLIENT_ID ?? '',
    desktopClient: env.VITE_GOOGLE_DESKTOP_CLIENT_ID ?? '',
    project: env.VITE_GOOGLE_APP_ID ?? '',
    key: env.VITE_GOOGLE_API_KEY ?? '',
  };
}
