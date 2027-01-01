// The window of the app: how large it is at first and at least, what safe mode leaves out, and the links that lead to
// the website, because the app has no pages of its own for them.
import { few } from '../documents.mjs';

export const covers = [
  'workspace/ExternalLink.tsx',
  'workspace/SettingsDialog.tsx',
  'workspace/LegalLinks.tsx',
  'workspace/Connections.tsx',
  'workspace/useChatGPT.ts',
  'workspace/usePangram.ts',
  'apps/page/desktop/editor.tsx',
  'apps/desktop/src/main.ts',
];

const scene = (name, play, more) => ({
  name,
  app: {},
  stored: { documents: few() },
  play,
  ...more,
});
const kept = { chatgpt: { kept: {} }, pangram: { kept: {} } };
const SIZES = {
  'at its first size': [1380, 900],
  'at its smallest size': [420, 360],
  'low and wide': [1380, 360],
  'narrow and high': [420, 900],
};

export const scenes = [
  ...Object.entries(SIZES).map(([name, size]) =>
    scene(
      name,
      async ({ capture, click }) => {
        await capture('opened');
        await click('button', 'Toggle library');
        await capture('the library');
      },
      { size }
    )
  ),
  scene('for the first time', ({ capture }) => capture(), {
    stored: undefined,
  }),
  scene('the links in Settings', async ({ click, capture }) => {
    const names = ['Terms of Service', 'Privacy Policy', 'View on GitHub'];
    await click('button', 'Settings');
    for (const name of names) await click('link', name, { in: ['dialog'] });
    await capture();
  }),
  scene('the links below the library', async ({ click, capture }) => {
    await click('link', 'Terms of Service');
    await click('link', 'Privacy Policy');
    await capture();
  }),
  scene('through the library with Tab', async ({ walk, capture }) => {
    await walk(11);
    await capture('the connections');
    await walk(13);
    await capture('the end of it');
  }),
  scene(
    'in safe mode',
    async ({ click, clickText, capture, press }) => {
      await capture('the connections');
      await clickText('stayed in.', { side: 'end' });
      await press('Mod+Enter');
      await click('button', 'Settings');
      await capture('Settings');
    },
    { address: '/?safe=1', ...kept }
  ),
  scene(
    'opened again without safe mode',
    async ({ go, capture }) => {
      await go('/');
      await capture();
    },
    { address: '/?safe=1', ...kept }
  ),
];
