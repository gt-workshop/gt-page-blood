/** Decides what answers a request, by the rules that the build wrote for Vercel. */
import type { Has, Route } from '../build/site.ts';

export type Config = {
  routes: Route[];
  /** The address of a file that has another name. */
  overrides: Record<string, { path: string }>;
};

/** A request, as far as the rules look at it. */
export type Asked = {
  path: string;
  query: URLSearchParams;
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
  config: Config,
  asked: Asked,
  isFile: (address: string) => boolean
): Found {
  const headers: Record<string, string> = {};
  const look = (path: string): Found['what'] => {
    const name = path === '/' ? 'index.html' : path.slice(1);
    const page = Object.entries(config.overrides).find(
      ([, { path }]) => path === name
    );
    if (page) return { file: '/' + page[0] };
    if (name in config.overrides) return;
    if (isFile('/' + name)) return { file: '/' + name };
    if (path === '/server') return { server: path };
    return;
  };
  for (const route of config.routes) {
    if ('handle' in route) {
      const what = look(asked.path);
      if (what) return { what, status: 200, headers };
      continue;
    }
    const match = new RegExp(route.src).exec(asked.path);
    if (!match || (!route.has?.every((one) => fits(one, asked)) && route.has))
      continue;
    for (const [name, value] of Object.entries(route.headers ?? {}))
      headers[name] = value.replace(/\$(\d)/g, (_, n) => match[n] ?? '');
    if (route.continue) continue;
    const dest = route.dest?.replace(/\$(\d)/g, (_, n) => match[n] ?? '');
    const what = dest === undefined ? undefined : look(dest);
    return { what, status: route.status ?? 200, headers };
  }
  return { what: undefined, status: 404, headers };
}

function fits({ type, key, value }: Has, { query, headers }: Asked) {
  const found = type === 'query' ? query.get(key) : headers[key];
  if (found === undefined || found === null) return false;
  return (
    value === undefined || new RegExp(`^(?:${value})$`).test(String(found))
  );
}
