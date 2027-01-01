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
   * Elements that are only there for a program to start in, or to divide a long list into groups. What is in them counts
   * as if it stood in their place.
   */
  wrappers: [
    '#root',
    ':is(.document-list, .long-list) > .rows',
    '.margin-notes > .note-group',
  ],

  /**
   * What tells a browser which parts of a large library or of a long document it can leave out while they are out of
   * sight.
   */
  classes: ['calm', 'far'],
  /** Classes with the same styles as the one of the original, which would be slow in a long list. */
  names: { 'long-list': 'document-list' },
  properties: [
    '--calm',
    ...['--far-guess', '--far-height', '--far-above', '--far-below'],
  ],

  /**
   * Elements that count themselves, but not with what is in them. The new version fills a menu only when it opens,
   * because that saves time with thousands of documents, and nobody can see or reach what is in a closed one. In the
   * same way it leaves the bar of a tab's panel empty, which is never shown because the group has controls for it. A
   * component gets its controls when it comes close to what is in sight. One in a closed tab or accordion can have been
   * there for a moment while the page was put together, which depends on the steps of that. The text inside of a field
   * with several lines only says what was in it at first, or what React wrote there last. What people see is its value,
   * which is read.
   */
  contents: [
    '.menu[inert]',
    '.jsx-tabs > .jsx-body > .jsx-block > .jsx-controls',
    '[role="tabpanel"][hidden] .jsx-controls',
    '[data-jsx-collapsed] > .jsx-body .jsx-controls',
    'textarea',
  ],

  /**
   * What controls write on the component around them, for components that nobody can see. They come there or don't, as the
   * controls in closed tabs and accordions above.
   */
  unseen: {
    elements: [
      '[role="tabpanel"][hidden] .jsx-block',
      '[data-jsx-collapsed] > .jsx-body .jsx-block',
    ],
    classes: ['jsx-tabs'],
    attributes: [
      ...['data-docs', 'data-tone', 'data-jsx-collapsed'],
      ...['hidden', 'role', 'id', 'aria-labelledby'],
    ],
  },

  /**
   * Elements that count as the last ones in their parent. React puts them there from somewhere else, so in the original
   * they come before or after the others by what was there first. CSS says where they are seen.
   */
  last: ['.stats-slot > .desktop-update'],

  /**
   * Frames that don't count with where their page comes from. The original's app has a file for an editor that somebody
   * made, and its website the page itself. What is in a frame is compared by itself.
   */
  frames: ['iframe.custom-frame'],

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
    // Only a picture in a file of its own needs it.
    'xmlns',
    // It can be at a picture or at the shapes in it. A wrong one shows in the picture of the page.
    'fill-rule',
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

  /**
   * What copied HTML says of a node around it that only has the attributes of its kind. ProseMirror writes them or `null`,
   * as the node was made, and both mean the same to whoever pastes it.
   */
  noAttributes: '(?<=&quot;,)\\{(?:&quot;order&quot;:1)?\\}(?=[,\\]])',

  /** White space between elements that only comes from how the source of a page is written. */
  between: '^\\s*\\n\\s*$',

  /** Files of our own are named after what is in them, so a name ends with a different hash in every build. */
  hashes: '(/assets/[\\w.-]+?)-[\\w-]{8}(\\.\\w+)',

  /** Files that lie at another address in the new version, which gives all its files a hash. */
  moved: {
    '/assets/gt-logo.svg': '/gt-logo.svg',
    '/assets/celsus.png': '/celsus.png',
  },

  /** What the new version notes only for itself: the fonts that it loads first the next time. */
  notes: ['localStorage gt-page-fonts'],

  /** Stores that don't count while they are empty, because the new version makes them before its program is there. */
  emptyStores: ['gt.page documents', 'gt.page versions', 'gt-page-rules rules'],

  /** Random ids of documents. The first one that is met is 1, the next one 2, and so on. */
  uuids: '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}',

  /** Random values that a sign-in sends along, and that only have to come back. Some are behind the # of our own page. */
  secrets:
    '(?<=\\b(?:state|nonce|code_challenge|code_verifier|ext_agent_host_id)=)[^&\\s"]+|(?<=//127\\.0\\.0\\.1:9465/[\\w.]+#)\\w+',

  /** Requests that count once between two captures, because the editor asks the same again and again. */
  repeated: ['^GET · https://(?:docs|www)\\.googleapis\\.com/'],

  /**
   * Messages in the console that say nothing about the page. A browser without a connection says the second one about
   * every file, and how many files there are depends on how a version was built.
   */
  messages: [
    'Download the React DevTools',
    'Failed to load resource: net::ERR_INTERNET_DISCONNECTED',
  ],

  /**
   * What the app knows of an account before it reads the keychain. The new version keeps that with its settings, and the
   * original in files of its own. Neither shows what it remembers of Pangram's checks until it's closed.
   */
  accounts: '^gt-page-(?:chatgpt|pangram-(?:account|automatic|checks|client))$',

  /**
   * Where the page asks the app around it. The original has an address for each service, and the new version one for
   * what it needs of the computer. So they aren't listed, and what the browser says about their answers doesn't count.
   */
  services: '^/(?:computer|github|chatgpt|pangram|google/\\w+)$',
};
