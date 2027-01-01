/** What a site's own file says about how to compare it, such as `page/looks.ts`. */
import type { Page } from 'playwright-core';
import type { Asked } from './answers.ts';

export type Looks = {
  /** Where the original runs. */
  original: string;
  /** The setting that holds the choice of light or dark. */
  theme: string;
  pages: Look[];
  /** Requests whose answers have to be the same. */
  answers: Asked[];
};

export type Look = {
  path: string;
  /** What happens before the pictures, if not nothing. */
  after?: string;
  act?: (page: Page) => Promise<void>;
  /** The widths of the window, if not all of them. */
  widths?: number[];
  /** Whether to compare only what is in the window, and not the whole page. */
  isWindow?: boolean;
};
