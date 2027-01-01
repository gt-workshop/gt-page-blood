/**
 * The HTML of the editor, which a visitor sees until `editor.ts` runs. This is
 * a placeholder until `packages/page` draws it.
 */
import type { Has } from '../build/site.ts';

type Editor = {
  title: string;
  body: string;
  /** Who gets this version, such as someone on a Mac. The one without is for everybody else. */
  has?: Has[];
};

export function editor(): Editor[] {
  return [{ title: 'GT Page', body: '<div id="editor"></div>' }];
}
