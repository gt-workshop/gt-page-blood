// Writes the grammars of the installed Shiki as compact files, one for each, with their licenses.
//
//   node packages/highlight/scripts/grammars.mjs FOLDER
//   node packages/highlight/scripts/grammars.mjs --tables    writes `languages.blood` and `theme.blood` too
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { asked, pack } from './pack.mjs';
import { grammars } from './shiki.mjs';
import { languages, theme } from './tables.mjs';

/** The text of each file by the name of its grammar. */
export function files() {
  const rules = asked(grammars.values());
  return new Map(
    Array.from(grammars, ([name, grammar]) => [
      name,
      JSON.stringify(pack(grammar, [...(rules.get(grammar.scopeName) ?? [])])),
    ])
  );
}

if (import.meta.main) {
  const [folder] = process.argv.slice(2);
  if (folder === '--tables') {
    const here = fileURLToPath(new URL('..', import.meta.url));
    writeFileSync(join(here, 'languages.blood'), languages());
    writeFileSync(join(here, 'theme.blood'), theme());
  } else if (folder) {
    mkdirSync(folder, { recursive: true });
    for (const [name, text] of files())
      writeFileSync(join(folder, `${name}.json`), text);
    copyFileSync(
      new URL('../LICENSE', import.meta.url),
      join(folder, 'LICENSE')
    );
  } else {
    console.error('Say which folder the grammars go to.');
    process.exitCode = 1;
  }
}
