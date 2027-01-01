// The packages that a small program needs in a workspace of its own.
import { cpSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { lockWithout } from '../../ui/ui.mjs';

const packages = fileURLToPath(new URL('../../../packages', import.meta.url));
export const folder = (name) => name.replaceAll('.', '/');
/** What only the tests of a package use, as its `package.blood` says it in one line. */
const FOR_TESTS = /^ *test_deps: .*\n/m;

/**
 * Puts these packages of ours and all that they use into the folder of a workspace, with a lock file for those of Blood.
 * Gives the members of the workspace, and the dependencies that a package there writes down to use all of them. The tests
 * of the packages stay behind, so that no program is built again because of them.
 */
export function copyPackages(names, to, caps = '') {
  const deps = withTheirs(names, caps && `, caps: ${caps}`);
  const ours = [...deps.keys()].filter(
    (name) => !deps.get(name).includes('source:')
  );
  for (const name of ours) {
    const own = join(to, folder(name));
    cpSync(join(packages, folder(name)), own, {
      recursive: true,
      filter: (path) => !path.endsWith('_tests.blood'),
    });
    const manifest = join(own, 'package.blood');
    const all = readFileSync(manifest, 'utf8');
    writeFileSync(manifest, all.replace(FOR_TESTS, ''));
  }
  // Blood's own packages, such as `crypto`, have to be locked. Nothing here draws in a window.
  const lock = readFileSync(join(packages, '../package.lock'), 'utf8');
  writeFileSync(join(to, 'package.lock'), lockWithout(lock));
  return { members: ours, deps: [...deps.values()].join(', ') };
}

/** These packages and all that they use, by name, with what to write down for each to use it too. */
function withTheirs(names, caps, all = new Map()) {
  for (const name of names) {
    if (all.has(name)) continue;
    all.set(name, `Dep { name: "${name}"${caps} }`);
    const manifest = readFileSync(
      join(packages, folder(name), 'package.blood'),
      'utf8'
    ).replace(FOR_TESTS, '');
    const ours = [];
    for (const [dep, own] of manifest.matchAll(
      /Dep\s*\{[^}]*?name:\s*"([^"]+)"[^}]*\}/g
    )) {
      // Blood's own packages say where they come from.
      if (dep.includes('source:')) all.set(own, dep);
      else ours.push(own);
    }
    withTheirs(ours, caps, all);
  }
  return all;
}

/** What `workspace.blood` says for these packages. */
export const workspaceOf = (members) =>
  `Workspace { members: [${members.map((name) => `"${folder(name)}"`).join(', ')}] }\n`;
