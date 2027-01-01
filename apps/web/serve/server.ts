/** Serves a built site on this computer, the way that Vercel does on the web. */
import { existsSync, readFileSync, statSync } from 'node:fs';
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from 'node:http';
import { extname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { brotliCompressSync, constants, gzipSync } from 'node:zlib';
import { hashed } from '../build/names.ts';
import { find, type Config } from './routes.ts';

const TYPES: Record<string, string> = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.md': 'text/plain; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.wasm': 'application/wasm',
  '.woff2': 'font/woff2',
};
/** What gets smaller when it is compressed. */
const TEXT = /^(?:text\/|image\/svg|application\/(?:json|wasm))/;

type Handler = (
  request: IncomingMessage,
  response: ServerResponse
) => void | Promise<void>;

/** What a browser can unpack, the smallest first. */
const PACKERS = {
  br: (body: Buffer) =>
    brotliCompressSync(body, {
      params: { [constants.BROTLI_PARAM_SIZE_HINT]: body.length },
    }),
  gzip: (body: Buffer) => gzipSync(body, { level: 9 }),
};

/** The files of one build. A new build needs a new one of these. */
export class Built {
  private readonly config: Config;
  private readonly files = new Map<string, Buffer>();
  private readonly packed = new Map<string, Buffer>();
  private handler: Promise<Handler> | undefined;
  private readonly folder: string;

  constructor(folder: string) {
    this.folder = folder;
    this.config = JSON.parse(
      readFileSync(join(folder, 'config.json'), 'utf8')
    ) as Config;
  }

  private path(address: string) {
    return join(this.folder, 'static', address);
  }

  async answer(request: IncomingMessage, response: ServerResponse) {
    const url = request.url ?? '/';
    const mark = url.indexOf('?');
    const path = mark < 0 ? url : url.slice(0, mark);
    const found = find(
      this.config,
      {
        path,
        query: new URLSearchParams(mark < 0 ? '' : url.slice(mark)),
        headers: request.headers,
      },
      // An address with `..` in it is never the name of a file.
      (address) =>
        !address.includes('/..') &&
        existsSync(this.path(address)) &&
        statSync(this.path(address)).isFile()
    );
    for (const [name, value] of Object.entries(found.headers))
      response.setHeader(name, value);
    if (found.what && 'server' in found.what) {
      const handler = await (this.handler ??= this.load(found.what.server));
      await handler(request, response);
      return;
    }
    response.statusCode = found.status;
    if (!found.what || !['GET', 'HEAD'].includes(request.method ?? '')) {
      if (found.what) response.statusCode = 405;
      response.end();
      return;
    }
    this.send(found.what.file, request, response);
  }

  private async load(name: string): Promise<Handler> {
    const file = join(this.folder, 'functions', name + '.func', 'index.mjs');
    // Node keeps a module for good, so a new build needs another address.
    const href = pathToFileURL(file).href + '?' + statSync(file).mtimeMs;
    const { default: handler } = (await import(href)) as { default: Handler };
    return handler;
  }

  private send(
    address: string,
    request: IncomingMessage,
    response: ServerResponse
  ) {
    const body = this.files.get(address) ?? readFileSync(this.path(address));
    this.files.set(address, body);
    const type = TYPES[extname(address)] ?? 'application/octet-stream';
    if (!response.hasHeader('content-type'))
      response.setHeader('Content-Type', type);
    if (!response.hasHeader('cache-control'))
      response.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
    const tag = `"${hashed('file', body).slice(-8)}"`;
    response.setHeader('ETag', tag);
    if (request.headers['if-none-match'] === tag) {
      response.statusCode = 304;
      response.end();
      return;
    }
    const packed = TEXT.test(type)
      ? this.pack(address, body, String(request.headers['accept-encoding']))
      : undefined;
    if (TEXT.test(type)) response.appendHeader('Vary', 'Accept-Encoding');
    if (packed) response.setHeader('Content-Encoding', packed.how);
    const sent = packed?.body ?? body;
    response.setHeader('Content-Length', sent.length);
    response.end(request.method === 'HEAD' ? undefined : sent);
  }

  private pack(address: string, body: Buffer, accepted: string) {
    for (const how of ['br', 'gzip'] as const) {
      if (!new RegExp(`\\b${how}\\b`).test(accepted)) continue;
      const key = how + address;
      const packed = this.packed.get(key) ?? PACKERS[how](body);
      this.packed.set(key, packed);
      return { how, body: packed };
    }
    return undefined;
  }
}

/**
 * Answers requests with the newest build. `before` may answer one itself, for
 * example to tell a page about changes.
 */
export function serve(
  newest: () => Built | Promise<Built>,
  before?: (request: IncomingMessage, response: ServerResponse) => boolean
) {
  return createServer((request, response) => {
    if (before?.(request, response)) return;
    void (async () => {
      try {
        await (await newest()).answer(request, response);
      } catch (error) {
        console.error(error);
        if (!response.headersSent) response.statusCode = 500;
        response.end();
      }
    })();
  });
}
