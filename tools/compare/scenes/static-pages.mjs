export const covers = [
  'routes/legal.index.tsx',
  'routes/legal.privacy.tsx',
  'routes/legal.terms.tsx',
  'routes/connections.tsx',
  'routes/downloads.tsx',
  'routes/__root.tsx',
  'legal/LegalPage.tsx',
  'legal/ConnectionsPage.tsx',
  'legal/legal.css',
  'legal/policies.ts',
  'workspace/Downloads.tsx',
  'workspace/downloads.css',
];

const PAGES = [
  ['the policies', '/legal'],
  ['privacy', '/legal/privacy'],
  ['terms', '/legal/terms'],
  ['connections', '/connections'],
  ['downloads', '/downloads'],
  ['an address that doesn’t exist', '/nope'],
];
const WIDTHS = [860, 620, 460];

// apps/web/compare looks at these pages more closely: it compares every style, and presses everything.
export const scenes = [
  ...PAGES.map(([name, address]) => ({
    name,
    address,
    async play({ page, capture }) {
      await capture('at the top');
      await page.evaluate(() => scrollTo(0, 1e6));
      await capture('at the end');
    },
  })),
  ...PAGES.map(([name, address]) => ({
    name: `${name}, in narrow windows`,
    address,
    async play({ resize, capture }) {
      for (const width of WIDTHS) {
        await resize(width, 800);
        await capture(`${width} wide`);
      }
    },
  })),
  ...PAGES.map(([name, address]) => ({
    name: `${name}, with high contrast`,
    address,
    media: { forcedColors: 'active' },
  })),
  ...PAGES.map(([name, address]) => ({
    name: `${name}, in the dark`,
    address,
    theme: 'dark',
  })),
  ...PAGES.slice(0, 4).map(([name, address]) => ({
    name: `${name}, printed`,
    address,
    async play({ prefer, capture }) {
      await prefer({ media: 'print' });
      await capture();
    },
  })),
  {
    name: 'a part of a policy',
    address: '/legal/privacy',
    async play({ page, click, capture }) {
      const links = page.getByRole('navigation').getByRole('link');
      const names = await links.allTextContents();
      await click('link', names[2]);
      await capture('the third part');
      await click('link', names.at(-1));
      await capture('the last part');
    },
  },
  {
    name: 'from a policy to the editor and back',
    address: '/legal/terms',
    async play({ click, back, capture }) {
      await click('link', 'gt.page');
      await capture('the editor');
      await back();
      await capture('the policy');
    },
  },
];
