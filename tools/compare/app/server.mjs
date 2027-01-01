// Serves both versions of the app's page to browsers. Each gives the address of the page, and `computer`, which makes
// what is around it for one scene.
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { app as web, dist } from '../../../apps/web/build/folders.ts';
import { Built, serve } from '../../../apps/web/serve/server.ts';
import { buildApp, google } from './build.mjs';
import { Host } from './host.mjs';
import { Ours } from './ours.mjs';

const APP = 'gtpage://app';

/** Listens at a port that is free. */
async function open(server) {
  await new Promise((resolve) => server.listen(0, 'localhost', resolve));
  return {
    url: `http://localhost:${server.address().port}`,
    close() {
      server.close();
      server.closeAllConnections();
    },
  };
}

/** The original, as Electron shows it at gtpage://app. */
export async function serveApp() {
  const built = await buildApp();
  const { asset, frameShell } = createRequire(import.meta.url)(built.host);
  const answers = new Map();
  const server = createServer(async ({ url }, response) => {
    const path = url.split('?')[0];
    if (!answers.has(path)) answers.set(path, answer(path));
    const { status, headers, body } = await answers.get(path);
    response.writeHead(status, headers).end(body);
  });
  const opened = await open(server);
  const origin = opened.url;
  async function answer(path) {
    const response =
      path === '/preview.html'
        ? new Response(frameShell(origin), {
            headers: {
              'Content-Type': 'text/html; charset=utf-8',
              'Content-Security-Policy': `sandbox allow-scripts; frame-ancestors ${origin}`,
            },
          })
        : await asset(built.page, new URL(APP + path));
    const headers = Object.fromEntries(
      [...response.headers].map(([name, value]) => [
        name,
        value.replaceAll(APP, origin),
      ])
    );
    const body = Buffer.from(await response.arrayBuffer());
    return { status: response.status, headers, body };
  }
  const program = built.host;
  return { ...opened, computer: (around) => new Host({ program, ...around }) };
}

/** The new version as it is in this repository now: its app for a browser, and the pages that it serves for a sign-in. */
export const buildOurs = () =>
  execFileSync(process.execPath, [join(web, 'build.ts'), 'app', 'signin'], {
    env: { ...process.env, ...google },
    stdio: 'inherit',
  });

/** That version, which apps/web/app shows in a browser. If it `isBuilt`, it's taken as it is there. */
export async function serveOurs(isBuilt) {
  if (!isBuilt) buildOurs();
  const built = new Built(join(dist, 'app'));
  const opened = await open(serve(() => built));
  return { ...opened, computer: (around) => new Ours(around) };
}
