/**
 * What a website is made of. Each of them has a file that says so, such as
 * `page/site.ts`, and everything else here works for both.
 */
export type Site = {
  /** The Blood packages it needs, which land in `dist/blood`. */
  blood: string[];
  /** What runs in a browser: a name, and the file in this folder that starts it. */
  scripts: Record<string, string>;
  /** Files that are served as they are: their address, and where they come from. */
  files: () => Promise<Map<string, string>>;
  /** What the scripts can use by name, because only the build knows it. */
  constants?: (file: Made['file']) => Record<string, unknown>;
  /** The pages, once the scripts and files have their names. */
  pages: (made: Made) => Promise<Page[]>;
  /** What answers a request that no file does: a file that exports a function. */
  server?: string;
  /** Headers and redirects, in the words of Vercel's `config.json`. */
  routes: Route[];
};

/** What the pages of a site can refer to. */
export type Made = {
  /** The address of a file that can be cached forever, for `/gt-logo.svg`. */
  file: (address: string) => string;
  /** The tags that load a script without holding up the page. */
  script: (name: string) => string;
  /** The same for a small script, which goes into the page. It can only import one of the scripts later. */
  embed: (path: string) => Promise<string>;
  /** A classic script without comments and spaces, to run before the page shows. */
  early: (path: string) => string;
};

export type Page = {
  /** Its address, such as `/legal/terms`, or `/404` for the page of last resort. */
  path: string;
  /** Who gets this page. The first that fits counts, and one without a condition is for everybody. */
  has?: Has[];
  /** Its stylesheets, in order. */
  styles: string[];
  /**
   * The markup that it can ever show, to leave out the rules for anything else
   * and to put the rest into the page itself. Without it, the page loads all
   * of its styles from a file.
   */
  markup?: string[];
  /** The whole page, given the tags for its styles. */
  html: (styles: string) => string;
};

/** What a request has to have. A value is a pattern for the whole text. */
export type Has = {
  type: 'header' | 'query';
  key: string;
  value?: string;
};

/** A rule of Vercel's Build Output API: https://vercel.com/docs/build-output-api/configuration */
export type Route =
  | { handle: 'filesystem' }
  | {
      src: string;
      has?: Has[];
      headers?: Record<string, string>;
      status?: number;
      dest?: string;
      continue?: boolean;
    };
