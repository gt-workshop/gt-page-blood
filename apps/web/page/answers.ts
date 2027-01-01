/** Requests to gt.page that the original and our build have to answer alike. */
import type { Asked } from '../compare/answers.ts';

/** What someone sends from a page of the same site. */
const post = (body: unknown, more: Record<string, string> = {}): Asked => ({
  method: 'POST',
  path: '/markdown',
  headers: (site) => ({
    origin: site,
    'content-type': 'application/json',
    ...more,
  }),
  body: typeof body === 'string' ? body : JSON.stringify(body),
});
const FILE = 'https://docs.example.org/Guide%20one.mdx';
const nobody = 'https://gt-page.invalid/guide.md';

const addresses = `
  /github.com/a/b.md /github.com/a/ /github.com/a/?x=1 /github.com/a/b.md?plain=1
  /github.com/a/b%20c.md /github.com/a/b%2Fc.md /github.com/a/caf%C3%A9.md /github.com/
  /github.com /GitHub.com/A/B.md /https://GitHub.com/A /https:/github.com/a/b
  /https:/github.com/a/b/ /https://github.com/a/b/ /https://github.com/a/b/?tab=1
  /https://github.com /https://github.com/ /https:///github.com/a
  /https%3A%2F%2Fgithub.com%2Fa%2Fb /https%3A%2F%2Fgithub.com%2Fa%2Fb%2520c
  /https%3a%2f%2fgithub.com%2fa%2fb%3Ftab%3Dt.1%26safe%3D1%23c?safe
  /https%3A%2F%2F%zz /https%3A//github.com/a /http://github.com/a /a.b/c
  /docs.google.com/document/d/abc/edit /docs.google.com/document/d/abc/edit?tab=t.0
  /docs.google.com/document/d/abc/edit/?safe=&tab=t.0
  /https://docs.google.com/document/d/abc/edit?tab=t.0&safe /x//y /legal// /legal/
  /legal/?a=1 /legal/terms/ /legal//terms /LEGAL /Legal/Terms /legal?safe /?safe /?safe=1
  /https://github.com/a//b /github.com//a /https:/x /https:/ /https://x /updates /updates/
  /updates/a/b /updates/latest-mac.yml /updates/latest%2Dmac.yml /updates/__proto__
  /download /download?platform=macos /download?platform=../../app.exe /index.html
  /oauth/client.json /gt-logo.svg /connection.css /nope /legal/nope /https://github.com/a/b?q=a+b&c
`;

export const answers: Asked[] = [
  ...addresses
    .trim()
    .split(/\s+/)
    .map((path) => ({ path })),
  // The original draws an empty page for these.
  { method: 'POST', path: '/download', ours: 405 },
  { path: '/markdown', ours: 403 },
  { method: 'HEAD', path: '/legal' },
  { method: 'HEAD', path: '/download' },
  { method: 'HEAD', path: '/updates/latest.yml' },
  post({ url: FILE }, { origin: 'https://other.example' }),
  post({ url: FILE }, { 'content-type': 'text/plain' }),
  post({ url: FILE }, { 'content-type': 'application/jsonp' }),
  post(''),
  post('no json'),
  post('[]'),
  post({}),
  post({ url: 4 }),
  post({ url: FILE }, { 'content-type': 'application/json; charset=utf-8' }),
  post({ url: nobody }),
  post({ url: 'x'.repeat(2_000_000) }),
  ...[
    '?token=secret',
    '#heading',
    ['https:', 'http:'],
    ['https://', 'https://user:pass@'],
    ['.mdx', ''],
    ['docs.example.org', 'docs.example.org:444'],
    ['docs.example.org', 'localhost'],
    ['docs.example.org', '127.0.0.1'],
    ['docs.example.org', '2130706433'],
    ['docs.example.org', '[::1]'],
  ].map((change) =>
    post({
      url:
        typeof change === 'string'
          ? FILE + change
          : FILE.replace(change[0]!, change[1]!),
    })
  ),
];
