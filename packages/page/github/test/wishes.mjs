// What somebody likes to do, and how much. The pages about GitHub are the ones that they like best.
import { paths } from '../../../github/test/server.mjs';

const REPOS = ['example/manual', 'org-x/Big_one', 'test-writer/notes'];
/** The names that they know among many. */
const KNOWN =
  /^(example|org-x|test-writer|fork)\/|^(main|master|work|release|a|b|c)\b|\.mdx?$/;

/** How much they like to press what has a name like this. The first one that fits counts. */
const LIKED = [
  // These belong to other parts of GT Page.
  [
    /^(Refresh GT Page|Connect (ChatGPT|Pangram|Google Docs)|Close library|Delete|Add to folder|New folder)$/,
    0,
  ],
  [
    /^(Version history|Download .*|Import document|Toggle .*|Settings|Legal.*|(Light|Dark) mode|Rename.*)$/,
    0,
  ],
  [/^More actions for|^(Documents|New document|Duplicate|Copy as)/, 0.3],
  [/^(Cancel|Close|Dismiss|Discard changes|Disconnect GitHub)$/, 1],
  [
    /GitHub|repositor|pull request|branch|push|commit|workspace|files|changes|library|again/i,
    5,
  ],
  [/./, 1],
];
export const liking = (name) => LIKED.find(([is]) => is.test(name))[1];

/** The button of the menu for the document that is open. */
const fileMenu = ({ parent }) => /file-menu/.test(parent?.props.className);
/** Lists of which somebody chooses one at a time, by what their elements are like, and how much they like to. */
export const LISTS = [
  [5, ({ props }) => props.type === 'radio'],
  [5, ({ props }) => props.role === 'treeitem'],
  [2, ({ props }) => 'data-file' in props],
  [5, fileMenu],
];
/** What confirms everything else that is in a window. */
export const confirms = ({ props }) => props.type === 'submit';
export const CONFIRMING = 8;

/** What somebody does who knows where they want to go, and for how long they wait after that. */
const signIn = [
  [/^Connect GitHub$/, 300],
  [/^Copy GitHub/, 6000],
];
const commit = [confirms, 3000];
const choose = [[/^example\/manual/, 0], commit];
export const BEGINNINGS = [
  [],
  signIn,
  [...signIn, [/^Import repository/, 3000], ...choose],
  [...signIn, ...choose, commit, [/\.mdx?$/, 0], commit],
  [
    ...signIn,
    [/^Cancel$/, 0],
    ['paste', 8000],
    ['type', 0],
    [fileMenu, 0],
    [/commit$/, 3000],
    commit,
  ],
];

/** One of these names, and mostly one that they know. */
export function favorite(names, r) {
  const known = names.filter((name) => KNOWN.test(name));
  return r.pick(known.length && r.chance(0.8) ? known : names);
}

const isPage = (path) => /\.mdx?$/.test(path);
const linkTo = (repo, branch, path) =>
  `https://github.com/${repo}/blob/${branch}/${encodeURI(path)}`;
/** Links that they paste, and what they follow in a document. Every repository has the first of these branches. */
export const links = ['work', 'work/edits', 'main'].flatMap((branch) =>
  REPOS.flatMap((repo) =>
    paths.filter(isPage).map((path) => linkTo(repo, branch, path))
  )
);
/** Links to what everybody can read on GitHub now, if there is something. */
export function openLinks({ repos }) {
  const found = repos
    .filter((repo) => !repo.private)
    .flatMap((repo) =>
      [...repo.files('work').keys()]
        .filter(isPage)
        .map((path) => linkTo(repo.name, 'work', path))
    );
  return found.length ? found : links;
}
export const ways = ['./setup.md', 'deep/er/x.md', '../README.md', '#top'];

/** What they write in a field with a name like this. */
const WRITTEN = [
  [
    /search|filter|find/i,
    ['', 'r', 'docs', 'readme', 'example', 'nothing like this'],
  ],
  [
    /repository|pull request number|URL/i,
    [
      ...REPOS,
      'https://github.com/example/manual',
      'https://github.com/example/manual/pull/2',
      '',
      'not a repository',
      '1',
      '3',
      '4000000000',
    ],
  ],
  [
    /branch/i,
    ['', 'work', 'work/edits', 'test-writer/mine', 'bad..name', 'ü#%'],
  ],
  [
    /path/i,
    [
      ...['docs/new.md', 'a b.mdx', 'docs/deep/own.md', 'other.markdown'],
      ...['', 'README.md', 'notes.txt', '../x.md'],
    ],
  ],
  [
    /./,
    ['Explain it better', 'Say less', '', ' ', 'x'.repeat(201), 'Ünï\ncode'],
  ],
];
export const textsFor = (name) => WRITTEN.find(([is]) => is.test(name))[1];

/** Keys that they press in the tree of files, and in the field above it. */
export const KEYS = {
  'Repository files': [
    ...['ArrowDown', 'ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'],
    ...['Home', 'End', 'Escape', 'Tab'],
  ],
  'Search files': ['ArrowDown', 'Enter', 'Escape', 'Tab'],
};
