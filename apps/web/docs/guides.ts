/** The guides, read from their Markdown. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { root } from '../build/folders.ts';
import { color } from './colors.ts';

const folder = join(root, 'apps/docs/content');

export async function readGuides() {
  const { PLACES, Place_file, readGuide } = await import('#blood/docs/docs.js');
  return PLACES.map((place) => {
    const file = Place_file(place);
    const text = readFileSync(join(folder, file), 'utf8');
    return readGuide(place, text, color);
  });
}
