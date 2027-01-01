// Finds which parts of `pnpm check` a change can break. A package is tested again when something that it uses has
// changed, also through other packages.
import { execFileSync } from 'node:child_process';
import { globSync, readFileSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';

/** What everything is built with, and the checks themselves. */
const EVERYTHING =
  /^(?:workspace\.blood|package\.(?:lock|json)|pnpm-(?:lock|workspace)\.yaml|\.nvmrc|scripts\/(?:changed|check|check-blood)\.mjs)$/;
/** Files that no program is made of: tests in Blood, tests in JavaScript with what they use, and texts. */
const UNIT = /_tests\.blood$/;
const SCRIPT = /\/(?:test|scripts)\//;
const TEXT = /\.md$|\/LICENSE$/;
/** The packages that the websites, the npm packages, and the folder around the program of the app are built from. */
const WEB = /^(?:page\.web|site|docs)(?:\.|$)/;
const NPM = /^npm(?:\.|$)/;
const APP = /^(?:app|highlight|site)(?:\.|$)/;

/** The files that differ from the last commit that this branch has in common with another one, new ones included. */
export function changedFiles(root, since) {
  const git = (...args) =>
    execFileSync('git', args, { cwd: root, encoding: 'utf8' })
      .split('\n')
      .filter(Boolean);
  const [base] = git('merge-base', 'HEAD', since);
  return [
    ...git('diff', '--name-only', '--no-renames', base),
    ...git('ls-files', '--others', '--exclude-standard'),
  ];
}

/** All packages by name: where each one is, the packages that it uses, and those that only its JavaScript tests use. */
export function readPackages(root) {
  const packages = new Map();
  const find = (pattern) =>
    globSync(pattern, { cwd: root }).map((path) => {
      const text = readFileSync(join(root, path), 'utf8');
      return [path.replaceAll('\\', '/'), text];
    });
  for (const [path, manifest] of find('packages/**/package.blood'))
    packages.set(nameOf(dirname(path)), {
      uses: dependencies(manifest),
      tests: [],
    });
  for (const [path, text] of find('packages/**/test/**/*.{mjs,ts}'))
    packages
      .get(ownerOf(path, packages))
      ?.tests.push(...usedInTest(path, text, packages));
  return packages;
}

const nameOf = (dir) => dir.slice('packages/'.length).replaceAll('/', '.');

/** The package that a file belongs to, which is the innermost one around it. */
function ownerOf(path, packages) {
  for (let dir = dirname(path); dir.includes('/'); dir = dirname(dir))
    if (packages.has(nameOf(dir))) return nameOf(dir);
}

/** The packages of ours in a manifest. Those of Blood say where they come from, and one of them has our changes. */
const dependencies = (manifest) =>
  [...manifest.matchAll(/Dep\s*\{[^}]*?name:\s*"([^"]+)"[^}]*/g)]
    .filter(([dep, name]) => name === 'ui' || !dep.includes('source:'))
    .map(([, name]) => name);

/** The packages from whose files a test imports, and those of which it builds a program: `['doc', 'json']`. */
function usedInTest(path, text, packages) {
  const imported = Array.from(
    text.matchAll(/(?:from|import\()\s*'(\.\.?\/[^']+)'/g),
    ([, to]) => ownerOf(posix.join(dirname(path), to), packages)
  );
  const built = Array.from(
    text.matchAll(/\[\s*(?:'[\w.]+'\s*,?\s*)+\]/g),
    ([list]) => list.match(/[\w.]+/g)
  ).filter((names) => names.every((name) => packages.has(name)));
  // `js` is part of every program.
  return ['js', ...imported.filter(Boolean), ...built.flat()];
}

/** Adds all packages that use one of these, or have tests that do, until none is missing. */
function withUsers(names, packages, how) {
  const all = new Set(names);
  for (let before = -1; before !== all.size; ) {
    before = all.size;
    for (const [name, one] of packages)
      if (one[how].some((used) => all.has(used))) all.add(name);
  }
  return [...all].sort();
}

/**
 * What has to run after these files have changed: for each part of `pnpm check` whether it does, and for the tests of
 * packages which ones, or `true` for all of them.
 */
export function affected(files, packages) {
  const has = (pattern) => files.some((path) => pattern.test(path));
  /** The packages with a changed file of this kind. */
  const changed = (isOne) =>
    files
      .filter((path) => path.startsWith('packages/') && isOne(path))
      .map((path) => ownerOf(path, packages))
      .filter(Boolean);
  const isCode = (path) =>
    ![UNIT, SCRIPT, TEXT].some((pattern) => pattern.test(path));
  const ui = has(/^tools\/ui\/.*(?<!\.md)$/) ? ['ui'] : [];
  const code = withUsers([...changed(isCode), ...ui], packages, 'uses').filter(
    (name) => name !== 'ui'
  );
  const units = changed((path) => UNIT.test(path));
  const scripts = changed((path) => SCRIPT.test(path) && !TEXT.test(path));

  const all = has(EVERYTHING);
  const compiler =
    all || has(/^tools\/bloodjs\/(?!test\/).*(?<!_tests\.blood|\.md)$/);
  return {
    lint: files.length > 0,
    types: all || ui.length > 0 || has(/^packages\/.*\.blood$/),
    tools: all || has(/^(?:scripts|tools)\//),
    compiler: compiler || has(/^tools\/bloodjs\/.*_tests\.blood$/),
    unit: all || [...new Set([...code, ...units])].sort(),
    web: compiler || has(/^apps\//) || code.some((name) => WEB.test(name)),
    app:
      compiler ||
      has(/^apps\/(?!docs\/)/) ||
      code.some((name) => APP.test(name)),
    npm: compiler || has(/^npm\//) || code.some((name) => NPM.test(name)),
    js:
      compiler ||
      // Many of them ask the original, see packages/ORIGINAL.md.
      has(/^(?:tools\/bloodjs\/test|apps\/(?:page|desktop))\/.*(?<!\.md)$/) ||
      withUsers([...code, ...scripts], packages, 'tests'),
  };
}
