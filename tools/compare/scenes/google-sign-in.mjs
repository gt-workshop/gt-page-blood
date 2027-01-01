// Signing in to Google, what the library offers then, and what can go wrong on the way.
import { few } from '../documents.mjs';
import { AT, file, json, line, refusal } from '../google.mjs';

export const covers = [
  'library/googleClient.ts',
  'library/googleIntegration.ts',
  'library/googleAuthorization.ts',
  'workspace/GoogleConnection.tsx',
  'workspace/ConnectionButton.tsx',
  'workspace/ConnectionActions.tsx',
  'workspace/useGoogleDocs.ts',
];

const stored = { documents: few() };
const rivers = file('river', 'Rivers', [
  line('Rivers', { style: 'HEADING_1' }),
  line('The river was high in March.'),
]);
const google = { files: [rivers] };

const connect = ({ click }, options) =>
  click('button', 'Connect Google Docs', options);
async function settings(person) {
  await connect(person);
  await person.click('button', 'Google Docs Settings');
}
/** Opens the settings and takes one of the ways in them. */
const choose = async (person, name, options) => {
  await settings(person);
  await person.click('button', name, { in: ['dialog'], ...options });
};
const many = (count, name) =>
  Array.from({ length: count }, (_, i) =>
    file(`file-${i + 1}`, name(i), [line('Text')])
  );

/** What Google's window for signing in may answer instead of a token. */
const REFUSED = {
  'its window is closed': { type: 'popup_closed' },
  'the browser blocks its window': { type: 'popup_failed_to_open' },
  'something else goes wrong with its window': { type: 'unknown' },
  'access is denied': { error: 'access_denied' },
  'without the permission for files': {
    access_token: 'test-token',
    expires_in: 3600,
    scope: 'openid',
  },
};

export const scenes = [
  {
    name: 'signing in',
    stored,
    google,
    async play(person) {
      await person.hold(AT.consent);
      await connect(person);
      await person.capture('connecting');
      await person.release(AT.consent);
      await person.capture('connected');
    },
  },
  {
    name: 'signing in with the keyboard',
    stored,
    google,
    async play(person) {
      const { press, hold, release, capture } = person;
      await person.click('button', 'New folder');
      await press('Escape');
      await hold(AT.consent);
      await person.find('button', 'Connect Google Docs').focus();
      await capture('reached');
      await press('Enter');
      await capture('connecting');
      await release(AT.consent);
      await capture('connected');
      await press('Enter');
      await capture('its settings');
    },
  },
  {
    name: 'signing in is given up',
    stored,
    google,
    async play(person) {
      await person.hold(AT.consent);
      await connect(person);
      await person.click('button', 'Cancel Google sign-in');
      await person.capture('back');
      await person.release(AT.consent);
      await person.capture('an answer that comes later');
    },
  },
  {
    name: 'signing in takes too long',
    stored,
    google,
    async play(person) {
      await person.hold(AT.consent);
      await connect(person);
      await person.wait(178_000);
      await person.capture('just before');
      await person.wait(2000);
      await person.capture('too late');
    },
  },
  ...Object.entries(REFUSED).map(([name, answer]) => ({
    name,
    stored,
    google,
    sites: { [AT.consent]: json(answer) },
    async play(person) {
      await connect(person);
      await person.capture();
    },
  })),
  {
    name: 'its script does not load at first',
    stored,
    google,
    sites: { [AT.signIn]: { down: true } },
    async play(person) {
      await connect(person);
      await person.capture('not loaded');
      person.answer(AT.signIn, person.google.sites[AT.signIn]);
      await connect(person);
      await person.capture('tried again');
    },
  },
  {
    name: 'its script takes too long',
    stored,
    google,
    sites: { [AT.signIn]: { waits: true } },
    async play(person) {
      await connect(person);
      await person.capture('waits');
      await person.wait(15_000);
      await person.capture('given up');
    },
  },
  {
    name: 'is not set up',
    stored,
    google: false,
    async play(person) {
      await connect(person);
      await person.capture('says so');
      await person.click('link', 'Google Docs setup guide');
      await person.click('button', 'Dismiss');
      await person.capture('dismissed');
    },
  },
  {
    name: 'its settings',
    stored,
    google,
    async play(person) {
      await settings(person);
      await person.capture('open');
      for (const name of ['first', 'second', 'third', 'fourth', 'fifth']) {
        await person.press('Tab');
        await person.capture(name);
      }
      await person.press('Escape');
      await person.capture('closed');
    },
  },
  {
    name: 'its settings on a phone',
    phone: true,
    stored,
    google,
    async play(person) {
      await person.click('button', 'Toggle library');
      await settings(person);
      await person.capture();
    },
  },
  {
    name: 'its settings in the dark',
    theme: 'dark',
    stored,
    google,
    async play(person) {
      await settings(person);
      await person.capture();
    },
  },
  {
    name: 'signing out',
    stored,
    google,
    async play(person) {
      await person.hold(AT.revoke);
      await choose(person, 'Disconnect Google Docs');
      await person.capture('on its way');
      await person.release(AT.revoke);
      await person.capture('done');
    },
  },
  {
    name: 'signing out is not confirmed',
    stored,
    google,
    sites: { [AT.revoke]: json({ successful: false }) },
    async play(person) {
      await choose(person, 'Disconnect Google Docs');
      await person.capture('says so');
      await person.click('button', 'Reconnect Google');
      await person.capture('signed in again');
    },
  },
  {
    name: 'the session ends',
    stored,
    google,
    async play(person) {
      await connect(person);
      await person.wait(3_600_000);
      await person.capture('an hour later');
      await person.click('button', /Google Docs/, { in: ['complementary'] });
      await person.capture('asked for its settings');
    },
  },
  {
    name: 'the session ends while the settings are open',
    stored,
    google,
    async play(person) {
      await settings(person);
      await person.wait(3_600_000);
      await person.click('button', 'Recent Google Docs', { in: ['dialog'] });
      await person.capture();
    },
  },
  {
    name: 'a document is chosen in Drive',
    stored,
    google,
    async play(person) {
      await choose(person, 'Open Google Doc');
      await person.capture('the files');
      await person.click('button', 'Rivers', { in: ['dialog'] });
      await person.capture('open');
    },
  },
  {
    name: 'no document is chosen in Drive',
    stored,
    google,
    async play(person) {
      await choose(person, 'Open Google Doc');
      await person.click('button', 'Cancel', { in: ['dialog'] });
      await person.capture();
    },
  },
  {
    name: 'another kind of file is chosen in Drive',
    stored,
    google: {
      files: [rivers],
      others: [
        {
          id: 'budget',
          name: 'Budget',
          type: 'application/vnd.google-apps.spreadsheet',
        },
      ],
    },
    async play(person) {
      await choose(person, 'Open Google Doc');
      await person.click('button', 'Budget', { in: ['dialog'] });
      await person.capture();
    },
  },
  {
    name: 'the window with files does not load',
    stored,
    google,
    sites: { [AT.picker]: { down: true } },
    async play(person) {
      await choose(person, 'Open Google Doc');
      await person.capture();
    },
  },
  {
    name: 'a new document',
    stored,
    google,
    async play(person) {
      await choose(person, 'New Google Doc');
      await person.capture('asks for a name');
      await person.type('   ');
      await person.capture('only spaces');
      await person.type('The sea');
      await person.capture('named');
      await person.hold(AT.docs);
      await person.press('Enter');
      await person.capture('on its way');
      await person.release(AT.docs);
      await person.capture('open');
    },
  },
  {
    name: 'a new document is not confirmed',
    stored,
    google,
    sites: { [AT.docs]: refusal(500) },
    async play(person) {
      await choose(person, 'New Google Doc');
      await person.type('The sea');
      await person.press('Enter');
      await person.capture('says so');
      await person.type('s');
      await person.capture('another name');
    },
  },
  {
    name: 'a new document cannot be opened yet',
    stored,
    google,
    async play(person) {
      const docs = /docs\.googleapis\.com\/v1\/documents\/created/;
      person.answer(docs, refusal(404));
      await choose(person, 'New Google Doc');
      await person.type('The sea');
      await person.press('Enter');
      await person.capture('only created');
      person.answer(docs);
      await person.click('button', 'Open', { in: ['dialog'] });
      await person.capture('open');
    },
  },
  {
    name: 'recent documents',
    stored,
    google: { files: [rivers, ...many(3, (i) => `Part ${i + 1}`)] },
    async play(person) {
      await person.hold(AT.drive);
      await choose(person, 'Recent Google Docs');
      await person.capture('on their way');
      await person.release(AT.drive);
      await person.capture('there');
      await person.click('radio', 'Rivers');
      await person.press('ArrowDown');
      await person.capture('the second one');
      await person.click('radio', 'Rivers');
      await person.hold(AT.docs);
      await person.press('Enter');
      await person.capture('opening');
      await person.release(AT.docs);
      await person.capture('open');
      await person.click('button', 'Google Docs Settings');
      await person.click('button', 'Recent Google Docs', { in: ['dialog'] });
      await person.capture('which one is open');
    },
  },
  {
    name: 'recent documents with the same name',
    stored,
    google: { files: [rivers, ...many(3, () => 'Notes')] },
    async play(person) {
      await choose(person, 'Recent Google Docs');
      await person.capture();
    },
  },
  {
    name: 'many recent documents',
    stored,
    google: { files: many(45, (i) => `Part ${i + 1}`) },
    async play(person) {
      await choose(person, 'Recent Google Docs');
      await person.capture();
    },
  },
  {
    name: 'no recent documents',
    stored,
    google: {},
    async play(person) {
      await choose(person, 'Recent Google Docs');
      await person.capture('says so');
      await person.click('button', 'Close', { in: ['dialog'], nth: -1 });
      await person.capture('closed');
    },
  },
  {
    name: 'recent documents cannot be read',
    stored,
    google,
    sites: { [AT.drive]: refusal(500) },
    async play(person) {
      await choose(person, 'Recent Google Docs');
      await person.capture();
    },
  },
  {
    name: 'too many questions',
    stored,
    google,
    sites: { [AT.drive]: refusal(403, 'Rate Limit Exceeded') },
    async play(person) {
      await choose(person, 'Recent Google Docs');
      await person.capture();
    },
  },
  {
    name: 'a mistake waits until another dialog is closed',
    stored,
    google,
    sites: { [AT.picker]: { down: true, waits: true } },
    async play(person) {
      await choose(person, 'Open Google Doc');
      await person.click('button', 'Settings');
      await person.release(AT.picker);
      await person.capture('still the other dialog');
      await person.press('Escape');
      await person.capture('the mistake');
    },
  },
];
