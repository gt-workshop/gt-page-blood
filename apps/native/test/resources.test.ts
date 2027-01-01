/** What is in the folder that the program reads while it runs. */
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { about, ID, NAME } from '../build/about.ts';
import { root } from '../build/folders.ts';
import { teamOf } from '../build/mac-release.ts';
import { writeResources } from '../build/resources.ts';
import { STYLES } from '../build/styles.ts';

const folder = mkdtempSync(join(tmpdir(), 'gt-page-resources-'));
after(() => rmSync(folder, { recursive: true }));
const read = (name: string) => readFileSync(join(folder, name), 'utf8');

test('the program finds everything that it looks for', async () => {
  const made = { ...about('local'), version: '1.2.3' };
  await writeResources(folder, made);
  assert.deepEqual(JSON.parse(read('about.json')), made);
  for (const name of Object.keys(STYLES)) {
    const styles = read(name);
    assert.doesNotMatch(styles, /@import/, name);
    for (const [, address] of styles.matchAll(/url\('([^']+)'\)/g))
      assert.ok(existsSync(join(folder, address!)), address);
  }
  const pictures = ['gt-logo.svg', 'landscape.svg', 'celsus.png'];
  for (const file of [...pictures, 'grammars/go.json'])
    assert.ok(existsSync(join(folder, file)), file);
  // Each page of a sign-in with the scripts and pictures that it loads.
  const page = read('signin/google.html');
  const addresses = [...page.matchAll(/(?:src|href)="(\/[^"]*)"/g)];
  assert.ok(addresses.length);
  for (const [, address] of addresses)
    assert.ok(existsSync(join(folder, 'signin', address!)), address);
});

test('the notes of everybody whose work is in the app come along', () => {
  for (const [name, says] of [
    ['GT Page.md', /MIT License/],
    ['Blood.txt', /Licen[cs]e/],
    ['Unicode.txt', /UNICODE/],
    ['lines.txt', /./],
    // Chinese and Japanese words come from two lists, and those of Lao and Burmese from one each.
    ['segments.dictionaries.txt', /cjdict[^]*ipadic[^]*laodict[^]*burmesedict/],
  ] as const)
    assert.match(read(`licenses/${name}`), says, name);
  for (const name of ['fonts/Katagami-OFL.txt', 'signin/fonts/Inter-OFL.txt'])
    assert.match(read(name), /SIL OPEN FONT LICENSE/i, name);
});

test('the app looks as it does in a browser', async () => {
  const load = (path: string) =>
    import(new URL(`../../web/${path}`, import.meta.url).href);
  const app = (await load('app/site.ts')) as { STYLES: string[] };
  const page = (await load('page/site.ts')) as { ROWS: string };
  assert.deepEqual(STYLES['styles.css'], [...app.STYLES, page.ROWS]);
});

test('only a release stays the same app for the keychain', () => {
  const team = teamOf({
    identity: 'Developer ID Application: Example (AB01234567)',
    profile: 'example',
  });
  assert.equal(about('release', team).identity, 'team:AB01234567');
  assert.equal(about('release').identity, 'release');
  for (const build of ['local', 'development'] as const)
    assert.match(about(build).identity, new RegExp(`^${build}:\\d+$`));
});

test('a build can have a GitHub App of its own', (t) => {
  const name = 'GT_PAGE_GITHUB_CLIENT_ID';
  const before = process.env[name];
  t.after(() => {
    if (before === undefined) delete process.env[name];
    else process.env[name] = before;
  });
  process.env[name] = ' Iv1.public-test\n';
  assert.equal(about('local').github, 'Iv1.public-test');
  // That is GT Page's own, whatever a file says.
  process.env[name] = '';
  assert.equal(about('local').github, '');
});

test('the program and the packager have the same names for the app', () => {
  const main = readFileSync(
    join(root, 'packages/app/native/main.blood'),
    'utf8'
  );
  for (const [name, text] of Object.entries({ NAME, ID }))
    assert.match(main, new RegExp(`pub const ${name}: str = "${text}"\n`));
});
