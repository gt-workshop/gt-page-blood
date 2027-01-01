/** What the build knows and writes into the code. `site.ts` gives the values. */

/** The guides, as the list for agents names them. */
declare const GUIDES: import('#blood/docs/docs.js').Listed[];
/** The address of the website, as the links to assistants name it. */
declare const ORIGIN: string;
/** The markup of the button that closes a window. */
declare const CLOSE: string;
/** The address of the file with what the search knows about each product. */
declare const INDEXES: Record<import('#blood/docs/docs.js').Product, string>;
