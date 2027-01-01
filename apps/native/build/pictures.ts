/** The pictures that GT Page's own screens name by their addresses. */
import { cpSync } from 'node:fs';
import { join } from 'node:path';
import { pictures } from '../../web/page/pictures.ts';
import { publicFiles } from './folders.ts';

export async function writePictures(folder: string) {
  for (const name of ['gt-logo.svg', 'landscape.svg'])
    cpSync(join(publicFiles, name), join(folder, name));
  const drawn = await pictures();
  cpSync(drawn.get('/celsus.png')!, join(folder, 'celsus.png'));
}
