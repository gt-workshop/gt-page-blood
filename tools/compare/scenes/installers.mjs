// The link to the app in the library, and the guide that opens while the browser gets the installer. What the page with
// all installers looks like is compared in apps/web/page/looks.ts.
import { few } from '../documents.mjs';

export const covers = [
  'workspace/DownloadPage.tsx',
  'workspace/useDownload.ts',
  'workspace/BrandMarks.tsx',
  'library/downloads.ts',
  'editor/Surfaces.tsx',
];

const scene = (name, play, more) => ({
  name,
  installers: true,
  stored: { documents: few() },
  play,
  ...more,
});

export const scenes = [
  scene('for a Mac', async ({ click, capture }) => {
    await click('link', /^Download for macOS/);
    await capture('the guide');
    await click('button', 'Done');
    await capture('read');
  }),
  ...[
    ['Windows', 'windows'],
    ['Linux', 'linux'],
    ['Linux', 'ubuntu'],
  ].map(([name, system]) =>
    scene(
      `for ${system === 'ubuntu' ? 'Ubuntu' : name}`,
      async ({ click, capture }) => {
        await click('link', new RegExp(`^Download for ${name}`));
        await capture();
      },
      { system }
    )
  ),
  scene(
    'in the dark',
    async ({ click, capture }) => {
      await click('link', /^Download for macOS/);
      await capture();
    },
    { theme: 'dark' }
  ),
  scene('in a tab behind this one', async ({ click, press, capture }) => {
    await click('link', /^Download for macOS/, { holding: ['Mod'] });
    await capture('without a guide');
    await press('Enter');
    await capture('with Enter there is one');
    await press('Escape');
    await capture('closed');
  }),
  scene('the window becomes narrow', async ({ click, resize, capture }) => {
    await click('link', /^Download for macOS/);
    await resize(600, 700);
    await capture('the guide stays');
  }),
  scene(
    'on a phone',
    async ({ click, capture }) => {
      await click('button', 'Toggle library');
      await click('link', /^Download GT Page/);
      await capture('without a guide');
    },
    { phone: true }
  ),
  scene(
    'a server without them',
    async ({ click, capture }) => {
      await click('link', /^Download for macOS/);
      await capture('without a guide');
    },
    // The app offers no installer of itself.
    { installers: false, native: { needs: 'the website' } }
  ),
];
