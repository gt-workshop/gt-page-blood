import { few, id, library, p } from '../documents.mjs';

export const covers = [
  'src/library/markdownIntegration.ts',
  'src/library/markdownAddress.ts',
  'src/library/markdownSource.ts',
  'src/library/markdownDownload.server.ts',
  'src/library/sourceUrl.ts',
  'src/library/github.ts',
  'src/library/githubIntegration.ts',
  'src/library/integrations.ts',
  'src/workspace/useDocumentLinks.ts',
  'src/workspace/DownloadPage.tsx',
  'src/workspace/Workspace.tsx',
  'src/routes/_editor.https.$.tsx',
  'src/routes/markdown.ts',
];

const text = '# Rivers\n\nThe river was **high** this morning.\n';
const file = 'https://example.com/docs/rivers.md';
const page = 'https://example.com/docs/rivers';
const github = 'https://github.com/river/docs/blob/main/guide/rivers.md';
const raw = 'https://raw.githubusercontent.com/river/docs/main/guide/rivers.md';
const missing = { status: 404, type: 'text/html', text: '<h1>Not here</h1>' };
const tooLarge = '# Rivers\n\n' + 'The river was high. '.repeat(110_000);

export const scenes = [
  {
    name: 'a Markdown file of a website',
    address: `/${file}`,
    sites: { [file]: text },
  },
  {
    name: 'an MDX file of a website',
    address: '/https://example.com/rivers.mdx',
    sites: {
      'https://example.com/rivers.mdx':
        '# Rivers\n\n<Callout type="warn" title="Mind">\n  The gap.\n</Callout>\n',
    },
  },
  {
    name: 'while a website is asked',
    address: `/${file}`,
    sites: { [file]: text },
    holds: [file],
    stored: { documents: few() },
    async play({ release, capture }) {
      await capture('asks');
      await release(file);
      await capture('opened');
    },
  },
  {
    name: 'waiting is given up',
    address: `/${file}`,
    sites: { [file]: text },
    holds: [file],
    stored: { documents: few() },
    async play({ click, capture }) {
      await click('button', 'Cancel');
      await capture();
    },
  },
  {
    name: 'a page with a Markdown file beside it',
    address: `/${page}?from=mail#high`,
    sites: {
      [`${page}.md`]: missing,
      [`${page}.mdx`]: { text, type: 'text/mdx' },
    },
  },
  {
    name: 'a page that answers in Markdown',
    address: `/${page}/`,
    sites: {
      [`${page}.md`]: missing,
      [`${page}.mdx`]: missing,
      [`${page}.markdown`]: missing,
      [page]: { text, type: 'text/markdown; charset=utf-8' },
    },
  },
  {
    name: 'a page without Markdown',
    address: `/${page}`,
    stored: { documents: few() },
    sites: {
      [`${page}.md`]: '<!doctype html><title>Rivers</title>',
      [`${page}.mdx`]: missing,
      [`${page}.markdown`]: missing,
      [page]: { type: 'text/html', text: '<h1>Rivers</h1>' },
    },
    async play({ click, capture }) {
      await capture('says so');
      await click('button', 'Dismiss');
      await capture('dismissed');
    },
  },
  {
    name: 'a file that other pages may not read',
    address: `/${file}`,
    sites: { [file]: { text, private: true } },
  },
  {
    name: 'a page that other pages may not read',
    address: `/${page}`,
    stored: { documents: few() },
    sites: {
      [`${page}.md`]: { ...missing, private: true },
      [`${page}.mdx`]: { text, private: true },
    },
  },
  {
    name: 'a website that is down',
    address: `/${file}`,
    stored: { documents: few() },
    sites: { [file]: { down: true } },
  },
  {
    name: 'a file that never comes',
    address: `/${file}`,
    stored: { documents: few() },
    sites: { [file]: text },
    holds: [file],
    async play({ wait, capture }) {
      await wait(18_000);
      await capture('after 19 seconds');
      await wait(2000);
      await capture('after 21 seconds');
    },
  },
  {
    name: 'a page that never comes',
    address: `/${page}`,
    stored: { documents: few() },
    sites: { [`${page}.md`]: text },
    holds: [`${page}.md`],
    async play({ wait, capture }) {
      await wait(8000);
      await capture();
    },
  },
  {
    name: 'a file that is too large',
    address: `/${file}`,
    stored: { documents: few() },
    sites: { [file]: tooLarge },
  },
  {
    name: 'a file that is not text',
    address: `/${file}`,
    stored: { documents: few() },
    sites: { [file]: { text: Buffer.from([35, 32, 0xff, 0xfe, 0xfd]) } },
  },
  {
    name: 'a file with broken MDX',
    address: '/https://example.com/rivers.mdx',
    stored: { documents: few() },
    sites: { 'https://example.com/rivers.mdx': '<Callout>\n\nText {' },
  },
  {
    name: 'an address that cannot be opened',
    address: '/https://localhost/rivers.md',
    stored: { documents: few() },
  },
  {
    name: 'an address with another port',
    address: '/https://example.com:8443/rivers.md',
    stored: { documents: few() },
    sites: { 'https://example.com:8443/rivers.md': { text, private: true } },
  },
  {
    name: 'an address in another form',
    address: '/https%3A%2F%2Fexample.com%2Fdocs%2Frivers.md%3Fa%3Db%23c',
    sites: { [file]: text },
  },
  {
    name: 'an address without a scheme, in safe mode',
    address: '/example.com/docs/rivers.md?safe=1',
    sites: { [file]: text },
  },
  {
    name: 'an address with signs of other languages',
    address: '/https://example.com/%E5%B7%9D/r%C3%ADo%20uno.md',
    sites: { 'https://example.com/%E5%B7%9D/r%C3%ADo%20uno.md': text },
  },
  {
    name: 'a file of GitHub',
    address: `/${github}?plain=1#L3`,
    sites: { [raw]: text },
    async play({ click, capture }) {
      await capture('opened');
      await click('button', /rivers/, { in: ['banner'] });
      await capture('its menu');
      await click('button', 'View on GitHub');
      await capture('on GitHub');
    },
  },
  {
    name: 'a raw file of GitHub on a branch with a long name',
    address:
      '/https://raw.githubusercontent.com/river/docs/refs/heads/flood/may/guide/rivers.mdx',
    sites: {
      'https://raw.githubusercontent.com/river/docs/refs/heads/flood/may/guide/rivers.mdx':
        '# Rivers\n\n<River high />\n',
    },
  },
  {
    name: 'a file that GitHub does not have',
    address: `/${github}`,
    stored: { documents: few() },
    sites: { [raw]: missing },
    async play({ find, click, capture }) {
      await capture('says so');
      await find('link', 'Download GT Page').focus();
      await capture('offers the app');
      await click('button', 'Dismiss');
      await capture('dismissed');
    },
  },
  {
    name: 'GitHub wants a break',
    address: `/${github}`,
    stored: { documents: few() },
    sites: {
      [raw]: {
        status: 403,
        headers: {
          'x-ratelimit-remaining': '0',
          'access-control-expose-headers': 'x-ratelimit-remaining',
        },
      },
    },
  },
  {
    name: 'GitHub has a problem',
    address: `/${github}`,
    stored: { documents: few() },
    sites: { [raw]: { status: 503 } },
  },
  {
    name: 'GitHub never answers',
    address: `/${github}`,
    stored: { documents: few() },
    sites: { [raw]: text },
    holds: [raw],
    async play({ wait, capture }) {
      await capture('asks');
      await wait(20_000);
      await capture('after 21 seconds');
    },
  },
  {
    name: 'GitHub answers with a web page',
    address: `/${github}`,
    stored: { documents: few() },
    sites: { [raw]: { type: 'text/html', text: '<h1>Rivers</h1>' } },
  },
  {
    name: 'a folder of GitHub',
    address: '/https://github.com/river/docs/tree/main/guide',
    stored: { documents: few() },
  },
  {
    name: 'a file that was opened before',
    address: `/${github}`,
    stored: {
      documents: library(
        { title: 'Plans', content: 'Dig the beds.' },
        {
          title: 'rivers',
          importFormat: 'md',
          githubUrl: github,
          githubSource: text,
          content: [p('What someone made of it.')],
        }
      ),
    },
    async play({ click, capture }) {
      await capture('the draft opens');
      await click('button', 'Plans · GT Page document');
      await capture('the address goes with it');
    },
  },
  {
    name: 'the address of a document that is open',
    stored: {
      settings: { active: id(2) },
      documents: library(
        { title: 'Plans', content: 'Dig the beds.' },
        {
          title: 'rivers',
          importFormat: 'md',
          markdownUrl: file,
          content: [p('The river was high.')],
        }
      ),
    },
  },
  {
    name: 'an address is pasted into a document',
    stored: { documents: few() },
    sites: { [file]: text },
    holds: [file],
    async play({ clickText, paste, release, capture }) {
      await clickText('stayed in.', { side: 'end' });
      await paste(file);
      await capture('asks');
      await release(file);
      await capture('opened beside the document');
    },
  },
  {
    name: 'the address of a page without Markdown is pasted',
    stored: { documents: few() },
    sites: {
      [`${page}.md`]: missing,
      [`${page}.mdx`]: missing,
      [`${page}.markdown`]: missing,
      [page]: { type: 'text/html', text: '<h1>Rivers</h1>' },
    },
    async play({ clickText, paste, capture }) {
      await clickText('stayed in.', { side: 'end' });
      await paste(page);
      await capture('becomes a link');
    },
  },
  {
    name: 'someone writes on while an address is asked',
    stored: { documents: few() },
    sites: { [file]: text },
    holds: [file],
    async play({ clickText, paste, type, release, capture }) {
      await clickText('stayed in.', { side: 'end' });
      await paste(file);
      await type(' And then');
      await capture('the question is over');
      await release(file);
      await capture('nothing opens');
    },
  },
  {
    name: 'the address of the editor itself is pasted',
    stored: { documents: few() },
    sites: { [file]: text },
    async play({ clickText, paste, capture }) {
      await clickText('stayed in.', { side: 'end' });
      await paste(`https://gt.page/${file}`);
      await capture();
    },
  },
  {
    name: 'on a phone',
    phone: true,
    address: `/${github}`,
    stored: { documents: few() },
    sites: { [raw]: missing },
    holds: [raw],
    async play({ release, capture }) {
      await capture('asks');
      await release(raw);
      await capture('is not there');
    },
  },
  {
    name: 'dark',
    theme: 'dark',
    address: `/${file}`,
    stored: { documents: few() },
    sites: { [file]: missing },
    holds: [file],
    async play({ release, capture }) {
      await capture('asks');
      await release(file);
      await capture('is not there');
    },
  },
];
