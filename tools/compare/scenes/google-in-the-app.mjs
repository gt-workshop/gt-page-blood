// Google in the app: the sign-in and the window with files are in the browser beside it. What the library and the
// documents show then is the same as on the web, which the other scenes about Google cover.
import { few } from '../documents.mjs';
import { AT, file, json, line, refusal, SESSION } from '../google.mjs';

export const covers = [
  'library/googleClient.ts',
  'library/googleAuthorization.ts',
  'library/googleBridge.server.ts',
  'library/googleBrowser.ts',
  'library/connectionPage.server.ts',
  'workspace/GoogleConnection.tsx',
  'workspace/connectionPage.ts',
  'workspace/useGoogleDocs.ts',
  'apps/desktop/src/host.ts',
  'apps/desktop/src/assets.ts',
];

const FLAG = 'A line to flag.';
const rivers = file('river', 'Rivers', [
  line('Rivers', { style: 'HEADING_1' }),
  line('The river was high in March.'),
]);
const boats = file('boats', 'Boats', [line('The boats are out.')]);
const budget = {
  id: 'budget',
  name: 'Budget',
  type: 'application/vnd.google-apps.spreadsheet',
};

const scene = (name, play, { app = {}, google, ...more } = {}) => ({
  name,
  app,
  google: { files: [rivers], ...google },
  stored: { documents: few() },
  play,
  ...more,
});

const start = ({ click }) => click('button', 'Connect Google Docs');
async function signIn(person, result) {
  await start(person);
  await person.google.allow(result);
  await person.wait(1000);
}
async function settings(person) {
  await signIn(person);
  await person.click('button', 'Google Docs Settings');
}
/** Asks for a document, and does in the browser what `act` says. */
async function choose(person, act) {
  await settings(person);
  await person.click('button', 'Open Google Doc');
  await person.visit(person.host.opened.at(-1), act);
}
/** Opens a document by its link. */
async function pasteLink({ clickText, paste }) {
  await clickText('Dear Ada,');
  await paste('https://docs.google.com/document/d/river/edit');
}
/** Google's own window in that page. */
const files = { in: ['dialog', 'Google Drive'] };
/** For scenes in which somebody does something in that page, which no native window shows. */
const inBrowser = { native: { needs: 'the page in the browser' } };
/** For scenes in which the program itself gives up after a while. */
const pauses = {
  native: { needs: 'a pause of its tasks, which takes real time' },
};

/** What Google may answer when GT Page asks for its token. */
const NO_TOKEN = {
  'Google doesn’t know the code': refusal(400),
  'Google is out of order': refusal(503),
  'Google can’t be reached': { down: true },
  'without the permission for files': json({ ...SESSION, scope: 'openid' }),
  'the token makes no sense': json({ ...SESSION, access_token: 'two words' }),
  'the token isn’t JSON': 'nothing of use',
};
/** What may be wrong when a person wants to sign out. */
const NO_END = {
  'Google doesn’t confirm the end': refusal(400),
  'Google can’t be reached at the end': { down: true },
};

export const scenes = [
  scene('signing in', async (person) => {
    const { capture, google, wait } = person;
    await start(person);
    await capture('in the browser');
    await google.allow();
    await wait(1000);
    await capture('connected');
  }),
  scene('signing in with the keyboard', async (person) => {
    const { capture, find, google, press, wait } = person;
    await find('button', 'Connect Google Docs').focus();
    await press('Enter');
    await capture('in the browser');
    await google.allow();
    await wait(1000);
    await capture('connected');
    await press('Enter');
    await capture('the settings');
  }),
  scene('giving up', async (person) => {
    const { capture, click, google, wait } = person;
    await start(person);
    await click('button', 'Cancel Google sign-in');
    await capture('given up');
    await google.allow();
    await wait(1000);
    await capture('finished in the browser anyway');
  }),
  scene('declining', async (person) => {
    const { capture, google, wait } = person;
    await start(person);
    await google.deny();
    await wait(1000);
    await capture('declined');
    await start(person);
    await capture('once more');
  }),
  scene('there is no code', async (person) => {
    await signIn(person, { code: '' });
    await person.capture();
  }),
  scene('the answer belongs to another sign-in', async (person) => {
    await signIn(person, { state: 'another' });
    await person.capture();
  }),
  ...Object.entries(NO_TOKEN).map(([name, answer]) =>
    scene(name, async (person) => {
      person.answer(AT.token, answer);
      await signIn(person);
      await person.capture();
    })
  ),
  scene('Google takes too long', async (person) => {
    const { capture, google, hold, wait } = person;
    await hold(AT.token);
    await start(person);
    const isBack = google.allow();
    await wait(14_000);
    await capture('still waiting');
    await wait(2000);
    await isBack;
    await capture('too late');
  }),
  scene(
    'the sign-in takes more than three minutes',
    async (person) => {
      const { capture, google, wait } = person;
      await start(person);
      await wait(178_000);
      await capture('just before');
      await wait(2000);
      await capture('too late');
      await google.allow();
      await wait(1000);
      await capture('finished in the browser anyway');
    },
    pauses
  ),
  scene('the page is loaded again meanwhile', async (person) => {
    const { capture, google, reload, wait } = person;
    await start(person);
    await reload();
    await capture('loaded');
    await google.allow();
    await wait(1000);
    await capture('finished in the browser anyway');
  }),
  scene(
    'there is no browser',
    async (person) => {
      await start(person);
      await person.capture();
    },
    { app: { hasBrowser: false } }
  ),
  scene(
    'another program has the port',
    async (person) => {
      await start(person);
      await person.capture();
    },
    { app: { hasPort: false } }
  ),
  scene(
    'the page in the browser',
    async (person) => {
      const { capture, google, visit } = person;
      await start(person);
      await visit(google.back(), async (tab) => {
        await tab.capture('connected');
        await tab.click('button', 'Return to GT Page');
        await tab.capture('after returning');
      });
      await capture('back in the app');
    },
    inBrowser
  ),
  scene('the page in the browser after declining', async (person) => {
    const { capture, google, visit } = person;
    await start(person);
    await visit(google.back({ error: 'access_denied' }));
    await capture('back in the app');
  }),
  scene(
    'choosing a document',
    async (person) => {
      await choose(person, async ({ capture, click }) => {
        await capture('the files');
        await click('button', 'Rivers', files);
        await capture('chosen');
        await click('button', 'Return to GT Page');
        await capture('after returning');
      });
      await person.capture('open');
    },
    inBrowser
  ),
  scene(
    'choosing no document',
    async (person) => {
      await choose(person, async ({ capture, click }) => {
        await click('button', 'Cancel', files);
        await capture('nothing chosen');
      });
      await person.capture('back in the app');
    },
    inBrowser
  ),
  scene(
    'giving up in the browser',
    async (person) => {
      await choose(person, async ({ capture, click }) => {
        await click('button', 'Cancel', { nth: 0 });
        await capture('given up');
      });
      await person.capture('back in the app');
    },
    inBrowser
  ),
  scene(
    'choosing another kind of file',
    async (person) => {
      await choose(person, async ({ capture, click }) => {
        await click('button', 'Budget', files);
        await capture('not possible');
      });
      await person.capture('back in the app');
    },
    { ...inBrowser, google: { others: [budget] } }
  ),
  scene(
    'the window with files doesn’t load',
    async (person) => {
      await choose(person);
      await person.capture('back in the app');
    },
    { ...inBrowser, sites: { [AT.picker]: { down: true } } }
  ),
  scene(
    'closing the tab without choosing',
    async (person) => {
      await choose(person, () => {});
      await person.capture('back in the app');
    },
    inBrowser
  ),
  scene(
    'the page with files is loaded twice',
    async (person) => {
      await choose(person, async ({ capture, reload }) => {
        await reload();
        await capture('not any more');
      });
      await person.capture('back in the app');
    },
    inBrowser
  ),
  scene(
    'the page with files is opened without a reason',
    async (person) => {
      await person.click('button', 'Connect Pangram');
      await person.visit('http://127.0.0.1:9465/google.html');
    },
    inBrowser
  ),
  scene(
    'choosing takes more than three minutes',
    async (person) => {
      const { capture, click, wait } = person;
      await settings(person);
      await click('button', 'Open Google Doc');
      await capture('the library waits');
      await wait(180_000);
      await capture('too late');
    },
    pauses
  ),
  scene('a link that somebody pastes', async (person) => {
    const { capture, click, google, wait } = person;
    await pasteLink(person);
    await capture('asks to connect');
    await click('button', 'Connect Google Docs', { in: ['dialog'] });
    await capture('in the browser');
    await google.allow();
    await wait(1000);
    await capture('open');
  }),
  scene('declining the sign-in for a link', async (person) => {
    const { capture, click, google, wait } = person;
    await pasteLink(person);
    await click('button', 'Connect Google Docs', { in: ['dialog'] });
    await google.deny();
    await wait(1000);
    await capture('declined');
    await click('button', 'Cancel', { in: ['dialog'] });
    await capture('given up');
  }),
  scene(
    'a link to a document that has to be chosen',
    async (person) => {
      const { answer, capture, click, host, visit } = person;
      const parts = [AT.docs, AT.drive];
      await signIn(person);
      for (const part of parts) answer(part, refusal(404));
      await pasteLink(person);
      await capture('asks for it');
      await click('button', 'Choose in Google Drive');
      await capture('in the browser');
      for (const part of parts) answer(part);
      await visit(host.opened.at(-1), async (tab) => {
        await tab.capture('only this one');
        await tab.click('button', 'Rivers', files);
      });
      await capture('open');
    },
    { ...inBrowser, google: { files: [rivers, boats] } }
  ),
  scene(
    'another document than that of the link is chosen',
    async (person) => {
      const { answer, capture, click, host, visit } = person;
      await signIn(person);
      for (const part of [AT.docs, AT.drive]) answer(part, refusal(404));
      answer(AT.files, json([{ id: 'boats', name: 'Boats' }]));
      await pasteLink(person);
      await click('button', 'Choose in Google Drive');
      await visit(host.opened.at(-1), (tab) =>
        tab.click('button', 'Boats', files)
      );
      await capture();
    },
    { ...inBrowser, google: { files: [rivers, boats] } }
  ),
  scene('signing out', async (person) => {
    const { capture, click, hold, release } = person;
    await hold(AT.revoke);
    await settings(person);
    await click('button', 'Disconnect Google Docs');
    await capture('on its way');
    await release(AT.revoke);
    await capture('done');
  }),
  ...Object.entries(NO_END).map(([name, answer]) =>
    scene(name, async (person) => {
      person.answer(AT.revoke, answer);
      await settings(person);
      await person.click('button', 'Disconnect Google Docs');
      await person.capture();
    })
  ),
  scene('opening the app again', async (person) => {
    await signIn(person);
    await person.restart();
    await person.capture('signed out');
  }),
  scene(
    'a document with flags and fixes',
    async (person) => {
      const { capture, click, press, type, wait } = person;
      await choose(person, ({ click: pick }) =>
        pick('button', 'Rivers', files)
      );
      await wait(3000);
      await capture('both');
      await click('button', 'Apply');
      await capture('applied');
      await press('Mod+ArrowDown');
      await type(' Yes.');
      await wait(4000);
      await capture('saved and checked again');
    },
    {
      google: {
        files: [file('river', 'Rivers', [line(`We really left. ${FLAG}`)])],
      },
      chatgpt: { kept: {}, fixes: { really: '' } },
      pangram: { kept: {}, finds: { [FLAG]: 0.9 } },
    }
  ),
  scene(
    'a document that’s only to be read',
    async (person) => {
      const { capture, wait } = person;
      await choose(person, ({ click: pick }) =>
        pick('button', 'Rivers', files)
      );
      await wait(3000);
      await capture('flags, but no fixes');
    },
    {
      google: {
        files: [
          file('river', 'Rivers', [line(`We really left. ${FLAG}`)], {
            can: { edit: false },
          }),
        ],
      },
      chatgpt: { kept: {}, fixes: { really: '' } },
      pangram: { kept: {}, finds: { [FLAG]: 0.9 } },
    }
  ),
  scene(
    'a document that can’t be copied',
    async (person) => {
      const { capture, click, wait } = person;
      await choose(person, ({ click: pick }) =>
        pick('button', 'Rivers', files)
      );
      await wait(3000);
      await capture('neither flags nor fixes');
      await click('button', 'Pangram Settings');
      await capture('the settings of Pangram');
    },
    {
      google: {
        files: [
          file('river', 'Rivers', [line(`We really left. ${FLAG}`)], {
            can: { copy: false },
          }),
        ],
      },
      chatgpt: { kept: {}, fixes: { really: '' } },
      pangram: { kept: {}, finds: { [FLAG]: 0.9 } },
    }
  ),
  ...[
    ['in the dark', { media: { colorScheme: 'dark' } }],
    ['with forced colors', { media: { forcedColors: 'active' } }],
    ['in a small window', { size: [420, 640] }],
  ].map(([name, more]) =>
    scene(
      `the pages in the browser ${name}`,
      async (person) => {
        const { click, google, host, visit, wait } = person;
        if (more.size) await click('button', 'Toggle library');
        await start(person);
        await visit(google.back());
        await wait(1000);
        await click('button', 'Google Docs Settings');
        await click('button', 'Open Google Doc');
        await visit(host.opened.at(-1), async (tab) => {
          await tab.capture('the files');
          await tab.click('button', 'Cancel', files);
          await tab.capture('nothing chosen');
        });
      },
      { ...inBrowser, ...more }
    )
  ),
];
