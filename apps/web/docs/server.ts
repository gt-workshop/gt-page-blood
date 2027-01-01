/** Answers agents that ask for the list of all guides, or for a guide that isn't there. */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { writeIndex } from '#blood/docs/docs.js';

export default function handle(
  { headers, method, url }: IncomingMessage,
  response: ServerResponse
) {
  const isList = /^\/llms\.txt(?:\?|$)/i.test(url ?? '');
  const isFound = isList && (method === 'GET' || method === 'HEAD');
  // The links in the list start with the address at which someone asks. Vercel says how they connected to it.
  const scheme = headers['x-forwarded-proto'] === 'https' ? 'https' : 'http';
  const text = isFound
    ? writeIndex(GUIDES, `${scheme}://${headers.host}`)
    : 'Page not found';
  response
    .writeHead(isFound ? 200 : 404, {
      'Content-Type': 'text/plain; charset=utf-8',
    })
    .end(text);
}
