/** How the pages for a sign-in are compared with the original. Nothing has to run for that. */
import { randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import type { BrowserContext, Frame, Route } from 'playwright-core';
import { build } from '../build/build.ts';
import { dist, root } from '../build/folders.ts';
import type { Look, Looks } from '../compare/looks.ts';

const APP = 'http://127.0.0.1:9465';
const ACCOUNTS = ['chatgpt', 'google', 'pangram'] as const;
type Account = (typeof ACCOUNTS)[number];

/** What either version brings along: its files, and the answer at the end of a sign-in. */
type Version = {
  files: string;
  end: (account: Account, connected: boolean) => Response;
};

const names = {
  VITE_GOOGLE_CLIENT_ID: 'test-client',
  VITE_GOOGLE_API_KEY: 'test-key',
  VITE_GOOGLE_APP_ID: '1234',
};

async function ours(): Promise<Version> {
  Object.assign(process.env, names);
  const { folder } = await build('signin', false, 'compare/ours');
  const { answerSignin } = await import('#blood/site/site.js');
  const clock = {
    now: () => performance.now(),
    wall: () => ({ ns: Date.now() * 1e6 }),
    zoneOffset: ({ ns }: { ns: number }) =>
      -60 * new Date(ns / 1e6).getTimezoneOffset(),
    sleep() {},
  };
  const random = { bytes: (count: number) => Array.from(randomBytes(count)) };
  return {
    files: join(folder, 'static'),
    end(...said) {
      const { status, headers, body } = answerSignin(...said, clock, random);
      return new Response(body, { status, headers });
    },
  };
}

/** The original, built with what it is built with. */
async function theirs(): Promise<Version> {
  Object.assign(process.env, names);
  const page = join(root, 'apps/page');
  const files = join(dist, 'compare/original');
  const vite = (await import(
    createRequire(join(page, 'package.json')).resolve('vite')
  )) as { build: (settings: object) => Promise<unknown> };
  await vite.build({
    configFile: false,
    envDir: false,
    logLevel: 'error',
    root: join(page, 'desktop'),
    publicDir: join(page, 'public'),
    define: { 'import.meta.env.GT_PAGE_DESKTOP': '"true"' },
    build: {
      target: 'esnext',
      outDir: files,
      emptyOutDir: true,
      rolldownOptions: { input: join(page, 'desktop/google.html') },
    },
  });
  const { connectionCallback } = (await import(
    join(page, 'src/library/connectionPage.server.ts')
  )) as { connectionCallback: Version['end'] };
  return { files, end: connectionCallback };
}

const versions = new Map<boolean, Promise<Version>>();

/** How the app answers a browser that asks for a file, with the rules on what its pages may load. */
const { asset } = (await import(join(root, 'apps/desktop/src/assets.ts'))) as {
  asset: (folder: string, url: URL, isBrowser: boolean) => Promise<Response>;
};

/** What happens on Google's page. The first letter of the code in its address says which of them. */
const SCENES: Record<string, { after: string; task?: object }> = {
  a: { after: 'asking the app' },
  b: { after: 'Google is open' },
  c: { after: 'the browser blocked Google' },
  d: { after: 'signed in' },
  e: { after: 'cancelled at Google' },
  f: { after: 'an error at Google' },
  '0': { after: 'the app has gone' },
  '1': { after: 'choosing a document', task: { pick: true } },
  '2': { after: 'chose a document', task: { pick: true } },
  '3': { after: 'chose nothing', task: { pick: true } },
  '4': { after: 'an error while choosing', task: { pick: true } },
};

/** Google's scripts, as far as the page uses them. This runs in the page. */
function google(scene: string) {
  // A browser only opens another window after a click. This one can't say whether there was one, because Playwright
  // tells it that for everything it asks a page.
  let isClicked = false;
  addEventListener('click', () => (isClicked = true), true);
  const session = () => ({ access_token: 'test', expires_in: 3600 });
  type Said = Record<string, (value?: unknown) => void>;
  const oauth2 = {
    initTokenClient: ({ callback, error_callback }: Said) => ({
      requestAccessToken() {
        const problem: Record<string, string> = {
          c: isClicked ? '' : 'popup_failed_to_open',
          e: 'popup_closed',
          f: 'unknown',
        };
        if (problem[scene]) error_callback!({ type: problem[scene] });
        else if (scene !== 'b') callback!(session());
      },
    }),
    hasGrantedAllScopes: () => true,
  };
  const Action = { PICKED: 'picked', CANCEL: 'cancel', ERROR: 'error' };
  const mimeType = 'application/vnd.google-apps.document';
  class Chain {
    choose?: (said: object) => void;
    setCallback(choose: (said: object) => void) {
      this.choose = choose;
      return this;
    }
    setVisible() {
      const docs = [{ id: 'picked', mimeType }];
      if (scene === '2') this.choose!({ action: Action.PICKED, docs });
      if (scene === '3') this.choose!({ action: Action.CANCEL });
      if (scene === '4') this.choose!({ action: Action.ERROR });
    }
    build() {
      return this;
    }
    dispose() {}
  }
  for (const name of [
    'setMimeTypes',
    'setFileIds',
    'addView',
    'setAppId',
    'setDeveloperKey',
    'setOAuthToken',
  ])
    Object.assign(Chain.prototype, {
      [name](this: Chain) {
        return this;
      },
    });
  const picker = { Action, DocsView: Chain, PickerBuilder: Chain };
  Object.assign(globalThis, { google: { accounts: { oauth2 }, picker } });
}

/** The pages whose app goes away while they work. */
const lost = new WeakSet<Frame>();

/** Answers a browser in the place of the app. */
async function answer(route: Route, version: Version) {
  const request = route.request();
  const url = new URL(request.url());
  const { pathname } = url;
  const send = async (response: Response) =>
    route.fulfill({
      status: response.status,
      headers: Object.fromEntries(response.headers),
      body: Buffer.from(await response.arrayBuffer()),
    });
  if (pathname === '/google/claim') {
    const { claim } = request.postDataJSON() as { claim: string };
    const scene = claim[0]!;
    if (scene === 'a') return;
    if (scene === '0') lost.add(request.frame());
    const key = await crypto.subtle.exportKey(
      'jwk',
      await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, [
        'encrypt',
      ])
    );
    const session = { value: 'test', expires: Date.now() + 3_600_000 };
    const { task } = SCENES[scene]!;
    await route.fulfill({
      json: { key, task: task ? { ...task, session } : { pick: false } },
    });
  } else if (pathname === '/google/finish') {
    const status = lost.has(request.frame()) ? 410 : 200;
    await route.fulfill({ status, json: {} });
  } else if (pathname === '/return') {
    await route.fulfill({ status: 204 });
  } else if (pathname.startsWith('/end/')) {
    const [account, end] = pathname.split('/').slice(2);
    await send(version.end(account as Account, end === 'connected'));
  } else await send(await asset(version.files, url, true));
}

/** Plays the app for a browser, with our files or those of the original. */
export async function stage(context: BrowserContext, isOurs: boolean) {
  const version = versions.get(isOurs) ?? (isOurs ? ours() : theirs());
  versions.set(isOurs, version);
  await version;
  await context.route(`${APP}/**`, async (route) =>
    answer(route, await version)
  );
  await context.addInitScript(() => {
    // A tab that was just opened could close itself before anyone sees it.
    window.close = () => undefined;
    // What the page may not load is a difference too.
    document.addEventListener('securitypolicyviolation', (event) =>
      document.documentElement.setAttribute(
        'blocked',
        `${event.violatedDirective} ${event.blockedURI}`
      )
    );
  });
  await context.addInitScript(`(${google.toString()})(location.hash[1])`);
}

const credit: Look['act'] = async (page) => {
  const summary = page.locator('summary');
  if (!(await summary.isVisible())) return;
  if (!(await page.locator('details[open]').count())) await summary.click();
};

export const looks: Looks = {
  original: APP,
  stage,
  theme: 'theme',
  answers: [],
  pages: [
    ...ACCOUNTS.flatMap((account) =>
      ['connected', 'stopped'].map((end) => ({
        path: `/end/${account}/${end}`,
      }))
    ),
    { path: '/end/google/connected', after: 'about the picture', act: credit },
    ...Object.entries(SCENES).map(([scene, { after }]) => ({
      path: `/google.html#${scene.repeat(64)}`,
      after,
    })),
  ],
};
