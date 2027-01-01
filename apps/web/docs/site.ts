/** The documentation of GT Page and gt-grader. */
import { join } from 'node:path';
import type { Product } from '#blood/docs/docs.js';
import { root } from '../build/folders.ts';
import { WESTERN } from '../build/fonts.ts';
import type { Page, Site } from '../build/site.ts';
import { readGuides } from './guides.ts';

/** The original holds the guides, the styles and the logo until it is gone. */
const original = join(root, 'apps/docs');
const fonts = join(root, 'apps/page/public/fonts');

const TEXT = 'KatagamiText-s.p.0pcx5ymlqbm5x.woff2';
const FONTS = [
  TEXT,
  'KatagamiText_Italic-s.p.2k9c1o9it6lv2.woff2',
  'KatagamiMono-s.3ab16mv8-q1q8.woff2',
];
const STYLES = [join(original, 'src/docs.css')];

/** What a reader's own settings and the scripts can add to a page. */
const LATER = [
  '<html data-theme="dark">',
  '<details open>',
  '<dialog open class="drawer">',
  '<dialog open class="search-dialog">',
  '<div class="dialog-content">',
];

/**
 * The address of the website. Links to assistants name it, and the script of a
 * page that is somewhere else corrects them.
 */
const { VERCEL_PROJECT_PRODUCTION_URL: known } = process.env;
const origin = known ? `https://${known}` : 'http://localhost:3012';

export const site: Site = {
  blood: ['docs', 'docs.web'],
  scripts: { search: 'docs/search.ts', grading: 'docs/grading.ts' },
  server: 'docs/server.ts',
  letters: WESTERN,
  // The slash beside the logo is.
  light: true,
  async constants({ keep }) {
    const { closeButton, Guide_listed, Guide_searched, PRODUCTS } =
      await import('#blood/docs/docs.js');
    const guides = await readGuides();
    const index = (product: Product) => {
      const own = guides.filter(({ place }) => place.product === product);
      return keep(`${product}.json`, JSON.stringify(own.map(Guide_searched)));
    };
    return {
      GUIDES: guides.map(Guide_listed),
      ORIGIN: origin,
      CLOSE: closeButton(),
      INDEXES: Object.fromEntries(PRODUCTS.map((one) => [one, index(one)])),
    };
  },
  files: async () =>
    new Map([
      ...['gt-logo.svg', 'Katagami-OFL.txt'].map((file): [string, string] => [
        `/${file}`,
        join(original, 'public', file),
      ]),
      ...FONTS.map((file): [string, string] => [
        `/fonts/${file}`,
        join(fonts, file),
      ]),
    ]),
  async pages(made) {
    const { guideBody, writeFull, writeGuide, writeMissing, writeStates } =
      await import('#blood/docs/docs.js');
    const site = {
      guides: await readGuides(),
      editor: made.isQuick ? 'http://localhost:9463/' : 'https://gt.page/',
      origin,
    };
    const head = {
      logo: made.file('/gt-logo.svg'),
      font: await made.font(`/fonts/${TEXT}`),
      early: made.early(join(import.meta.dirname, 'appearance.js')),
      styles: '',
      scripts: '',
    };
    const bodies = site.guides.map((guide) => guideBody(site, guide));
    // All guides have the same styles, so that one can take the place of another.
    const markup = [...bodies, writeStates(site), ...LATER];
    made.text('/llms-full.txt', writeFull(site));
    for (const { path, markdown } of site.guides)
      made.text(`/${path}.md`, markdown);
    const scripts = await made.embed('docs/reader.ts');
    const pages: Page[] = site.guides.map((guide) => ({
      path: `/${guide.path}`,
      styles: STYLES,
      markup,
      html: (styles) => writeGuide(site, guide, { ...head, styles, scripts }),
    }));
    const missing = writeMissing(head);
    pages.push({
      path: '/404.html',
      styles: STYLES,
      markup: [missing, ...LATER],
      html: (styles) => writeMissing({ ...head, styles }),
    });
    return pages;
  },
  routes: {
    first: [
      {
        src: '^/fonts/[^/]*\\.woff2$',
        headers: { 'Cache-Control': 'public, max-age=31536000, immutable' },
        continue: true,
      },
      {
        src: '^/.*\\.md$',
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        continue: true,
      },
      {
        src: '^/(?:page/start)?$',
        status: 307,
        headers: { Location: '/page' },
      },
      { src: '^/llms\\.txt$', dest: '/server' },
    ],
    last: [
      { src: '^/.*\\.md$', dest: '/server' },
      // Repeated slashes, and some at the end.
      {
        src: '^(.*?)/{2,}([^/].*?)/*$',
        status: 307,
        headers: { Location: '$1/$2' },
      },
      { src: '^(.*[^/])/+$', status: 307, headers: { Location: '$1' } },
    ],
  },
};
