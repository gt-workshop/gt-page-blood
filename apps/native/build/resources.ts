/** The files that the program reads while it runs, in its folder of resources. */
import { cpSync, globSync, mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, sep } from 'node:path';
import type { About } from './about.ts';
import { publicFiles, root } from './folders.ts';
import { withPlainFonts, writeFonts } from './fonts.ts';
import { run, runWith } from './run.ts';
import { joined, STYLES } from './styles.ts';

/** Fills a folder with everything that the program needs beside itself. */
export async function writeResources(folder: string, about: About) {
  const put = (from: string, to: string) =>
    cpSync(from, join(folder, to), { recursive: true });
  const inFolder = (name: string, pattern: string) => {
    for (const file of globSync(pattern, { cwd: publicFiles }))
      put(join(publicFiles, file), join(name, file));
  };
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, 'about.json'), JSON.stringify(about));
  // The stylesheets name these by their addresses. Inter is only for the pages of a sign-in, which bring their own.
  inFolder('', '{gt-logo,landscape}.svg');
  inFolder('', 'fonts/Katagami*.txt');
  await writeFonts(join(folder, 'fonts'));
  for (const [name, paths] of Object.entries(STYLES))
    writeFileSync(join(folder, name), withPlainFonts(joined(paths)));
  const script = join(root, 'packages/highlight/scripts/grammars.mjs');
  run(process.execPath, [script, join(folder, 'grammars')]);
  // What a browser shows while somebody signs in. None of the app's own packages is in there.
  const site = join(root, 'apps/web/build.ts');
  runWith({ ALONE: undefined }, process.execPath, [site, 'signin']);
  put(join(root, 'apps/web/dist/signin/static'), 'signin');
  put(join(publicFiles, 'fonts/Inter-OFL.txt'), 'signin/fonts/Inter-OFL.txt');
  writeLicenses(join(folder, 'licenses'));
}

/** Blood and what we have ported from others want their notes to come along. */
function writeLicenses(folder: string) {
  const put = (from: string, to: string) => cpSync(from, join(folder, to));
  put(join(root, 'LICENSE.md'), 'GT Page.md');
  for (const file of globSync('packages/**/LICENSE', { cwd: root })) {
    const [, ...names] = dirname(file).split(sep);
    put(join(root, file), `${names.join('.')}.txt`);
  }
  const blood = join(
    process.env.BLOOD_HOME ?? join(homedir(), '.blood'),
    'default'
  );
  put(join(blood, 'LICENSE'), 'Blood.txt');
  put(join(blood, 'THIRD-PARTY-NOTICES.md'), 'Blood, third parties.md');
  put(join(blood, 'UNICODE-LICENSE.txt'), 'Unicode.txt');
}
