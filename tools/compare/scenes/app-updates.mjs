// Updates of the app: the button for them in the top bar, Settings, and when a restart has to wait. The app outside of
// the page looks for updates and loads them, so a scene tells the page how far it is.
import { AT as GITHUB, connect, remembered, repo } from '../app/github.mjs';
import { few } from '../documents.mjs';
import { file, line, openInApp } from '../google.mjs';
import { tell } from '../page/app.mjs';

export const covers = [
  'workspace/UpdateButton.tsx',
  'workspace/SettingsDialog.tsx',
  'workspace/desktopUpdates.ts',
  'workspace/Workspace.tsx',
  'workspace/host.css',
  'apps/desktop/src/updates.ts',
  'apps/desktop/src/updateMenu.ts',
  'apps/desktop/src/preload.ts',
];

const version = '1.5.0';
const state = (phase, more) => ({ current: '1.4.0', phase, ...more });
const loading = (percent) => state('downloading', { version, percent });
const failed = (action) => state('error', { action });
const IDLE = state('idle');
const LOOKING = state('checking');
const THERE = state('available', { version });
const READY = state('ready', { version });
const RESTARTING = state('installing', { version });

const STATES = {
  'nobody has looked for one yet': IDLE,
  'the app looks for one': LOOKING,
  'there is none': state('current'),
  'there is one': THERE,
  'the download begins': loading(0),
  'the download goes on': loading(42),
  'the download ends': loading(100),
  'it is ready': READY,
  'the app restarts': RESTARTING,
  'the app couldn’t look for one': failed('check'),
  'it couldn’t be downloaded': failed('download'),
  'it couldn’t be installed': failed('install'),
};
const LOOKS = {
  'where the button loses its words': { size: [1079, 700] },
  'in a narrow window': { size: [620, 700] },
  'in the smallest window': { size: [420, 360] },
  'in the dark': { theme: 'dark' },
  'with forced colors': { media: { forcedColors: 'active' } },
  'with little motion': { media: { reducedMotion: 'reduce' } },
};

/** A scene that begins with a state of the update. */
const scene = (name, updates, play, { app, ...more } = {}) => ({
  name,
  app: { updates, ...app },
  stored: { documents: few() },
  play,
  ...more,
});
const become = (person, next) => tell(person, 'update', next);
/** What the menu above the window does. */
const askMenu = (person) => tell(person, 'settings');
const settings = ({ click }) => click('button', 'Settings');
const inDialog = { in: ['dialog', 'Settings'] };

const rivers = file('river', 'Rivers', [line('The boats stayed in.')]);
const google = { google: { files: [rivers] } };
const manual = repo('ada/manual', {
  'docs/setup.md': '# Setup\n\nInstall the package.\n',
});

export const scenes = [
  ...Object.entries(STATES).map(([name, updates]) =>
    scene(name, updates, async (person) => {
      const { capture } = person;
      await capture('the button');
      await settings(person);
      await capture('Settings');
    })
  ),
  scene('from the button to the restart', THERE, async (person) => {
    const { capture, click } = person;
    await click('button', 'Download update');
    await capture('asks for it');
    await become(person, loading(0));
    await become(person, loading(7));
    await capture('on its way');
    await become(person, READY);
    await capture('ready');
    await click('button', 'Restart to update');
    await capture('asks for the restart');
    await become(person, RESTARTING);
    await capture('restarts');
    await become(person, READY);
    await capture('the person wants to go on');
  }),
  scene('from Settings to the restart', IDLE, async (person) => {
    const { capture, click, press } = person;
    await settings(person);
    await click('button', 'Check for updates', inDialog);
    await capture('asks for it');
    await become(person, LOOKING);
    await capture('looks');
    await become(person, THERE);
    await capture('there is one');
    await click('button', 'Download update', inDialog);
    await become(person, loading(42));
    await capture('on its way');
    await become(person, READY);
    await capture('ready');
    await press('Enter');
    await capture('asks for the restart');
    await become(person, RESTARTING);
    await press('Escape');
    await capture('nothing else can be done');
  }),
  scene('there is nothing new', IDLE, async (person) => {
    const { capture, click } = person;
    await settings(person);
    await click('button', 'Check for updates', inDialog);
    await become(person, LOOKING);
    await become(person, state('current'));
    await capture('says so');
    await click('button', 'Close', inDialog);
    await capture('closed');
  }),
  ...[
    ['the download', 'download'],
    ['the installation', 'install'],
  ].map(([name, action]) =>
    scene(`${name} is tried again`, failed(action), async (person) => {
      const { capture, click } = person;
      await click('button', 'Retry update');
      await capture('asks for it');
      await become(person, LOOKING);
      await capture('looks');
      await become(person, failed('check'));
      await capture('that fails too');
      await click('button', 'Retry update', inDialog);
      await become(person, LOOKING);
      await become(person, THERE);
      await capture('there is one');
    })
  ),
  scene('the menu opens Settings', IDLE, async (person) => {
    const { capture, press } = person;
    await askMenu(person);
    await become(person, LOOKING);
    await capture('looks');
    await askMenu(person);
    await capture('once more');
    await press('Escape');
    await capture('closed');
  }),
  scene('the menu while another dialog is open', IDLE, async (person) => {
    const { capture, click } = person;
    await click('button', /^Letter to Ada/, { in: ['banner'] });
    await click('button', 'Rename');
    await askMenu(person);
    await become(person, THERE);
    await capture();
  }),
  scene('a build without updates', undefined, async (person) => {
    const { capture } = person;
    await settings(person);
    await capture('Settings');
    await person.press('Escape');
    await askMenu(person);
    await capture('with the menu');
  }),
  scene('with the keyboard', THERE, async (person) => {
    const { capture, find, page, wait } = person;
    await find('button', 'Download update').focus();
    await page.keyboard.down('Enter');
    await wait(500);
    await become(person, READY);
    await page.keyboard.down('Enter');
    await wait(500);
    await capture('Enter is still down');
    await page.keyboard.up('Enter');
    await person.press('Enter');
    await capture('once more');
  }),

  // ---- A restart would lose something.
  scene('a restart while an edit is saved', READY, async (person) => {
    const { capture, clickText, type, wait } = person;
    await clickText('stayed in.', { side: 'end' });
    await type(' It rained.', { time: 0 });
    await capture('has to wait');
    await wait(2000);
    await capture('saved');
  }),
  scene(
    'a restart while an edit can’t be saved',
    READY,
    async (person) => {
      const { capture, clickText, paste } = person;
      await clickText('stayed in.', { side: 'end' });
      await paste(' It rained all day.'.repeat(8000));
      await clickText('Restart to update', { within: 'header' });
      await capture('the button');
      await settings(person);
      await capture('Settings');
    },
    { stored: { documents: few(), space: 120_000 } }
  ),
  scene(
    'a restart while Google saves an edit',
    READY,
    async (person) => {
      const { capture, clickText, hold, release, type } = person;
      const saving = /:batchUpdate/;
      await openInApp(person, 'river');
      await hold(saving);
      await clickText('stayed in.', { side: 'end' });
      await type(' All of them.');
      await settings(person);
      await capture('has to wait');
      await release(saving);
      await person.wait(3000);
      await capture('saved');
    },
    google
  ),
  scene(
    'a restart before a comment is posted',
    READY,
    async (person) => {
      const { capture, click, select, type } = person;
      await openInApp(person, 'river');
      await select('boats');
      await click('button', 'Add comment', { in: ['banner'] });
      await type('All of them?');
      await capture('the button');
      await settings(person);
      await capture('Settings');
    },
    google
  ),
  scene(
    'a restart while GitHub gets the edits',
    READY,
    async (person) => {
      const { capture, click, clickText, hold, release, type, wait } = person;
      const refs = GITHUB.in('ada/manual', '/git/refs');
      await connect(person);
      await click('radio', 'docs/setup.md');
      await click('button', 'Open file');
      await clickText('the package.', { side: 'end' });
      await type(' Now.');
      await hold(refs);
      await wait(60_000);
      await settings(person);
      await capture('has to wait');
      await release(refs);
      await capture('pushed');
    },
    {
      github: { repos: [manual] },
      stored: {
        documents: few(),
        settings: { 'github-ada': remembered(manual, { interval: 1 }) },
      },
    }
  ),

  ...Object.entries(LOOKS).map(([name, more]) =>
    scene(
      name,
      loading(42),
      async (person) => {
        const { capture, press } = person;
        await capture('the button');
        await askMenu(person);
        await capture('Settings');
        await press('Escape');
        await become(person, READY);
        await capture('ready');
      },
      more
    )
  ),
];
