import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { layOut, lockWithout, useOurs } from './ui.mjs';

// After an update of Blood this is the first thing that says which patch has to be renewed.
test('the patches fit the ui of this version of Blood', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'ui-'));
  t.after(() => rmSync(dir, { recursive: true }));
  layOut(join(dir, 'ui'));
  const host = readFileSync(join(dir, 'ui/ui/mac/metal_mac.m'), 'utf8');
  assert.match(host, /#define MTLPixelFormatBGRA8Unorm_sRGB/);
  assert.match(host, /with_axis_weight/);
  const shell = readFileSync(join(dir, 'ui/ui/mac/shell_mac.m'), 'utf8');
  assert.match(shell, /id accessSource/);
  assert.match(shell, /id<NSDraggingDestination> dropTarget/);
  for (const file of [
    'mac/shell_mac.m',
    'win/shell_win.c',
    'linux/shell_linux.c',
  ])
    assert.match(
      readFileSync(join(dir, 'ui/ui', file), 'utf8'),
      /return 0xF735;/
    );
  for (const file of ['win/shell_win.c', 'linux/shell_linux.c'])
    assert.match(
      shell + readFileSync(join(dir, 'ui/ui', file), 'utf8'),
      /scale_milli > 5000uLL[^]*scale_milli > 5000uLL/
    );
  const shared = readFileSync(join(dir, 'ui/ui/ui_clips.h'), 'utf8');
  assert.match(shared, /TextRun ui_scaled_run\(/);
  const windows = (file) => readFileSync(join(dir, 'ui/ui/win', file), 'utf8');
  assert.match(windows('d3d12_win.c'), /static void css\(/);
  assert.match(windows('d3d12_win.c'), /ui_text_is_full\(/);
  assert.match(windows('text_win.c'), /gt_raster\(/);
  assert.match(windows('text_win.c'), /is_picture/);
  assert.match(windows('d3d12_win.c'), /draw_pictures\(/);
  const linux = (file) => readFileSync(join(dir, 'ui/ui/linux', file), 'utf8');
  assert.match(linux('shaders.wgsl.inc'), /fn css\(/);
  assert.match(linux('text_linux.c'), /gt_shape\(/);
  assert.match(linux('gt_page_font.h'), /gt_font_use\(/);
  assert.match(linux('gt_page_pictures.h'), /gt_draw_picture\(/);
  assert.match(linux('text_linux.c'), /gt_paint\(/);
  const manifest = readFileSync(join(dir, 'ui/ui/package.blood'), 'utf8');
  assert.match(manifest, /name: "gpu", source: \.Blood/);
  assert.doesNotMatch(manifest, /test_deps/);
});

test('a workspace with our ui asks nobody else for it', () => {
  const manifest = `deps: [
    Dep { name: "ui", source: .Blood, allow_ffi: true, allow_callbacks: ["a", "b"] }
    Dep { name: "ui.tokens", source: .Blood }
    Dep { name: "crypto", source: .Blood }
  ]`;
  assert.equal(
    useOurs(manifest),
    `deps: [
    Dep { name: "ui", allow_ffi: true }
    Dep { name: "ui.tokens" }
    Dep { name: "crypto", source: .Blood }
  ]`
  );
  const root = new URL('../../package.lock', import.meta.url);
  const lock = lockWithout(readFileSync(root, 'utf8'));
  assert.doesNotMatch(lock, /name: "ui/);
  const entry = (name) => lock.match(new RegExp(`name: "${name}"[^}]*`))[0];
  // `ui` asks for the first ones, and only `svg` for the last one.
  for (const name of ['abi', 'color', 'gpu', 'motion'])
    assert.match(entry(name), /ref: "refs/, name);
  assert.doesNotMatch(entry('xml'), /ref: "refs/);
});
