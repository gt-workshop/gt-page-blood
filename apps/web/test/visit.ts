/** Serves a built website while a test runs. */
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { after } from 'node:test';
import type { Page } from 'playwright-core';
import { dist } from '../build/folders.ts';
import { Built, serve } from '../serve/server.ts';

/**
 * The document, once GT Page runs. Whoever is here for the first time can write
 * in the HTML before that.
 */
export const DOCUMENT = '.workspace:not(.opening) .ProseMirror';

/**
 * Waits until the database of the documents is there. `early.js` has asked for
 * it before, so the page knows by then whether somebody is new.
 */
export const answered = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((done) => {
        const request = indexedDB.open('gt.page');
        request.onsuccess = () => {
          request.result.close();
          // Safari draws nothing for the others until GT Page is there, so no frame can tell.
          setTimeout(done, 50);
        };
      })
  );

/** The scripts and styles that a page asks for right away. */
export const linked = (page: string) =>
  Array.from(
    page.matchAll(/(?:src|href)="(\/assets\/[^"]+\.(?:js|css))"/g),
    (found) => found[1]!
  );

/**
 * Waits until a page that has loaded asks for nothing more. `waitUntil:
 * 'networkidle'` alone doesn't wait for the page: the network is quiet as well
 * before a busy browser has read it.
 */
export const quiet = (page: Page) => page.waitForLoadState('networkidle');

export async function visit(name: string) {
  const built = new Built(join(dist, name));
  const server = serve(() => built);
  await new Promise<void>((ready) => server.listen(0, 'localhost', ready));
  after(() => server.close());
  const { port } = server.address() as AddressInfo;
  const origin = `http://localhost:${port}`;
  const get = (path: string, headers?: Record<string, string>) =>
    fetch(origin + path, { headers, redirect: 'manual' });
  /** The text of a page that has to be there. */
  const read = async (path: string) => {
    const answer = await get(path);
    assert.equal(answer.status, 200, path);
    return answer.text();
  };
  return { origin, get, read };
}
