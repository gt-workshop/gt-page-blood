// The packages that a small program needs in a workspace of its own.
import { cpSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { layOut, lockWithout, useOurs } from '../../ui/ui.mjs';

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
  const deps = withTheirs(names, caps);
  const ours = [...deps.keys()].filter(
    (name) => !deps.get(name).includes('source:') && !isUi(name)
  );
  const members = [...ours];
  if (deps.has('ui')) {
    putUi(join(to, 'ui'));
    members.push('ui/*');
  }
  for (const name of ours)
    cpSync(join(packages, folder(name)), join(to, folder(name)), {
      recursive: true,
      filter: (path) => !path.endsWith('_tests.blood'),
    });
  // A package has the folders of those inside it, which come along with it.
  for (const name of ours) {
    const manifest = join(to, folder(name), 'package.blood');
    const all = readFileSync(manifest, 'utf8');
    writeFileSync(manifest, useOurs(all.replace(FOR_TESTS, '')));
  }
  // Blood's own packages, such as `crypto`, have to be locked. Only `ui` is ours.
  const lock = readFileSync(join(packages, '../package.lock'), 'utf8');
  writeFileSync(join(to, 'package.lock'), lockWithout(lock));
  return { members, deps: useOurs([...deps.values()].join(', ')) };
}

/** Whether a package is Blood's `ui` or a part of it, which we have with changes of our own. */
const isUi = (name) => /^ui(\.|$)/.test(name);
/** Puts our `ui` into a folder. `pnpm alone` has made it already where it runs. */
function putUi(to) {
  const made = join(packages, '../ui');
  if (existsSync(made)) cpSync(made, to, { recursive: true });
  else layOut(to);
}

/** These packages and all that they use, by name, with what to write down for each to use it too. */
function withTheirs(names, caps, all = new Map()) {
  for (const name of names) {
    if (all.has(name)) continue;
    const manifest = readFileSync(
      join(packages, folder(name), 'package.blood'),
      'utf8'
    ).replace(FOR_TESTS, '');
    all.set(name, `Dep { name: "${name}"${allowed(manifest, caps)} }`);
    const ours = [];
    for (const [dep, own] of manifest.matchAll(
      /Dep\s*\{[^}]*?name:\s*"([^"]+)"[^}]*\}/g
    )) {
      // Blood's own packages say where they come from, and `ui` has nothing else of ours in it.
      if (dep.includes('source:') || isUi(own)) all.set(own, dep);
      else ours.push(own);
    }
    withTheirs(ours, caps, all);
  }
  return all;
}

/** What a package may do that says this about itself, and these things too. */
function allowed(manifest, caps) {
  const own = /^ *caps: .*/m.exec(manifest)?.[0] ?? '';
  const all = [...new Set(`${caps}${own}`.match(/\.\w+/g))].join(', ');
  const hasFfi = /\b(allow_)?ffi: /.test(manifest);
  return `${all && `, caps: [${all}]`}${hasFfi ? ', allow_ffi: true' : ''}`;
}

/** What `workspace.blood` says for these packages. */
export const workspaceOf = (members) =>
  `Workspace { members: [${members.map((name) => `"${folder(name)}"`).join(', ')}] }\n`;
