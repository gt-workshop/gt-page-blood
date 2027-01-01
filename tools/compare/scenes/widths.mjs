import { mixed } from '../documents.mjs';

export const covers = [
  'workspace/host.css',
  'editor/page.css',
  'editor/surfaces.css',
  'editor/sidebar.ts',
  'workspace/Workspace.tsx',
];

const file = ['button', 'The harbor', { in: ['banner'] }];
const stored = () => ({ documents: mixed() });

/** The widths on both sides of every change of the layout, and a very wide and a very narrow one. */
const WIDTHS = [1920, 1080, 1079, 900, 899, 781, 780, 620, 460, 320];

export const scenes = [
  ...WIDTHS.map((width) => ({
    name: `opened ${width} wide`,
    size: [width, 800],
    stored: stored(),
    async play({ click, press, capture }) {
      await capture('at rest');
      await click(...file);
      await capture('the menu of the file');
      await press('Escape');
      await click('button', /^Readability/);
      await capture('the grade');
      await press('Escape');
      await click('button', 'Toggle writing suggestions');
      await capture('the notes opened or closed');
      await click('button', 'Toggle library');
      await capture('the library opened or closed');
    },
  })),
  {
    name: 'the window gets narrower and wider again',
    stored: stored(),
    async play({ resize, capture }) {
      for (const width of [1079, 899, 700, 460, 900, 1080]) {
        await resize(width, 800);
        await capture(`${width} wide`);
      }
    },
  },
  {
    name: 'on paper there is no room for a sidebar',
    stored: stored(),
    async play({ print, capture }) {
      await print();
      await capture('printed');
    },
  },
  {
    name: 'what somebody closed stays closed in a wider window',
    size: [1000, 800],
    stored: {
      ...stored(),
      settings: { library: false, writing: false },
    },
    async play({ resize, capture }) {
      await capture('narrow');
      await resize(1280, 800);
      await capture('wide');
    },
  },
  {
    name: 'what somebody opens in a narrow window closes when it gets wider and narrower',
    size: [800, 800],
    stored: stored(),
    async play({ click, resize, capture }) {
      await click('button', 'Toggle library');
      await resize(880, 800);
      await capture('the same layout');
      await resize(1000, 800);
      await capture('with room for the notes');
      await resize(1100, 800);
      await capture('with room for both');
      await resize(800, 800);
      await capture('narrow again');
    },
  },
  {
    name: 'the library over the page closes',
    size: [1000, 800],
    stored: stored(),
    async play({ click, clickText, capture }) {
      await click('button', 'Toggle library');
      await capture('open');
      await click('button', 'Close library', { at: { x: 700, y: 300 } });
      await capture('with a click beside it');
      await click('button', 'Toggle library');
      await click('button', /^Groceries/, { in: ['complementary'] });
      await capture('with another document');
      await click('button', 'Toggle library');
      await click('button', /^The harbor/, { in: ['complementary'] });
      await click('button', 'Toggle library');
      await clickText('A picture', { within: 'aside' });
      await capture('with a part of the document');
    },
  },
  {
    name: 'a dialog stays when the window gets narrower',
    stored: stored(),
    async play({ click, press, resize, capture }) {
      await click('button', 'More actions for “Groceries”');
      await click('button', 'Rename', { in: ['complementary'] });
      await resize(1000, 800);
      await capture('the library is still there');
      await resize(420, 500);
      await capture('in a small window');
      await press('Escape');
      await capture('closed');
    },
  },
  {
    name: 'a menu is open when the window gets narrower',
    stored: stored(),
    async play({ click, resize, capture }) {
      await click(...file);
      await resize(700, 800);
      await capture('of the file');
      await resize(420, 300);
      await capture('in a small window');
    },
  },
  {
    name: 'panels as wide as somebody made them, in a narrow window',
    size: [440, 800],
    stored: {
      ...stored(),
      settings: { 'library-width': 420, 'writing-width': 420 },
    },
    async play({ click, resize, capture }) {
      await click('button', 'Toggle library');
      await capture('the library');
      await resize(1280, 800);
      await capture('in a wide window');
    },
  },
  ...[200, 201, 202].map((width) => ({
    name: `the library ${width} wide`,
    stored: { ...stored(), settings: { 'library-width': width } },
  })),
  ...[371, 370, 240].map((height) => ({
    name: `opened ${height} high`,
    size: [1280, height],
    stored: stored(),
    async play({ click, press, capture }) {
      await capture('at rest');
      await click(...file);
      await capture('the menu of the file');
      await press('End');
      await capture('its last row');
      await press('Escape');
      await click('button', /^Readability/);
      await capture('the grade');
    },
  })),
  {
    name: 'a very large window',
    size: [2560, 1440],
    stored: stored(),
  },
];
