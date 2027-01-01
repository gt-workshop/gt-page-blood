// Serves the built page of the original as the app to browsers, as Electron does it at gtpage://app.
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { buildApp } from './build.mjs';

const APP = 'gtpage://app';

/** Gives the address of the page, and the file with what the app does outside of it. */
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
  await new Promise((resolve) => server.listen(0, 'localhost', resolve));
  const origin = `http://localhost:${server.address().port}`;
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
  return {
    url: origin,
    program: built.host,
    close() {
      server.close();
      server.closeAllConnections();
    },
  };
}
