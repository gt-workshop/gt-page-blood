// Writes ../LICENSE: whose work the code, the grammars and the themes of this package are, and under which licenses.
//
//   node packages/highlight/scripts/licenses.mjs FOLDER
//
// The installed Shiki doesn't say that for each grammar, but the repository that its grammars come from does. FOLDER is a
// copy of it, from https://github.com/shikijs/textmate-grammars-themes, with Oniguruma's COPYING added.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { grammars } from './shiki.mjs';

const [folder] = process.argv.slice(2);
const read = (path) => readFileSync(join(folder, path), 'utf8');
const LINE = '-'.repeat(80);

/** The parts of a NOTICE file: the names of the files, which license they have, and its text. */
function parts(notice) {
  const fields = (head, name) =>
    head.match(new RegExp(`^${name}:\\s*(.*)`, 'm'))?.[1].trim() ?? '';
  return notice
    .split(/^={50,}\n/m)
    .slice(1)
    .map((part) => {
      const [head, ...text] = part.split(/^-{50,}\n/m);
      return {
        names: fields(head, 'Files')
          .split(/[\s,]+/)
          .map((file) => file.replace('.json', '')),
        kind: fields(head, 'SPDX'),
        text: text.join(`${LINE}\n`).trim(),
      };
    });
}

// Not those of the licenses themselves, and not the places for a name in their examples.
const COPYRIGHT =
  /^[^\w\n]*(?:copyright\s+(?:\(c\)|©|\d{4})|(?:\(c\)|©)\s*\d{4})(?!.*(?:yyyy|year|Free Software)).*$/gim;
const copyrights = (text) =>
  (text.match(COPYRIGHT) ?? []).map((line) => line.trim());

/** The words of a license without its name and who holds the copyright, to find those that say the same. */
const words = (text) =>
  text
    .replace(COPYRIGHT, '')
    .replace(/^.*(?:\bMIT\b|all rights reserved).*$/gim, '')
    .toLowerCase()
    .replace(/[^a-z]+/g, ' ')
    .trim();

/** The long licenses, which differ only in what their last pages say about how to use them. */
const LONG = /^(?:Apache|MPL|GPL|LGPL)/;
const texts = new Map();
function licenseOf({ kind, text }) {
  const key = LONG.test(kind) ? kind : words(text);
  if (!texts.has(key))
    texts.set(key, {
      name: `${texts.size + 1}${/^(?:|GNU|NOASSERTION)$/.test(kind) ? '' : ` (${kind})`}`,
      text: text.replace(COPYRIGHT, ''),
    });
  return texts.get(key).name;
}

const sources = new Map(
  Array.from(
    read('packages/tm-grammars/index.js').matchAll(
      /^ {4}name: '([^']+)',(?:(?!^ {2}\}).)*?^ {4}source: '(https:\/\/[^/]+\/[^/]+\/[^/']+)/gms
    ),
    ([, name, source]) => [name, source]
  )
);
const known = new Map();
for (const part of parts(read('packages/tm-grammars/NOTICE')))
  for (const name of part.names) known.set(name, part);

const rows = [...grammars.keys()].sort().map((name) => {
  const part = known.get(name);
  const from = sources.get(name) ?? 'https://github.com/shikijs/shiki';
  if (!part?.text) return `${name}\n  ${from}\n  No license is known.`;
  const whose = copyrights(part.text).map((line) => `\n  ${line}`);
  return `${name}\n  ${from}${whose.join('')}\n  License ${licenseOf(part)}`;
});

const theme = parts(read('packages/tm-themes/NOTICE')).find(({ names }) =>
  names.includes('github-light')
);
const mit = licenseOf(theme);
const oniguruma = { kind: 'BSD-2-Clause', text: read('COPYING') };
const code = [
  `The way in which code is taken apart and colored
  https://github.com/shikijs/shiki
  Copyright (c) 2021 Pine Wu
  Copyright (c) 2023 Anthony Fu
  https://github.com/microsoft/vscode-textmate
  https://github.com/microsoft/vscode-oniguruma
  Copyright (c) Microsoft Corporation
  License ${mit}`,
  `The regular expressions
  https://github.com/kkos/oniguruma
  ${copyrights(oniguruma.text).join('\n  ')}
  License ${licenseOf(oniguruma)}`,
  `The themes github-light and github-dark
  https://github.com/primer/github-vscode-theme
  ${copyrights(theme.text).join('\n  ')}
  License ${mit}`,
];

const licenses = Array.from(
  texts.values(),
  ({ name, text }) => `${LINE}\nLicense ${name}\n${LINE}\n\n${text.trim()}\n`
);
writeFileSync(
  new URL('../LICENSE', import.meta.url),
  `This package does in Blood what the programs named first do, and holds data of the others. Each entry says where it is
from, whose it is, and under which of the licenses at the end.

${code.join('\n\n')}

The grammars, which scripts/grammars.mjs writes in a shorter form:

${rows.join('\n\n')}

${licenses.join('\n')}`.replace(/[ \t]+$/gm, '')
);
