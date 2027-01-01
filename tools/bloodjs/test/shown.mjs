// Lets every type be written with "$x", so that a test can say all that a program holds. Most types of ours have no `Show`,
// because nothing else writes them, so this is for copies of our packages.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const TYPE = /^(?:pub |priv )?(?:linear )?(?:struct|enum) ([\w.]+)(<.*?>)?/;
const WRITTEN = /^(?:pub |priv )?impl(?:<.*?>)? (?:std\.)?Show for ([\w.]+)/gm;

/** What can't be written as it is. The parts of a document are kept in another way in JavaScript than natively. */
const KNOWN = {
  'json.Value': 'x.write()',
  ...{ 'json.Object': '', 'json.Plan': '' },
  ...{ 'doc.Node': '', 'doc.Fragment': '', 'doc.Marks': '', 'doc.Pool': '' },
  ...{ 'doc.Entry': '', 'doc.Child': '', 'doc.Children': '' },
  // Only the compiler has these.
  'doc.Way': '',
};

/**
 * Adds `Show` to all types of the packages in a folder. `more` holds those that can't have it, by their whole name, with
 * what to write instead of a value `x`, such as `x.write()`, or '' for their name alone. What holds a function, or
 * something that only the compiler has, just says its name too.
 */
export function showAll(dir, more) {
  const named = { ...KNOWN, ...more };
  const files = new Map(
    bloodFiles(dir).map((path) => [path, readFileSync(path, 'utf8')])
  );
  const done = new Set();
  for (const text of files.values())
    for (const [, name] of text.matchAll(WRITTEN))
      done.add(`${spaceOf(text)}.${name}`);
  for (const [path, text] of files)
    writeFileSync(path, withShow(text, named, done));
}

const spaceOf = (text) => /^namespace ([\w.]+)/m.exec(text)?.[1];

function bloodFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return bloodFiles(path);
    const isCode = /(?<!^package|^workspace)\.blood$/.test(entry.name);
    return isCode ? [path] : [];
  });
}

/** A file with `Show` for its types. */
function withShow(text, named, done) {
  const lines = text.split('\n');
  const out = [];
  const own = [];
  let isRaw = false;
  for (const [n, line] of lines.entries()) {
    if (isRaw) isRaw = !line.includes('"#');
    else isRaw = /r#"(?!.*"#)/.test(line);
    const [, name, generic] = (!isRaw && TYPE.exec(line)) || [];
    const whole = `${spaceOf(text)}.${name}`;
    if (name && !done.has(whole)) {
      // Its attributes stand above it, among its comments.
      let at = out.length - 1;
      while (/^(\/\/\/|@(?!derive))/.test(out[at] ?? '')) at--;
      const derived = /^@derive\((.*)\)$/.exec(out[at] ?? '')?.[1];
      if (named[whole] !== undefined || isClosed(lines, n)) {
        if (!generic) own.push(written(name, named[whole]));
      } else if (!derived) out.push('@derive(Show)');
      else if (!/\bShow\b/.test(derived)) out[at] = `@derive(${derived}, Show)`;
    }
    out.push(line);
  }
  return [...out, ...own, ''].join('\n');
}

const written = (name, how) =>
  `impl Show for ${name} { fn show(x: ${name}, mut out: str) -> () { out.push(${how || `"${name}"`}) } }`;

/** Whether the type on this line has a field that can't be written: a function, or a part of what the compiler reads. */
function isClosed(lines, n) {
  let end = n;
  while (end < lines.length - 1 && !/^\}|\}\s*$/.test(lines[end])) end++;
  const body = lines.slice(n, end + 1).join('\n');
  return /\bfn\(|\bstd\.meta\./.test(body.replaceAll(/\/\/.*$/gm, ''));
}
