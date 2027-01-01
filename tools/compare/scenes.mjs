// All scenes, in groups. A group is a file in ./scenes, which says what source files of the original it covers.
import { readdirSync } from 'node:fs';
import { basename } from 'node:path';

const folder = new URL('./scenes/', import.meta.url);

export async function loadScenes() {
  const files = readdirSync(folder)
    .filter((name) => name.endsWith('.mjs'))
    .sort();
  const groups = await Promise.all(
    files.map(async (name) => {
      const { scenes, covers } = await import(new URL(name, folder).href);
      const group = basename(name, '.mjs').replaceAll('-', ' ');
      return scenes.map((scene) => ({ ...scene, group, covers, file: name }));
    })
  );
  const all = groups.flat();
  const names = new Set();
  for (const { group, name } of all) {
    const full = `${group} › ${name}`;
    if (names.has(full)) throw new Error(`Two scenes are called ${full}`);
    names.add(full);
  }
  return all;
}
