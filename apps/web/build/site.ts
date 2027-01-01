/**
 * What a website is made of. Each of them has a file that says so, such as
 * `page/site.ts`, and everything else here works for both.
 */
export type Site = {
  /**
   * The Blood packages it needs, which land in `dist/blood`. Whatever the
   * TypeScript here imports has to be one of them: the files of others that
   * they bring along have short names, and their types say nothing.
   */
  blood: string[];
  /** What runs in a browser: a name, and the file in this folder that starts it. */
  scripts: Record<string, string>;
  /**
   * What those load later in one piece: a name, and the module that it begins
   * with. Without it, all that other parts need too is in files of its own,
   * and a browser finds most of them only after the first.
   */
  later?: Record<string, string>;
  /** Files that are served as they are: their address, and where they come from. */
  files: () => Promise<Map<string, string>>;
  /** Stylesheets that a script adds to a page later: an address for `file`, and what each is made of. */
  sheets?: Record<string, string[]>;
  /** The oldest browsers that its styles have to work in, if those aren't the websites' own. */
  browsers?: string[];
  /**
   * The characters that pages load at first of each font, as a `unicode-range`
   * in a stylesheet has them. Without it, they load whole fonts.
   */
  letters?: string;
  /**
   * Whether its styles ask for letters that are lighter than the regular ones.
   * They are a fifth of a first part, so others get them from the whole font.
   */
  light?: boolean;
  /** What the code can use by name, because only the build knows it. */
  constants?: (made: Files) => Promise<Record<string, unknown>>;
  /** The pages, once the scripts and files have their names. */
  pages: (made: Made) => Promise<Page[]>;
  /** A file that exports a function. It answers what a route sends to `/server`. */
  server?: string;
  /**
   * Headers and redirects, in the words of Vercel's `config.json`: the `first`
   * before the pages and files, and the `last` for anything that is neither.
   */
  routes: { first: Route[]; last: Route[] };
};

/** What a site serves besides its pages and scripts. */
export type Files = {
  /** The address of a file that can be cached forever, for `/gt-logo.svg`. */
  file: (address: string) => string;
  /**
   * The same for what a page loads first of a font, for `/fonts/KatagamiText-s.woff2`.
   * Pages preload only the font that most of their text is in. With the others, it
   * comes a quarter of a second later on a slow connection, and they come no sooner.
   */
  font: (address: string) => Promise<string>;
  /** An address that has a font with only the letters of this text inside, for a word that needs a font of its own. */
  letters: (font: string, text: string) => Promise<string>;
  /** Serves a text at an address of its own. */
  text: (address: string, content: string) => void;
  /** Serves a text that can be cached forever, and gives its address. */
  keep: (name: string, content: string) => string;
};

/** What the pages of a site can refer to. */
export type Made = Files & {
  /** The tags that load a script without holding up the page. */
  script: (name: string) => string;
  /** The same for a small script, which goes into the page. It can only import one of the scripts later. */
  embed: (path: string) => Promise<string>;
  /** A classic script without comments and spaces, to run before the page shows. */
  early: (path: string) => string;
  /** Whether this is for development. */
  isQuick: boolean;
};

export type Page = {
  /**
   * Its address, such as `/legal/terms`. One that ends in `.html` is a file of
   * that name, and `/404.html` the page of last resort.
   */
  path: string;
  /** A pattern for other addresses that show it too. */
  also?: string;
  /** Who gets this page. The first that fits counts, and one without a condition is for everybody. */
  has?: Has[];
  /** Its stylesheets, in order. */
  styles: string[];
  /** Rules that come after those, because only the build can write them. */
  more?: string;
  /** The markup that it can ever show, to leave out the rules for anything else. */
  markup?: string[];
  /** The markup that it shows until its script runs, which can show more. A browser gets the rules for that first. */
  first?: string[];
  /** The whole page, given the tag with its styles. */
  html: (styles: string) => string;
};

/** What a request has to have. A value is a pattern for the whole text. */
export type Has = {
  type: 'header' | 'query';
  key: string;
  value?: string;
};

/**
 * A rule of Vercel's Build Output API:
 * https://vercel.com/docs/build-output-api/configuration
 *
 * `src` is a pattern for the path, in capitals or not. A redirect keeps the
 * query of the request.
 */
export type Route = {
  src: string;
  has?: Has[];
  headers?: Record<string, string>;
  status?: number;
  dest?: string;
  continue?: boolean;
};
