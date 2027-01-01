/** Answers what no file of the website does, on Vercel and in the local server. */
import { constants } from 'node:fs';
import { open } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join } from 'node:path';
import type { Request } from '#blood/site.node/site.js';
import { answer } from '#blood/site.node/site/node.js';
import { depot } from './depot.ts';

/** The most that anyone has to send, in bytes. */
const MOST = 1_500_000;

/** Reads a file only if it is one, and not a link that someone put in its place. */
const PLAIN = constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK;

export default async function handle(
  request: IncomingMessage,
  response: ServerResponse
) {
  const gone = new AbortController();
  response.once('close', () => gone.abort());
  const asked: Request = {
    method: request.method as Request['method'],
    url: address(request),
    headers: Object.entries(request.headers).map(([name, value]) => [
      name,
      String(value),
    ]),
    body: await read(request),
  };
  const given = await answer(asked, gone.signal, depot(BUILT));
  if (given.$ === 'Page') {
    const { status, headers, body } = given.page;
    response.writeHead(status, headers.flat()).end(body);
    return;
  }
  const headers = given.headers.flat();
  if (asked.method === 'HEAD') {
    response.writeHead(200, headers).end();
    return;
  }
  const file = await open(join(BUILT!, given.file), PLAIN);
  response.writeHead(200, headers);
  file.createReadStream().pipe(response);
}

/** The address as the visitor wrote it. Vercel says how they connected to it. */
function address({ url, headers }: IncomingMessage) {
  const scheme = headers['x-forwarded-proto'] === 'https' ? 'https' : 'http';
  return `${scheme}://${headers.host}${url}`;
}

/**
 * What was sent, or nothing when it is more than that. All of it is read,
 * because the next request on this connection comes after it.
 */
const read = (request: IncomingMessage) =>
  new Promise<string>((done, fail) => {
    const parts: Buffer[] = [];
    let size = 0;
    request.on('data', (part: Buffer) => {
      size += part.length;
      if (size <= MOST) parts.push(part);
    });
    request.on('end', () =>
      done(size > MOST ? '' : Buffer.concat(parts).toString('utf8'))
    );
    request.on('error', fail);
  });
