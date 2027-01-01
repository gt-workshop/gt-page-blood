/**
 * GT Page as the app on a computer, in a browser. The app's own window isn't a
 * browser, so nobody gets this: `tools/compare` shows it beside the original's
 * app, and is the computer around it.
 */
import type { Site } from '../build/site.ts';
import { headOf, SHEETS, style, site as website } from '../page/site.ts';

/** The styles for GitHub are where the original has them among the others. */
const [host, ...editor] = SHEETS;
const github = (name: string) => style(`workspace/github${name}.css`);
const STYLES = [
  host,
  ...['Commit', 'Settings'].map(github),
  ...editor,
  ...['Project', 'Tree'].map(github),
];

export const site: Site = {
  blood: ['site', 'site.node', 'page.web.app.main'],
  scripts: { editor: 'app/editor.ts' },
  files: website.files,
  sheets: website.sheets,
  // The original's app has this browser with it.
  browsers: ['chrome150'],
  constants: async (made) => ({
    ...(await website.constants?.(made)),
    IS_APP: true,
  }),
  async pages(made) {
    const { title, font, early } = await headOf(made);
    return [
      {
        path: '/',
        styles: STYLES,
        // The same head as in the original's apps/page/desktop/index.html.
        html: (styles) => `<!doctype html>
<html lang="en-US">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${title}</title>
    <link rel="preload" as="font" type="font/woff2" href="${font}" crossorigin="anonymous">
    ${styles}
    <script>${early}</script>
    ${made.script('editor')}
  </head>
  <body></body>
</html>
`,
      },
    ];
  },
  routes: {
    // The frame of a saved editor may only read fonts that say so.
    first: website.routes.first.filter(({ src }) =>
      src?.startsWith('^/fonts/')
    ),
    last: [],
  },
};
