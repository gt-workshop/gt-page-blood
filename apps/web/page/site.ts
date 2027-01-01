/** gt.page: the editor and the pages around it. */
import { globSync } from 'node:fs';
import { join } from 'node:path';
import type { Installer, Page as Written } from '#blood/site/site.js';
import { root } from '../build/folders.ts';
import type { Made, Page, Route, Site } from '../build/site.ts';
import { editor } from './editor-page.ts';
import { pictures } from './pictures.ts';
import { visitors } from './visitors.ts';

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

/** What the original makes in its folder of public files. */
const MADE = ['vendor.js', 'celsus.png', 'oauth/logo.png'];

const LOGO = '/gt-logo.svg';
const FONT = '/fonts/KatagamiText-s.p.0pcx5ymlqbm5x.woff2';

type Head = Omit<import('#blood/site/site.js').Head, 'styles'>;

/** Another website after the slash, such as `gt.page/https://github.com/..`, opens in the editor. */
const addresses: Route[] = [
  // Vercel makes one slash out of two before anything here sees them.
  { src: '^/https:/{1,2}[^/].*$', dest: '/' },
];

/** The installers that the server has. */
const installers: Installer[] = [];

/** What a visitor's own settings and the scripts can add to a page. */
const LATER = [
  '<html data-theme="dark" data-library-hidden data-writing-hidden data-custom-editor>',
  '<dialog open data-held>',
];

/** The pages around the editor. */
async function around(made: Made, head: Head): Promise<Page[]> {
  const { downloadsPage, guideHtml, legalPages, writePage } =
    await import('#blood/site/site.js');
  const guides = installers.map((one) => guideHtml(one));
  const page = (
    written: Written,
    sheet: string,
    rest: Partial<Page>,
    scripts: string
  ): Page => ({
    path: written.address,
    styles: [...SHEETS, style(sheet)],
    html: (styles) =>
      writePage(
        { ...head, title: written.title, styles, scripts },
        written.body
      ),
    ...rest,
  });
  const framed = await made.embed('page/framed.ts');
  const versions = visitors.map(({ has, installer }) => ({
    has,
    pages: legalPages(installer),
  }));
  const markup = versions
    .flatMap(({ pages }) => pages.map(({ body }) => body))
    .concat(LATER, guides);
  const downloads = downloadsPage(installers);
  return [
    ...versions.flatMap(({ has, pages }) =>
      pages.map((one) => page(one, 'legal/legal.css', { has, markup }, framed))
    ),
    page(
      downloads,
      'workspace/downloads.css',
      { markup: [downloads.body, ...LATER, ...guides] },
      installers.length ? await made.embed('page/downloads.ts') : ''
    ),
  ];
}

export const site: Site = {
  blood: ['site', 'site.web', 'page.opening_html', 'page.web.main'],
  scripts: {
    editor: 'page/editor.ts',
    guide: 'page/guide.ts',
    link: 'page/link.ts',
  },
  constants: (file) => ({
    INSTALLERS: installers,
    ART: file('/celsus.png'),
    IS_APP: false,
  }),
  files: async () =>
    new Map([
      ...globSync('{*.{svg,jpg,png,css,js},fonts/*,oauth/*}', {
        cwd: files,
        exclude: MADE,
      }).map((path): [string, string] => [`/${path}`, join(files, path)]),
      ...(await pictures()),
    ]),
  async pages(made) {
    const { writePage, missing } = await import('#blood/site/site.js');
    const head: Head = {
      title: 'GT Page',
      logo: made.file(LOGO),
      font: made.file(FONT),
      early: made.early(style('workspace/appearance.js')),
      scripts: '',
    };
    const lost = missing();
    const pages: Page[] = [
      {
        path: '/404',
        styles: SHEETS,
        markup: [lost, ...LATER],
        html: (styles) => writePage({ ...head, styles }, lost),
      },
    ];
    for (const { body, has } of await editor())
      pages.push({
        path: '/',
        has,
        styles: SHEETS,
        html: (styles) =>
          writePage({ ...head, styles, scripts: made.script('editor') }, body),
      });
    return [...pages, ...(await around(made, head))];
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
