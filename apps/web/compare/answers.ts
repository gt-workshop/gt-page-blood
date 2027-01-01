/** Compares what two servers answer to requests that aren't about a look: redirects, errors and files. */
import { request } from 'node:http';

/** A request to both servers. */
export type Asked = {
  method?: string;
  /** Goes to the server exactly as it is here. */
  path: string;
  /** Headers, given the address of the server. */
  headers?: (site: string) => Record<string, string>;
  body?: string;
  /** The status that we answer on purpose where the original has something else. */
  ours?: number;
};

/** What matters about an answer, apart from its type and whether someone may keep it. */
const HEADERS = [
  'location',
  'content-disposition',
  'content-security-policy',
  'referrer-policy',
  'x-content-type-options',
];

/** The status, those headers and the text of an answer, one on each line. */
const ask = (site: string, { method = 'GET', path, headers, body }: Asked) =>
  new Promise<string>((done, fail) => {
    const { hostname, port } = new URL(site);
    request(
      { hostname, port, path, method, headers: headers?.(site) ?? {} },
      (answer) => {
        const parts: Buffer[] = [];
        answer.on('data', (part: Buffer) => parts.push(part));
        answer.on('end', () => {
          const type = answer.headers['content-type']?.split(';')[0] ?? '';
          const lines = [`${answer.statusCode} ${type}`.trim()];
          // How long to keep a file is up to the server that it comes from.
          if (answer.headers['cache-control'] === 'no-store')
            lines.push('no-store');
          for (const name of HEADERS) {
            const value = answer.headers[name];
            if (value) lines.push(`${name}: ${String(value)}`);
          }
          // Pages are compared by how they look.
          if (type !== 'text/html')
            lines.push(Buffer.concat(parts).toString('utf8'));
          done(lines.join('\n').trim().replaceAll(site, 'here'));
        });
      }
    )
      .on('error', fail)
      .end(body);
  });

const short = (answer: string) => answer.replaceAll('\n', ' | ').slice(0, 300);

/** What differs, in words. */
export async function compareAnswers(
  asked: Asked[],
  ours: string,
  original: string
) {
  const found: string[] = [];
  await Promise.all(
    asked.map(async (one) => {
      const [mine, theirs] = await Promise.all([
        ask(ours, one),
        ask(original, one),
      ]);
      if (one.ours ? !mine.startsWith(String(one.ours)) : mine !== theirs)
        found.push(
          `${one.method ?? 'GET'} ${one.path}\n  ours:   ${short(mine)}\n  theirs: ${short(theirs)}`
        );
    })
  );
  return found;
}
