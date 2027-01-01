// The original as it runs in the app on a computer: the page's code, with the code of the app behind it.
import { registerHooks } from 'node:module';
import { createGitHub } from '../../../apps/desktop/src/github.ts';
import {
  createDevice,
  gtPageClientId,
} from '../../../apps/desktop/src/githubDevice.ts';

// Only a build for the app says that it is one.
registerHooks({
  load(url, context, next) {
    const loaded = next(url, context);
    if (!url.endsWith('/library/platform.ts?app')) return loaded;
    return {
      ...loaded,
      source: String(loaded.source).replace(
        /export const isDesktop =[^;]*;/,
        'export const isDesktop = true;'
      ),
    };
  },
  resolve(specifier, context, next) {
    const found = next(specifier, context);
    return found.url.endsWith('/library/platform.ts')
      ? { ...found, url: found.url + '?app' }
      : found;
  },
});

/** A module of the original's library. */
export const library = (name) =>
  import(`../../../apps/page/src/library/${name}.ts`);
const { appOrigin } = await library('platform');

/** Plays the part of the app and of the browser for the page while \`run\` goes on. */
export async function inApp(server, run) {
  const github = createGitHub(createDevice(gtPageClientId, async () => {}));
  const kept = new Map();
  const { fetch } = globalThis;
  globalThis.fetch = (url, init) =>
    url === '/github'
      ? github.handle(
          new Request(appOrigin + url, {
            method: init.method,
            headers: init.headers,
            body: init.body,
          })
        )
      : server.fetch(url, init);
  globalThis.localStorage = {
    getItem: (name) => kept.get(name) ?? null,
    setItem: (name, text) => kept.set(name, text),
  };
  try {
    await run(kept);
  } finally {
    globalThis.fetch = fetch;
    delete globalThis.localStorage;
  }
}
