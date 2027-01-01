// The offer of the app to add itself to the computer's own list of apps, for the form of it that is a single file
// (AppImage). Only Linux has it.
import { few } from '../documents.mjs';

export const covers = [
  'workspace/AppImageDialog.tsx',
  'workspace/appImageSetup.ts',
  'workspace/host.css',
  'apps/page/desktop/editor.tsx',
  'apps/desktop/src/preload.ts',
];

const PATH = '/home/ada/Applications/GT-Page-x86_64.AppImage';
const scene = (name, play, { at = PATH, ...more } = {}) => ({
  name,
  system: 'linux',
  // It looks the same on a Mac.
  native: { system: undefined },
  app: { shortcut: at },
  stored: { documents: few() },
  play,
  ...more,
});
const add = ({ click }) => click('button', 'Add shortcut');

/** Ways of saying no. */
const SKIP = {
  'with the button': ({ click }) => click('button', 'Skip'),
  'with Escape': ({ press }) => press('Escape'),
  'with a click beside it': ({ clickAt }) => clickAt(40, 700),
};
const PATHS = {
  'deep in folders':
    '/home/ada/Downloads/from the browser/programs/for writing and reading/GT Page/GT-Page-x86_64.AppImage',
  'with one long name': `/home/ada/${'writing'.repeat(16)}/${'GT-Page'.repeat(14)}.AppImage`,
  'with signs of other languages':
    '/home/ada/تطبيقات/مستندات/GT-Page-x86_64.AppImage',
  'at the top': '/GT-Page-x86_64.AppImage',
};
const LOOKS = {
  'in the smallest window': { size: [420, 360] },
  'in a narrow window': { size: [620, 800] },
  'in a low window': { size: [1280, 370] },
  'in the dark': { theme: 'dark' },
  'with forced colors': { media: { forcedColors: 'active' } },
};

export const scenes = [
  scene('adding it', async (person) => {
    const { capture, press } = person;
    await capture('the offer');
    await add(person);
    await capture('on its way');
    await press('Escape');
    await capture('has to wait for the result');
    await person.tell('added', true);
    await capture('added');
  }),
  scene('adding it with the keyboard', async (person) => {
    const { capture, press, walk } = person;
    await walk(3);
    await capture('through the dialog');
    await press('Shift+Tab');
    await capture('back');
    await person.find('button', 'Add shortcut').focus();
    await press('Enter');
    await person.tell('added', true);
    await capture('added');
  }),
  scene('it can’t be added', async (person) => {
    const { capture } = person;
    await add(person);
    await person.tell('added', false);
    await capture('says so');
    await add(person);
    await capture('once more');
    await person.tell('added', true);
    await capture('added');
  }),
  ...Object.entries(SKIP).map(([name, skip]) =>
    scene(`without it, ${name}`, async (person) => {
      await skip(person);
      await person.capture();
    })
  ),
  ...Object.entries(PATHS).map(([name, at]) =>
    scene(`a file ${name}`, ({ capture }) => capture(), { at })
  ),
  ...Object.entries(LOOKS).map(([name, more]) =>
    scene(
      name,
      async (person) => {
        const { capture } = person;
        await capture('the offer');
        await add(person);
        await person.tell('added', false);
        await capture('can’t be added');
      },
      more
    )
  ),
];
