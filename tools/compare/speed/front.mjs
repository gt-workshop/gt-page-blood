// Serves a version the way the website's host does, whatever server it comes from: over HTTP/2, packed with brotli, and
// with files that stay in the browser for good if their names say what is in them. So the servers on this machine make
// no difference when two versions are measured. What a server needs to make a page isn't measured at all.
import { execFileSync } from 'node:child_process';
import { createHash, X509Certificate } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createSecureServer } from 'node:http2';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { brotliCompressSync, constants } from 'node:zlib';
import { get } from '../get.mjs';

const TEXT = /^(?:text\/|image\/svg|application\/(?:json|javascript|wasm))/;
/** What the host of the original keeps for good: see apps/page/vercel.json. The new version says it by itself. */
const KEPT = /^\/assets\/|^\/fonts\/.*\.woff2$/;
const KINDS = [
  [/javascript/, 'scripts'],
  [/css/, 'styles'],
  [/font/, 'fonts'],
  [/html/, 'page'],
];

/** A certificate that only the browser of this run trusts: browsers speak HTTP/2 with nobody else. */
export function makeCertificate() {
  const folder = mkdtempSync(join(tmpdir(), 'gt-page-front-'));
  const [key, cert] = ['key.pem', 'cert.pem'].map((name) => join(folder, name));
  try {
    execFileSync(
      'openssl',
      'req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -days 2 -subj /CN=localhost'
        .split(' ')
        .concat('-keyout', key, '-out', cert),
      { stdio: 'ignore' }
    );
    const pair = { key: readFileSync(key), cert: readFileSync(cert) };
    const spki = new X509Certificate(pair.cert).publicKey.export({
      type: 'spki',
      format: 'der',
    });
    const hash = createHash('sha256').update(spki).digest('base64');
    return { ...pair, flag: `--ignore-certificate-errors-spki-list=${hash}` };
  } finally {
    rmSync(folder, { recursive: true });
  }
}

/**
 * Gives the address, and in `sent` a list of what the browser got, with the bytes of each. `line` may be a slow one of
 * line.mjs.
 */
export async function openFront(url, { key, cert }) {
  const files = new Map();
  const front = { sent: [], line: undefined };
  async function load(path) {
    const response = await get(url + path);
    const type = response.headers.get('content-type') ?? '';
    // A quick build listens for the next one. That answer never ends, and the website's host has none.
    if (type === 'text/event-stream') {
      await response.body.cancel();
      return { status: 404, kind: 'other', body: Buffer.alloc(0), headers: {} };
    }
    const body = Buffer.from(await response.arrayBuffer());
    const isText = TEXT.test(type);
    const isKept =
      KEPT.test(path) ||
      /immutable/.test(response.headers.get('cache-control'));
    return {
      status: response.status,
      kind: KINDS.find(([pattern]) => pattern.test(type))?.[1] ?? 'other',
      body: isText
        ? brotliCompressSync(body, {
            params: {
              [constants.BROTLI_PARAM_QUALITY]: 9,
              [constants.BROTLI_PARAM_SIZE_HINT]: body.length,
            },
          })
        : body,
      headers: {
        'content-type': type,
        'cache-control': isKept
          ? 'public, max-age=31536000, immutable'
          : 'public, max-age=0, must-revalidate',
        etag: `"${createHash('sha256').update(body).digest('base64url').slice(0, 12)}"`,
        ...(isText && { 'content-encoding': 'br' }),
      },
    };
  }
  const server = createSecureServer(
    { key, cert },
    async (request, response) => {
      const path = request.url;
      // An empty page, from which the storage can be filled before the first visit.
      if (path === '/nothing-here-yet') {
        response.setHeader('content-type', 'text/html');
        response.end('<!doctype html>');
        return;
      }
      if (!files.has(path)) files.set(path, load(path));
      const { status, kind, body, headers } = await files.get(path);
      const has = request.headers['if-none-match'];
      const isSame = has !== undefined && has === headers.etag;
      const { line } = front;
      await line?.arrive(request);
      front.sent.push({ path, kind, bytes: isSame ? 0 : body.length });
      response.writeHead(isSame ? 304 : status, headers);
      const content = isSame ? undefined : body;
      if (line) line.send(request, response, content);
      else response.end(content);
    }
  );
  await new Promise((resolve) => server.listen(0, 'localhost', resolve));
  front.url = `https://localhost:${server.address().port}`;
  front.close = () => server.close();
  return front;
}
