/**
 * The HTML of the editor, which a visitor sees until `editor.ts` runs. There
 * is a version for every kind of computer, because the library offers the
 * installer for it, and each of them again for safe mode.
 */
import { hasQuery } from '../build/output.ts';
import type { Has } from '../build/site.ts';
import { visitors } from './visitors.ts';

type Editor = {
  body: string;
  /** Who gets this version, such as someone on a Mac. The one without is for everybody else. */
  has?: Has[];
};

/** `firstWords` is the script for the blank page behind the frame, which safe mode doesn't have. */
export async function editor(firstWords: string): Promise<Editor[]> {
  // The compiled code knows by this name that it isn't in the app.
  Object.assign(globalThis, { IS_APP: false });
  const { openingHtml } = await import('#blood/page.opening_html/page.js');
  return [
    ...visitors.map(({ has = [], installer }) => ({
      has: [...has, hasQuery('safe')],
      body: openingHtml(installer, true),
    })),
    ...visitors.map(({ has, installer }) => ({
      has,
      body: openingHtml(installer, false) + firstWords,
    })),
  ];
}
