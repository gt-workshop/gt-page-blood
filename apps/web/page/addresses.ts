/**
 * Documents on other sites open in the editor at `gt.page/https://github.com/..`.
 * These rules are for everyone who writes that in another way.
 */
import type { Route } from '../build/site.ts';

/** A server and what follows, without a slash too many. */
const SOURCE = '[^/]+(?:/[^/]+)*';

/** The addresses that the editor answers. Vercel makes one slash out of two before a rule sees them. */
export const EDITOR = `/https:/{1,2}${SOURCE}`;

/** One redirect less there, and the editor writes the address in full. */
const HTTPS = process.env.VERCEL ? '/https:/' : '/https://';
/** An address without its `https://`, perhaps with slashes at the end. */
const BARE = '^/((?:[\\w-]+\\.)+[a-z]{2,}(?=/)(?:/[^/]+)*)/*$';

export const addresses: Route[] = [
  {
    src: `^/(https:/{1,2}${SOURCE})/+$`,
    status: 307,
    headers: { Location: '/$1' },
  },
  // The function can't lose which tab of a Google Doc it is.
  { src: BARE, has: [{ type: 'query', key: 'tab' }], dest: '/server' },
  { src: BARE, status: 307, headers: { Location: `${HTTPS}$1` } },
  // Addresses that are encoded as a whole, and repeated slashes.
  { src: '^/(?:https:/.*|https%3a%2f%2f[^/]+|.*//.*)$', dest: '/server' },
  // `/legal/` is `/legal`.
  { src: '^/(.*[^/])/+$', status: 307, headers: { Location: '/$1' } },
];
