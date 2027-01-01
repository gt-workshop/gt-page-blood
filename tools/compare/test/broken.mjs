// The original with one mistake in it, to see whether the tool finds the mistake. A small server passes on what the
// original answers, and adds a few lines to the page that break something.
import { createServer } from 'node:http';
import { get } from '../get.mjs';

/** Serves the original with these lines of style or script in every page. Gives the address and a way to stop. */
export async function breakIt(original, { style = '', script = '' }) {
  const added = `${style && `<style>${style}</style>`}${script && `<script>${script}</script>`}`;
  const server = createServer(async (request, response) => {
    const answer = await get(new URL(request.url, original), {
      headers: { accept: request.headers.accept ?? '*/*' },
    });
    const type = answer.headers.get('content-type') ?? '';
    let body = Buffer.from(await answer.arrayBuffer());
    if (type.startsWith('text/html'))
      body = body.toString().replace('<head>', `<head>${added}`);
    response.writeHead(answer.status, { 'content-type': type });
    response.end(body);
  });
  await new Promise((resolve) => server.listen(0, 'localhost', resolve));
  server.unref();
  return {
    url: `http://localhost:${server.address().port}`,
    stop: () => {
      server.closeAllConnections();
      server.close();
    },
  };
}
