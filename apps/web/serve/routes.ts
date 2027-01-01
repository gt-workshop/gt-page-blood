/** Decides what answers a request, by the rules that the build wrote for Vercel. */
import type { Has, Route } from '../build/site.ts';

export type Config = { routes: (Route | { handle: 'filesystem' })[] };

/** A request, as far as the rules look at it. */
export type Asked = {
  path: string;
  /** What follows the path, with its `?`, or nothing. */
  search: string;
  headers: Record<string, string | string[] | undefined>;
};

export type Found = {
  /** A file, a function, or neither for an answer that only has headers. */
  what: { file: string } | { server: string } | undefined;
  status: number;
  headers: Record<string, string>;
};

/** `isFile` says whether the build has a file with this address. */
export function find(
  { routes }: Config,
  asked: Asked,
  isFile: (address: string) => boolean
): Found {
  const headers: Found['headers'] = {};
  const look = (path: string): Found['what'] => {
    if (isFile(path)) return { file: path };
    return path === '/server' ? { server: path } : undefined;
  };
  for (const route of routes) {
    if ('handle' in route) {
      const what = look(asked.path);
      if (what) return { what, status: 200, headers };
      continue;
    }
    const match = new RegExp(route.src, 'i').exec(asked.path);
    if (!match || !(route.has ?? []).every((one) => fits(one, asked))) continue;
    const fill = (text: string) =>
      text.replace(/\$(\d)/g, (_, n) => match[n] ?? '');
    for (const [name, value] of Object.entries(route.headers ?? {}))
      headers[name] = fill(value);
    if (route.continue) continue;
    if (headers.Location) headers.Location += asked.search;
    return {
      what: route.dest === undefined ? undefined : look(fill(route.dest)),
      status: route.status ?? 200,
      headers,
    };
  }
  return { what: undefined, status: 404, headers };
}

function fits({ type, key, value }: Has, { search, headers }: Asked) {
  const found =
    type === 'query' ? new URLSearchParams(search).get(key) : headers[key];
  if (found === undefined || found === null) return false;
  return (
    value === undefined || new RegExp(`^(?:${value})$`).test(String(found))
  );
}
