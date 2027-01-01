/** Pictures that are drawn when the site is built, out of others. */
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { Resvg } from '@resvg/resvg-js';
import { dist, root } from '../build/folders.ts';

const original = join(root, 'apps/page');
const LOGO = join(original, 'public/gt-logo.svg');
const ART = join(original, 'scripts/installerArt.ts');
const PHOTO = join(original, 'scripts/celsus.jpg');

/** Draws a picture, unless there is one that was made from the same files. */
async function drawn(
  name: string,
  from: string[],
  draw: () => Promise<string>
) {
  const hash = createHash('sha256');
  for (const file of from) hash.update(readFileSync(file));
  const folder = join(dist, 'pictures');
  const path = join(folder, `${hash.digest('hex').slice(0, 12)}-${name}`);
  if (existsSync(path)) return path;
  mkdirSync(folder, { recursive: true });
  const picture = new Resvg(await draw(), { font: { loadSystemFonts: false } });
  writeFileSync(path + '.new', picture.render().asPng());
  renameSync(path + '.new', path);
  return path;
}

const svg = (width: number, height: number, inside: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${inside}</svg>`;

/** The pictures by their address. */
export async function pictures() {
  return new Map([
    [
      // Screens that ask for consent crop the logo to a circle, or show it on black.
      '/oauth/logo.png',
      await drawn('logo.png', [LOGO], async () => {
        const mark = readFileSync(LOGO, 'utf8').replace(
          '<svg ',
          '<svg x="36" y="36" width="184" height="184" '
        );
        return svg(
          256,
          256,
          '<rect width="256" height="256" fill="white"/>' + mark
        );
      }),
    ],
    [
      // The library of Celsus, beside the guide to an installer.
      '/celsus.png',
      await drawn('celsus.png', [ART, PHOTO], async () => {
        const { libraryOfCelsus } =
          await import('../../page/scripts/installerArt.ts');
        return svg(220, 344, await libraryOfCelsus('right'));
      }),
    ],
  ]);
}
