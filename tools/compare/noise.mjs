// What a comparison leaves out, and why. Everything else has to be the same, so add to these lists only what no
// person can see, hear or notice later. ./page/read.mjs and ./capture.mjs follow them.
export const noise = {
  /** Elements that only load or start a program. Their number and names depend on how it was built. */
  elements: [
    'script',
    'noscript',
    'style',
    'template',
    'link:not([rel~="icon"])',
    // Two elements that ProseMirror adds so that a browser can put the caret into an empty line or beside an image.
    'br.ProseMirror-trailingBreak',
    'img.ProseMirror-separator',
  ],

  /**
   * Elements that count themselves, but not with what is in them. The new version fills a menu only when it opens,
   * because that saves time with thousands of documents, and nobody can see or reach what is in a closed one. In the
   * same way it leaves the bar of a tab's panel empty, which is never shown because the group has controls for it.
   */
  contents: [
    '.menu[inert]',
    '.jsx-tabs > .jsx-body > .jsx-block > .jsx-controls',
  ],

  /** Attributes without a meaning of their own. `value`, `checked` and `selected` are read from the live field. */
  attributes: [
    'value',
    'checked',
    'selected',
    'nonce',
    'suppresshydrationwarning',
    'data-precedence',
    // Says how many wrappers a copied node needs; only ProseMirror reads it.
    'data-pm-slice',
    // Heroicons mark their drawings with it, for styles that GT Page doesn't have.
    'data-slot',
    // Numbers what the writing checks have found. The original counts again for every grade, and the new version keeps
    // the number of a finding, so that one more doesn't change all the marks after it.
    'data-issue',
  ],

  /**
   * Attributes that name other elements by their id. What counts is which element they name, so ./names.mjs looks
   * for the same one in the other version.
   */
  references: [
    'for',
    'form',
    'list',
    'headers',
    'popovertarget',
    'commandfor',
    'aria-activedescendant',
    'aria-controls',
    'aria-describedby',
    'aria-details',
    'aria-errormessage',
    'aria-flowto',
    'aria-labelledby',
    'aria-owns',
  ],

  /**
   * Ids that a framework makes up. They say nothing, and neither does the id that the same element has in the other
   * version, where it may be one that people can read.
   */
  generatedIds: ['^[_«:][rR]', '^id-?\\d'],

  /** White space between elements that only comes from how the source of a page is written. */
  between: '^\\s*\\n\\s*$',

  /** Files of our own are named after what is in them, so a name ends with a different hash in every build. */
  hashes: '(/assets/[\\w.-]+?)-[\\w-]{8}(\\.\\w+)',

  /** Files that lie at another address in the new version, which gives all its files a hash. */
  moved: { '/assets/gt-logo.svg': '/gt-logo.svg' },

  /** What the new version notes only for itself: the fonts that it loads first the next time. */
  notes: ['localStorage gt-page-fonts'],

  /** Stores that don't count while they are empty, because the new version makes them when it needs them. */
  emptyStores: ['gt-page-rules rules'],

  /** Random ids of documents. The first one that is met is 1, the next one 2, and so on. */
  uuids: '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}',

  /** Random values that a sign-in sends along, and that only have to come back. */
  secrets:
    '\\b(state|nonce|code_challenge|code_verifier|ext_agent_host_id)=[^&\\s"]+',

  /**
   * Requests and messages that count once between two captures: questions that the editor asks again and again, and what
   * a browser without a connection says about every file, because how many there are depends on how a version was built.
   */
  repeated: [
    '^GET · https://(?:docs|www)\\.googleapis\\.com/',
    'Failed to load resource: net::ERR_INTERNET_DISCONNECTED',
  ],

  /** Messages in the console that say nothing about the page. */
  messages: ['Download the React DevTools'],

  /**
   * Where the original's page asks the app around it. The new version calls its services without such requests, so
   * they aren't listed, and what the browser says about their answers doesn't count.
   */
  services: '^/(?:github|chatgpt|pangram|google/\\w+)$',
};
