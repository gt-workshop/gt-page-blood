/** What Windows gets to know about the program. */
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { Data, NtExecutable, NtExecutableResource, Resource } from 'resedit';
import { NAME, VERSION } from '../build/about.ts';
import { writeIcon } from '../build/icon.ts';
import { describeProgram } from '../build/windows.ts';

/** A program that does nothing, with what Blood writes into its own. */
function emptyProgram() {
  const program = NtExecutable.createEmpty();
  const resources = NtExecutableResource.from(program);
  const manifest = '<assembly>\n  <application/>\n</assembly>\n';
  const bin = Uint8Array.from(Buffer.from(manifest)).buffer;
  resources.entries.push({ type: 24, id: 1, lang: 0, codepage: 0, bin });
  const version = Resource.VersionInfo.createEmpty();
  version.lang = 0;
  const words = { ProductName: 'app.native', Comments: 'Made with Blood' };
  version.setStringValues({ lang: 0, codepage: 1200 }, words);
  version.outputToResourceEntries(resources.entries);
  resources.outputResource(program);
  return Buffer.from(program.generate());
}

test('Windows knows the name, the version and the icon of the program', (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'gt-page-windows-'));
  t.after(() => rmSync(folder, { recursive: true }));
  const path = join(folder, `${NAME}.exe`);
  writeFileSync(path, emptyProgram());
  const icon = writeIcon(join(folder, 'GT.ico'));
  describeProgram(path, icon);

  const { entries } = NtExecutableResource.from(
    NtExecutable.from(readFileSync(path))
  );
  const [version, ...others] = Resource.VersionInfo.fromEntries(entries);
  assert.equal(others.length, 0);
  const languages = version!.getAllLanguagesForStringValues();
  assert.equal(languages.length, 1);
  const words = version!.getStringValues(languages[0]!);
  assert.equal(words.ProductName, 'GT Page');
  assert.equal(words.FileDescription, 'GT Page');
  assert.equal(words.CompanyName, 'General Translation');
  assert.equal(words.FileVersion, VERSION);
  assert.equal(words.Comments, undefined);
  assert.match(words.LegalCopyright!, /^Copyright © 20\d\d General Translat/);
  // The window asks for the icon with this number.
  const [group] = Resource.IconGroupEntry.fromEntries(entries);
  assert.equal(group!.id, 1);
  assert.equal(group!.icons.length, 8);
  const manifest = entries.filter(({ type }) => type === 24);
  assert.equal(manifest.length, 1);
  assert.match(
    Buffer.from(manifest[0]!.bin).toString(),
    /^<assembly>\n {2}<application\/>\n {2}<dependency>[^]+Common-Controls[^]+<\/dependency>\n<\/assembly>\n$/
  );
});

test('the icon is sharp in each size', (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'gt-page-windows-'));
  t.after(() => rmSync(folder, { recursive: true }));
  const file = readFileSync(writeIcon(join(folder, 'GT.ico')));
  const { icons } = Data.IconFile.from(file);
  const sizes = [16, 20, 24, 32, 40, 48, 64, 0];
  assert.deepEqual(
    icons.map(({ width }) => width),
    sizes
  );
  for (const [i, size] of sizes.entries()) {
    const { data } = icons[i]!;
    // Windows has the largest one in PNG.
    if (!data.isIcon()) {
      assert.equal(size, 0);
      continue;
    }
    assert.deepEqual([data.width, data.height], [size, size]);
    const colors = new Uint8Array(data.pixels);
    const color = (x: number, y: number) =>
      [...colors.subarray((y * size + x) * 4)].slice(0, 4);
    // Nothing in the corners, white at the edge, and something dark in the middle.
    assert.equal(color(0, 0)[3], 0);
    const edge = Math.floor(size * 0.88);
    assert.deepEqual(color(size / 2, edge), [255, 255, 255, 255]);
    const darkest = Math.min(...colors.filter((_, at) => at % 4 === 0));
    assert.ok(darkest < 100, `${size}: ${darkest}`);
  }
});
