// Each tarball must work without its workspace or the other packages.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  copyFileSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import ts from 'typescript';
import { checkPublicApi } from './public-api.mjs';

const license = readFileSync('../../LICENSE.md', 'utf8').trim();

function manifest(directory) {
  return JSON.parse(readFileSync(join(directory, 'package.json'), 'utf8'));
}

// Every package except the shared English one is bundled. Inspect declarations
// as well as JavaScript so an ambient workspace import cannot slip through.
function checkBundle(root, pkg) {
  const core = pkg.name === '@gt-grader/core';
  const expected = [];
  for (const [key, entry] of Object.entries(pkg.exports)) {
    for (const file of Object.values(entry)) {
      expected.push(file.slice('./dist/'.length));
      const source = readFileSync(join(root, file), 'utf8');
      const refs = ts.preProcessFile(source, true, true);
      assert.deepEqual(
        [
          ...refs.importedFiles,
          ...refs.referencedFiles,
          ...refs.typeReferenceDirectives,
        ],
        [],
        pkg.name + '/' + file + ' must be self-contained'
      );
      if (core) {
        // Catch language-specific namespaces, rules and vocabulary even when
        // they are never executed by the isolated consumer.
        assert.doesNotMatch(
          source,
          /en-US|@gt-grader\/en|english|passive|centripetal/i,
          file
        );
      } else if (key === './plugins' && file.endsWith('.js')) {
        // Eagerly constructing a default grader in the core pulls the
        // entire segmentation and scheduling engine into this entry.
        assert.doesNotMatch(
          source,
          /new (?:Intl\.Segmenter|AbortController)\b/,
          file
        );
      }
    }
  }
  assert.deepEqual(readdirSync(join(root, 'dist')).sort(), expected.sort());
}

function pack(directory, filename) {
  const { name } = manifest(directory);
  const archive = join(output, filename);
  execFileSync('pnpm', ['pack', '--out', archive], {
    cwd: directory,
    stdio: 'inherit',
  });
  return { name, archive };
}

async function checkPackage(packages, consumer) {
  const cwd = mkdtempSync(join(output, 'consumer-'));
  const options = { cwd, stdio: 'inherit' };
  writeFileSync(join(cwd, 'package.json'), '{"private":true,"type":"module"}');
  execFileSync(
    'npm',
    [
      'install',
      '--offline',
      '--ignore-scripts',
      '--no-audit',
      '--no-fund',
      ...packages.map(({ archive }) => archive),
    ],
    options
  );
  for (const { name } of packages) {
    const root = join(cwd, 'node_modules', name);
    const pkg = manifest(root);
    await checkPublicApi(root, pkg);
    assert.equal(pkg.license, 'MIT');
    assert.equal(new URL(pkg.homepage).protocol, 'https:');
    assert.equal(new URL(pkg.bugs.url).protocol, 'https:');
    assert.ok(pkg.keywords.length);
    assert.deepEqual(readdirSync(root).sort(), [
      'CHANGELOG.md',
      'LICENSE.md',
      'README.md',
      'dist',
      'package.json',
    ]);
    if (name !== '@gt-grader/en') checkBundle(root, pkg);
    const files = readdirSync(join(root, 'dist'), {
      recursive: true,
      withFileTypes: true,
    });
    for (const file of files) {
      if (file.isDirectory()) continue;
      assert.ok(file.isFile());
      assert.match(file.name, /^.+\.(?:js|d\.ts)$/);
    }
    assert.deepEqual(Object.keys(pkg.dependencies ?? {}), []);
    assert.deepEqual(Object.keys(pkg.peerDependencies ?? {}), []);
    assert.deepEqual(Object.keys(pkg.optionalDependencies ?? {}), []);
    assert.equal(
      readFileSync(join(root, 'LICENSE.md'), 'utf8').trim(),
      license
    );
    const changes = readFileSync(join(root, 'CHANGELOG.md'), 'utf8');
    assert.equal(changes.match(/^## (.+)$/m)?.[1], pkg.version);
  }
  copyFileSync(join('scripts', consumer), join(cwd, consumer));
  execFileSync(process.execPath, [consumer], options);
  execFileSync(
    'tsc',
    [
      '--strict',
      '--noUnusedLocals',
      '--declaration',
      '--emitDeclarationOnly',
      '--target',
      'ES2022',
      '--module',
      'NodeNext',
      '--noUncheckedIndexedAccess',
      '--exactOptionalPropertyTypes',
      '--typeRoots',
      join(process.cwd(), 'node_modules/@types'),
      consumer,
    ],
    options
  );
}

const output = mkdtempSync(join(tmpdir(), 'gt-grader-'));
try {
  const grader = pack('.', 'gt-grader.tgz');
  const core = pack('../core', 'gt-grader-core.tgz');
  const english = pack('../en', 'gt-grader-en.tgz');
  const usEnglish = pack('../en_us', 'gt-grader-en-us.tgz');
  await checkPackage([grader], 'consumer.mts');
  await checkPackage([core], 'core-consumer.mts');
  await checkPackage([english], 'english-consumer.mts');
  await checkPackage([usEnglish], 'us-english-consumer.mts');
  await checkPackage([grader, core, english, usEnglish], 'joint-consumer.mts');
} finally {
  rmSync(output, { recursive: true, force: true });
}
