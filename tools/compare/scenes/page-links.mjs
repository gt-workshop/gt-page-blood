import { library, link, mdx, p } from '../documents.mjs';

export const covers = [
  'workspace/DocumentLinkDialog.tsx',
  'library/pageLinks.ts',
  'library/githubTree.ts',
  'library/githubIntegration.ts',
  'library/markdownIntegration.ts',
  'editor/OpenLink.tsx',
  'workspace/useDocumentLinks.ts',
];

const repository = 'https://raw.githubusercontent.com/river/docs/main/';
const tree =
  'https://api.github.com/repos/river/docs/git/trees/main?recursive=1';
const files = (...paths) =>
  JSON.stringify({
    tree: paths.map((path) => ({ path, type: 'blob' })),
  });
const all = files(
  'docs/index.mdx',
  'docs/(app)/01-start.mdx',
  'docs/boats.mdx',
  'docs/boats.ja.mdx',
  'docs/v1/boats.mdx',
  'docs/rivers.mdx',
  'docs/rivers.ja.mdx',
  'package.json'
);
/** A page of a repository that has one link. */
const at = (path, href, ...others) =>
  library(
    {
      title: path.split('/').at(-1),
      importFormat: 'mdx',
      githubUrl: `https://github.com/river/docs/blob/main/${path}`,
      content: mdx(p('See ', link('the other page', href), '.')),
    },
    ...others
  );
const follow = async ({ clickText, click }) => {
  await clickText('the other page');
  await click('button', /^Open/);
};
const boats = '# Boats\n\nThey stayed in.\n\n## In winter\n\nOn land.\n';

export const scenes = [
  {
    name: 'to a file beside it',
    stored: { documents: at('docs/rivers.mdx', './boats.mdx') },
    sites: { [tree]: all, [`${repository}docs/boats.mdx`]: boats },
    async play({ clickText, click, capture }) {
      await clickText('the other page');
      await capture('where it goes');
      await click('button', /^Open/);
      await capture('opened');
    },
  },
  {
    name: 'while it opens',
    stored: { documents: at('docs/rivers.mdx', 'boats') },
    sites: {
      [tree]: all,
      [`${repository}docs/boats.mdx`]: boats,
    },
    holds: [tree],
    async play({ release, capture, ...person }) {
      await follow(person);
      await capture('asks');
      await person.click('button', 'Cancel');
      await capture('given up');
      await release(tree);
      await capture('nothing opens');
    },
  },
  {
    name: 'to a heading of another page',
    size: [1280, 400],
    stored: { documents: at('docs/rivers.mdx', '/docs/boats#in-winter') },
    sites: { [tree]: all, [`${repository}docs/boats.mdx`]: boats },
    async play({ capture, ...person }) {
      await follow(person);
      await capture();
    },
  },
  {
    name: 'to a page whose file has another name',
    stored: { documents: at('docs/rivers.mdx', '/docs/start') },
    sites: {
      [tree]: all,
      [`${repository}docs/(app)/01-start.mdx`]: '# Start\n',
    },
    async play({ capture, ...person }) {
      await follow(person);
      await capture();
    },
  },
  {
    name: 'to the same language',
    stored: { documents: at('docs/rivers.ja.mdx', './boats') },
    sites: { [tree]: all, [`${repository}docs/boats.ja.mdx`]: '# 船\n' },
    async play({ capture, ...person }) {
      await follow(person);
      await capture();
    },
  },
  {
    name: 'to a page that is not there',
    stored: { documents: at('docs/rivers.mdx', './canals') },
    sites: { [tree]: all },
    async play({ capture, ...person }) {
      await follow(person);
      await capture();
    },
  },
  {
    name: 'to a page that is open already',
    stored: {
      documents: at('docs/rivers.mdx', './boats.mdx', {
        title: 'boats',
        importFormat: 'mdx',
        githubUrl: 'https://github.com/river/docs/blob/main/docs/boats.mdx',
        content: 'What someone made of it.',
      }),
    },
    sites: { [tree]: all },
    async play({ capture, ...person }) {
      await follow(person);
      await capture();
    },
  },
  {
    name: 'from a branch with a long name',
    stored: {
      documents: library({
        title: 'rivers',
        importFormat: 'mdx',
        githubUrl:
          'https://github.com/river/docs/blob/flood/may/docs/rivers.mdx',
        content: mdx(p('See ', link('the other page', './boats.mdx'), '.')),
      }),
    },
    sites: {
      'https://api.github.com/repos/river/docs/git/trees/flood?recursive=1': {
        status: 404,
      },
      'https://api.github.com/repos/river/docs/git/trees/flood%2Fmay?recursive=1':
        files('docs/boats.mdx'),
      'https://raw.githubusercontent.com/river/docs/flood/may/docs/boats.mdx':
        boats,
    },
    async play({ capture, ...person }) {
      await follow(person);
      await capture();
    },
  },
  {
    name: 'GitHub wants a break',
    stored: { documents: at('docs/rivers.mdx', './boats.mdx') },
    sites: { [tree]: { status: 429 } },
    async play({ capture, ...person }) {
      await follow(person);
      await capture();
    },
  },
  {
    name: 'GitHub never answers',
    stored: { documents: at('docs/rivers.mdx', './boats.mdx') },
    sites: { [tree]: all },
    holds: [tree],
    async play({ wait, capture, ...person }) {
      await follow(person);
      await wait(20_000);
      await capture();
    },
  },
  {
    name: 'from a file of a website',
    stored: {
      documents: library({
        title: 'rivers',
        importFormat: 'md',
        markdownUrl: 'https://example.com/docs/rivers.md',
        content: mdx(p('See ', link('the other page', '../boats.md'), '.')),
      }),
    },
    sites: { 'https://example.com/boats.md': boats },
    async play({ capture, ...person }) {
      await follow(person);
      await capture();
    },
  },
  {
    name: 'from a document without an address',
    stored: {
      documents: library({
        title: 'rivers.mdx',
        importFormat: 'mdx',
        content: mdx(p('See ', link('the other page', './boats.mdx'), '.')),
      }),
    },
    async play({ clickText, capture }) {
      await clickText('the other page');
      await capture('cannot be opened');
    },
  },
  {
    name: 'several pages one after another',
    stored: { documents: at('docs/rivers.mdx', './boats.mdx') },
    sites: {
      [tree]: all,
      [`${repository}docs/boats.mdx`]: '# Boats\n\n[the other page](.)\n',
      [`${repository}docs/index.mdx`]: '# All of it\n',
    },
    async play({ capture, ...person }) {
      await follow(person);
      await capture('the first');
      await follow(person);
      await capture('the second asks for no list');
    },
  },
];
