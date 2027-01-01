// What the original's app kept of an account, as the new version keeps it: the secrets go into the keychain, and what
// the app wants to know before it reads them is a setting. So scenes only know one form, the original's.

/** What saved fixes are encrypted with. The original takes the keychain for that. */
const KEY = Buffer.alloc(32, 7).toString('base64url');
/** The original says for which build of the app something counts. Ours has one name for all builds in tests. */
const buildOf = (hint) => hint.replace(/^active:/, '');

/** Changes an account. A text that isn't one stays as it is. */
function changed(text, change) {
  try {
    return JSON.stringify(change(JSON.parse(text)));
  } catch {
    return text;
  }
}

/** Gives the secrets by their names, and the settings as the browser keeps them. */
export function movedIn({
  '/chatgpt.enc': chatgpt,
  '/chatgpt.startup': chatgptHint,
  '/pangram.enc': pangram,
  '/pangram.startup': pangramHint,
  '/pangram-client': pangramClient,
}) {
  const secrets = Object.entries({
    chatgpt:
      chatgpt && changed(chatgpt, (profile) => ({ ...profile, cacheKey: KEY })),
    pangram:
      pangram &&
      changed(pangram, ({ automatic, ...account }) => ({
        ...account,
        automatic: automatic && buildOf(automatic),
      })),
  });
  const settings = Object.entries({
    chatgpt: chatgptHint?.split(':')[0],
    'pangram-account': pangram && 'yes',
    'pangram-automatic': pangramHint && buildOf(pangramHint),
    'pangram-client': pangramClient,
  }).map(([name, text]) => [`gt-page-${name}`, text]);
  const isThere = ([, text]) => text !== undefined;
  return {
    secrets: new Map(secrets.filter(isThere)),
    settings: Object.fromEntries(settings.filter(isThere)),
  };
}
