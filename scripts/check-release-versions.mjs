import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { globSync, readFileSync } from 'node:fs';
import semver from 'semver';

const read = (path) => JSON.parse(readFileSync(path, 'utf8'));

export function releasePackages() {
  const manifests = globSync([
    'package.json',
    'npm/*/package.json',
    'apps/*/package.json',
  ]).map(read);
  for (const pkg of manifests) assert.equal(pkg.license, 'MIT', pkg.name);
  const packages = manifests.filter((pkg) => !pkg.private);
  const names = [
    '@gt-grader/core',
    '@gt-grader/en',
    '@gt-grader/en-us',
    'gt-grader',
  ];
  assert.deepEqual(packages.map((pkg) => pkg.name).sort(), names);
  const config = read('.changeset/config.json');
  assert.equal(config.fixed.length, 1);
  assert.deepEqual(
    config.fixed[0].sort(),
    names,
    'All grader packages must version together'
  );
  for (const pkg of packages) {
    assert.equal(pkg.version, packages[0].version, 'Versions must match');
    assert.ok(semver.valid(pkg.version), pkg.name);
    assert.equal(pkg.publishConfig?.access, 'public');
  }
  return packages;
}

const tagOf = ({ name, version }) => name + '@' + version;
const published = ({ version, metadata }) =>
  Boolean(metadata.versions?.[version]);

export function validateVersions(packages, tags) {
  // Changesets runs on ordinary pushes too. A complete release leaves nothing to
  // publish, so it needs no tags (0.0.0 was published by hand without them).
  // A partial release must finish from the exact same commit.
  const complete = packages.every(published);
  for (const pkg of packages) {
    const tag = tagOf(pkg);
    const latest = pkg.metadata['dist-tags']?.latest;
    if (
      latest &&
      !semver.prerelease(pkg.version) &&
      semver.lt(pkg.version, latest)
    ) {
      throw new Error(tag + ' is behind npm latest ' + latest);
    }
    if (!published(pkg)) {
      if (tags.all.has(tag))
        throw new Error(tag + ' is tagged but absent from npm');
    } else if (!complete && !tags.merged.has(tag)) {
      throw new Error(
        tag + ' already exists on npm without a matching release tag'
      );
    } else if (!complete && !tags.head.has(tag)) {
      throw new Error('Retry the partial release at ' + tag);
    }
  }
}

// A trusted publisher can only be attached to a package that exists. Stop
// before publishing, or the other packages would release without this one.
export function requireRegistered(packages) {
  const missing = packages
    .filter(({ metadata }) => !Object.keys(metadata.versions ?? {}).length)
    .map(({ name }) => name);
  if (missing.length)
    throw new Error(
      'Not on npm yet: ' +
        missing.join(', ') +
        '. Follow "Add a package" in .changeset/README.md first.'
    );
}

function gitTags(...args) {
  return new Set(
    execFileSync('git', ['tag', ...args], { encoding: 'utf8' })
      .trim()
      .split('\n')
  );
}

async function onRegistry({ name, version }) {
  const response = await fetch(
    'https://registry.npmjs.org/' + encodeURIComponent(name),
    {
      signal: AbortSignal.timeout(15000),
    }
  );
  if (!response.ok && response.status !== 404) {
    throw new Error(
      'Could not check ' + name + ' on npm (HTTP ' + response.status + ')'
    );
  }
  return { name, version, metadata: response.ok ? await response.json() : {} };
}

if (import.meta.main) {
  const packages = await Promise.all(releasePackages().map(onRegistry));
  requireRegistered(packages);
  validateVersions(packages, {
    all: gitTags(),
    merged: gitTags('--merged', 'HEAD'),
    head: gitTags('--points-at', 'HEAD'),
  });
  console.log('Checked npm versions for', packages.map(tagOf).join(', '));
}
