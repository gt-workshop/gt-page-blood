/**
 * An app on this Mac finds its next version, gets it, and starts it in its own
 * place. The versions come from a server in this test, and both apps have a
 * made-up name, so that the system never takes them for a GT Page that
 * somebody has installed.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import {
  cpSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { NAME } from '../../build/about.ts';
import { signForHere } from '../../build/mac-app.ts';
import { writeUpdate } from '../../build/mac-installer.ts';
import { run } from '../../build/run.ts';
import {
  APP,
  folderFor,
  phase,
  quit,
  resourcesIn,
  start,
  tell,
} from './door.ts';

const MADE_UP = 'org.example.gt-page-smoke-test';

/** Another version of the app that was built, under the name above. */
function versionOf(folder: string, version: string, feed: string) {
  const app = join(folder, `${NAME}.app`);
  cpSync(APP, app, { recursive: true, verbatimSymlinks: true });
  const set = (key: string, kind: string, value: string) =>
    run('plutil', [
      '-replace',
      key,
      kind,
      value,
      join(app, 'Contents/Info.plist'),
    ]);
  set('CFBundleIdentifier', '-string', MADE_UP);
  set('CFBundleShortVersionString', '-string', version);
  set('CFBundleVersion', '-string', version);
  // Neither the Dock nor the list of apps shows it, however it is started.
  set('LSUIElement', '-bool', 'YES');
  const about = join(resourcesIn(app), 'about.json');
  const own = JSON.parse(readFileSync(about, 'utf8'));
  writeFileSync(
    about,
    JSON.stringify({ ...own, version, build: 'development' })
  );
  writeFileSync(join(resourcesIn(app), 'app-update.yml'), feed);
  signForHere(app);
  return app;
}

/** A folder on the web. It remembers who asked for what. */
async function serve(t: TestContext, folder: string) {
  const asked: IncomingMessage[] = [];
  const server = createServer((request, answer) => {
    asked.push(request);
    answer.end(
      readFileSync(join(folder, new URL(request.url!, 'http://a').pathname))
    );
  });
  t.after(() => server.close());
  await once(server.listen(0, '127.0.0.1'), 'listening');
  const { port } = server.address() as AddressInfo;
  return { asked, url: `http://127.0.0.1:${port}/` };
}

test(
  'an app replaces itself with its next version',
  { skip: process.platform !== 'darwin' },
  async (t: TestContext) => {
    const work = folderFor(t);
    const [shop, data] = [join(work, 'shop'), join(work, 'data')];
    for (const folder of [shop, data]) mkdirSync(folder);
    const { asked, url } = await serve(t, shop);
    // Anybody can sign an app for this computer, so here the name has to do.
    const feed = JSON.stringify({
      url,
      publisherName: `identifier "${MADE_UP}"`,
    });
    const installed = versionOf(join(work, 'installed'), '1.0.0', feed);
    writeUpdate(versionOf(join(work, 'next'), '1.1.0', feed), '1.1.0', shop);

    const old = start(t, data, installed);
    assert.equal(await old.tell('version'), '1.0.0');
    assert.equal(await old.tell('update check'), 'true');
    assert.match(await phase(data, /Available|Failed/), /Available/);
    assert.equal(await old.tell('update download'), 'true');
    assert.match(await phase(data, /Ready|Failed/), /Ready/);
    assert.equal(await old.tell('update restart'), 'true');
    assert.equal(await old.ended, 0);

    // The next one works with the same data, and is where the last one was.
    assert.equal(await tell(data, 'version'), '1.1.0');
    assert.equal(await tell(data, 'window'), 'true');
    assert.deepEqual(readdirSync(join(work, 'installed')), [`${NAME}.app`]);
    execFileSync('codesign', ['--verify', '--deep', '--strict', installed]);
    assert.equal(await tell(data, 'update check'), 'true');
    assert.match(await phase(data, /Current|Available|Failed/), /Current/);
    assert.equal(await quit(data), 'true');

    assert.deepEqual(
      asked.map((request) => `${request.method} ${request.url}`),
      [
        'GET /latest-mac.yml',
        'GET /GT-Page-macOS-universal.zip',
        'GET /latest-mac.yml',
      ]
    );
  }
);
