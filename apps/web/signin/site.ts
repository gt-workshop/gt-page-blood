/**
 * What the app on a computer serves to the person's browser for a sign-in: the
 * page that signs them in to Google, and the files of the pages that
 * `site.answer_signin` writes. The app takes them from `dist/signin/static`.
 */
import { join } from 'node:path';
import { root } from '../build/folders.ts';
import type { Site } from '../build/site.ts';
import { google } from './names.ts';

const original = join(root, 'apps/page');

/** What the script can add to the page. */
const LATER = [
  '<html data-theme="dark">',
  '<div data-state="ready">',
  '<div data-state="cancelled">',
  '<div data-state="stopped">',
  '<button type="button">',
  '<details open>',
];

export const site: Site = {
  blood: ['site', 'site.google', 'site.google.web'],
  scripts: { google: 'signin/google.ts' },
  constants: async () => ({ GOOGLE: google() }),
  files: async () =>
    new Map(
      [
        'gt-logo.svg',
        'connection.css',
        'connection-art.js',
        'rosetta.jpg',
        'fonts/InterVariable.woff2',
        // Whatever Google's own window takes from the page.
        'fonts/KatagamiText-s.p.0pcx5ymlqbm5x.woff2',
      ].map((file) => [`/${file}`, join(original, 'public', file)])
    ),
  async pages(made) {
    const { signinHtml, writeSignin } = await import('#blood/site/site.js');
    const { openingHtml } = await import('#blood/site.google/site/google.js');
    const body = openingHtml(new Date().getFullYear());
    return [
      {
        path: '/google.html',
        styles: ['public/connection.css', 'src/editor/page.css'].map((file) =>
          join(original, file)
        ),
        markup: [body, signinHtml('google', true, '', 0), ...LATER],
        html: (styles) =>
          writeSignin(
            'GT Page · Google Docs',
            `${styles}<script src="/connection-art.js" defer></script>${made.script('google')}`,
            body
          ),
      },
    ];
  },
  routes: { first: [], last: [] },
};
