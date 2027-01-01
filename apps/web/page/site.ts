/** gt.page: the editor and the pages around it. */
import { globSync } from 'node:fs';
import { join } from 'node:path';
import { root } from '../build/folders.ts';
import type { Page, Route, Site } from '../build/site.ts';
import { editor } from './editor-page.ts';

/** The original holds the styles, the fonts and the pictures until it is gone. */
const original = join(root, 'apps/page');
const files = join(original, 'public');
const style = (path: string) => join(original, 'src', path);

/** What every page loads, before styles of its own. */
export const SHEETS = [
  'workspace/host.css',
  'editor/page.css',
  'editor/surfaces.css',
].map(style);

const LOGO = '/gt-logo.svg';
const FONT = '/fonts/KatagamiText-s.p.0pcx5ymlqbm5x.woff2';

/** Another website after the slash, such as `gt.page/https://github.com/..`, opens in the editor. */
const addresses: Route[] = [
  // Vercel makes one slash out of two before anything here sees them.
  { src: '^/https:/{1,2}[^/].*$', dest: '/' },
];

export const site: Site = {
  blood: ['site'],
  scripts: { editor: 'page/editor.ts' },
  files: () =>
    new Map(
      globSync('{*.{svg,jpg,png},fonts/*,oauth/*}', { cwd: files }).map(
        (path) => [`/${path}`, join(files, path)]
      )
    ),
  async pages(made) {
    const { writePage, missing } = await import('#blood/site/site.js');
    const head = {
      title: 'GT Page',
      logo: made.file(LOGO),
      font: made.file(FONT),
      early: made.inline(style('workspace/appearance.js')),
      scripts: '',
    };
    const lost = missing();
    const pages: Page[] = [
      {
        path: '/404',
        styles: SHEETS,
        markup: [lost],
        html: (styles) => writePage({ ...head, styles }, lost),
      },
    ];
    for (const { title, body, has } of editor())
      pages.push({
        path: '/',
        has,
        styles: SHEETS,
        html: (styles) =>
          writePage(
            { ...head, title, styles, scripts: made.script('editor') },
            body
          ),
      });
    return pages;
  },
  routes: [
    {
      src: '^/oauth/client\\.json$',
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'public, max-age=3600',
      },
      continue: true,
    },
    {
      src: '^/fonts/[^/]*\\.woff2$',
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'public, max-age=31536000, immutable',
      },
      continue: true,
    },
    // `/legal/` is `/legal`.
    {
      src: '^/([^:]*[^:/])/+$',
      status: 307,
      headers: { Location: '/$1' },
    },
    ...addresses,
    { handle: 'filesystem' },
  ],
};
