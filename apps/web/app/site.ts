/**
 * GT Page as the app on a computer, in a browser. The app's own window isn't a
 * browser, so nobody gets this: `tools/compare` shows it beside the original's
 * app, and is the computer around it.
 */
import type { Site } from '../build/site.ts';
import { headOf, SHEETS, site as website } from '../page/site.ts';

export const site: Site = {
  blood: ['site', 'site.node', 'page.web.app.main'],
  scripts: { editor: 'app/editor.ts' },
  files: website.files,
  sheets: website.sheets,
  constants: async (made) => ({
    ...(await website.constants?.(made)),
    IS_APP: true,
  }),
  async pages(made) {
    const { writePage } = await import('#blood/site/site.js');
    const head = { ...headOf(made), scripts: made.script('editor') };
    return [
      {
        path: '/',
        styles: SHEETS,
        html: (styles) => writePage({ ...head, styles }, ''),
      },
    ];
  },
  routes: { first: [], last: [] },
};
