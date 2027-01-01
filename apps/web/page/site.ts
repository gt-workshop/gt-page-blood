/** gt.page: the editor and the pages around it. */
import { globSync, readFileSync } from 'node:fs';
import { findPackageJSON } from 'node:module';
import { join } from 'node:path';
import type { Page as Written } from '#blood/site/site.js';
import { root } from '../build/folders.ts';
import { LATIN } from '../build/fonts.ts';
import type { Made, Page, Site } from '../build/site.ts';
import { google } from '../signin/names.ts';
import { addresses, EDITOR } from './addresses.ts';
import { depot } from './depot.ts';
import { editor } from './editor-page.ts';
import { grammars } from './grammars.ts';
import { pictures } from './pictures.ts';
import { visitors } from './visitors.ts';

/** The original holds the styles, the fonts and the pictures until it is gone. */
const original = join(root, 'apps/page');
const files = join(original, 'public');
export const style = (path: string) => join(original, 'src', path);

/** What every page loads, before styles of its own. */
export const SHEETS = [
  'workspace/host.css',
  'editor/page.css',
  'editor/surfaces.css',
].map(style);
/** What makes a large library fast. */
export const ROWS = join(import.meta.dirname, 'rows.css');
/** What makes a long document fast in a browser. */
export const FAR = join(import.meta.dirname, 'far.css');
/** What its HTML needs until the editor runs. */
const OPENING = join(import.meta.dirname, 'opening.css');

/** What the original makes in its folder of public files. */
const MADE = ['vendor.js', 'celsus.png', 'oauth/logo.png'];

const LOGO = '/gt-logo.svg';
const FONT = '/fonts/KatagamiText-s.p.0pcx5ymlqbm5x.woff2';
const MONO = '/fonts/KatagamiMono-s.3ab16mv8-q1q8.woff2';

type Head = Omit<import('#blood/site/site.js').Head, 'styles'>;

/** What every page has at its top, without scripts of its own. */
export const headOf = async (made: Made): Promise<Head> => ({
  title: 'GT Page',
  logo: made.file(LOGO),
  font: await made.font(FONT),
  early: made.early(style('workspace/appearance.js')),
  scripts: '',
});

/**
 * Only one word of the first screen is in the font for code. It brings its three
 * letters along, because the file with that font is half as large as the script.
 * Some browsers would load that file too if it came next in the list.
 */
async function insertMdx(made: Made) {
  const face = `font-family:"GT Page MDX";font-weight:100 700;src:url(${await made.letters(MONO, 'MDX')})`;
  return `@font-face{${face}}.toolbar .mdx-insert{font-family:"GT Page MDX",monospace}`;
}

/** An editor that somebody made is in a frame that counts as another website, and has these fonts too. */
export const FONTS = {
  src: '^/fonts/[^/]*\\.woff2$',
  headers: {
    'Access-Control-Allow-Origin': '*',
    'Cache-Control': 'public, max-age=31536000, immutable',
  },
  continue: true,
};

/** Installers from this machine are only for someone who builds them, never for the website. */
const built = process.env.VERCEL
  ? undefined
  : join(root, 'apps/desktop/dist/downloads');

/** What the settings say about this build. The checks are those that the original has installed. */
function versions() {
  const app = join(original, 'package.json');
  const grader = findPackageJSON('gt-grader', app);
  if (!grader) throw new Error('gt-grader isn’t installed');
  return { app: version(app), grader: version(grader) };
}
const version = (manifest: string) =>
  (JSON.parse(readFileSync(manifest, 'utf8')) as { version: string }).version;

/** The installers that the server has. */
async function installersThere() {
  const site = await import('#blood/site/site.js');
  return site.installersThere(depot(built));
}

/** What a visitor's own settings and the scripts can add to a page. */
const LATER = [
  '<html data-theme="dark" data-library-hidden data-writing-hidden data-custom-editor>',
  '<div data-suggestions="true">',
  '<dialog open data-held>',
];

/** The pages around the editor. */
async function around(made: Made, head: Head): Promise<Page[]> {
  const { downloadsPage, guideHtml, legalPages, writePage } =
    await import('#blood/site/site.js');
  const installers = await installersThere();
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
  blood: [
    'installers',
    'site',
    'site.node',
    'site.web',
    'page.opening_html',
    'page.web.main',
  ],
  scripts: {
    editor: 'page/editor.ts',
    guide: 'page/guide.ts',
    link: 'page/link.ts',
  },
  later: { rest: 'page/web/rest.js' },
  server: 'page/server.ts',
  sheets: { '/mdx.css': ['editor/mdx.css', 'editor/mdxDocs.css'].map(style) },
  // People write here, and a name from anywhere is in many texts.
  letters: LATIN,
  constants: async ({ file }) => ({
    INSTALLERS: await installersThere(),
    ART: file('/celsus.png'),
    MDX_STYLES: file('/mdx.css'),
    BUILT: built,
    GOOGLE: google(),
    GRAMMARS: grammars().address,
    IS_APP: false,
    VERSIONS: versions(),
  }),
  files: async () =>
    new Map([
      ...globSync('{*.{svg,jpg,png,css,js},fonts/*,oauth/*}', {
        cwd: files,
        exclude: MADE,
      }).map((path): [string, string] => [`/${path}`, join(files, path)]),
      ...(await pictures()),
      ...grammars().files,
    ]),
  async pages(made) {
    const { writePage, missing } = await import('#blood/site/site.js');
    const head = await headOf(made);
    const lost = missing();
    const pages: Page[] = [
      {
        path: '/404.html',
        styles: SHEETS,
        markup: [lost, ...LATER],
        html: (styles) => writePage({ ...head, styles }, lost),
      },
    ];
    const own = (script: string) =>
      made.early(join(import.meta.dirname, script));
    const early = head.early + own('early.js');
    const firstWords = `<script>${own('first-words.js')}</script>`;
    const scripts = made.script('editor');
    const more = await insertMdx(made);
    const versions = await editor(firstWords);
    const first = versions.map(({ body }) => body).concat(LATER);
    for (const { body, has } of versions)
      pages.push({
        path: '/',
        also: EDITOR,
        has,
        styles: [...SHEETS, ROWS, FAR, OPENING],
        more,
        first,
        html: (styles) => writePage({ ...head, early, styles, scripts }, body),
      });
    return [...pages, ...(await around(made, head))];
  },
  routes: {
    first: [
      {
        src: '^/oauth/client\\.json$',
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': 'public, max-age=3600',
        },
        continue: true,
      },
      FONTS,
      { src: '^/(?:download|updates/[^/]+|markdown)$', dest: '/server' },
    ],
    last: addresses,
  },
};
