/** What a site's own file says about how to compare it, such as `page/looks.ts`. */
import type { BrowserContext, Page } from 'playwright-core';
import type { Asked } from './answers.ts';
import type { Walk } from './walks.ts';

export type Looks = {
  /** Where the original runs. */
  original: string;
  /**
   * For pages that an app serves: answers a browser in the place of the app, as
   * our version or the original. Then neither has to run.
   */
  stage?: (context: BrowserContext, isOurs: boolean) => Promise<void>;
  /** The setting that holds the choice of light or dark. */
  theme: string;
  pages: Look[];
  /** Requests whose answers have to be the same. */
  answers: Asked[];
  /** What people do with the pages. */
  walks?: Walk[];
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
