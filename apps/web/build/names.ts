/** Names for files that change, so that a browser can keep each of them forever. */
import { createHash } from 'node:crypto';
import { parse } from 'node:path';

/** `/assets/gt-logo-Jk3_x9aB.svg` for `gt-logo.svg` with this content. */
export function hashed(
  file: string,
  content: string | Uint8Array,
  folder = '/assets'
) {
  const { name, ext } = parse(file);
  const hash = createHash('sha256').update(content).digest('base64url');
  return `${folder}/${name}-${hash.slice(0, 8)}${ext}`;
}
