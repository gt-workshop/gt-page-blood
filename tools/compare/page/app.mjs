// What Electron gives the app's page in apps/desktop/src/preload.ts: the menu above the window, updates, and the offer
// to add the app to the computer's own list of apps.

/**
 * Runs in the page, before anything else. `updates` is the state of an update when the page asks for it first, and
 * nothing if this build has no updates. `shortcut` is where the app is, if it can be added to the computer's list.
 */
export function bridge({ updates, shortcut }) {
  const listening = {
    menu: new Set(),
    update: new Set(),
    settings: new Set(),
    added: new Set(),
  };
  const listen = (kind) => (callback) => {
    listening[kind].add(callback);
    return () => void listening[kind].delete(callback);
  };
  // The menu opens the settings and looks for an update. In the original it looks by itself, and in ours the page asks.
  let isMenu = false;
  const tell = (kind, value) => {
    isMenu = kind === 'settings';
    for (const callback of listening[kind]) callback(value);
    isMenu = false;
  };
  /** Captures show what the page asks of the app. */
  const note = (text) =>
    void window.__still.hints.push(`asks the app: ${text}`);
  window.gtPageMenu = { listen: listen('menu') };
  window.__app = { tell };
  if (window !== top) return;
  window.gtPageUpdates = {
    listen(callback) {
      if (updates) queueMicrotask(() => callback(updates));
      return listen('update')(callback);
    },
    onOpen: listen('settings'),
    check: () => isMenu || note('to look for an update'),
    download: () => note('to download the update'),
    install: () => note('to install the update'),
  };
  if (shortcut)
    window.gtPageAppImage = {
      offer: async () => shortcut,
      add() {
        note('to add a shortcut');
        return new Promise((resolve) => {
          const stop = listen('added')((works) => {
            stop();
            resolve(works);
          });
        });
      },
      skip: () => note('not to add a shortcut'),
    };
}

/**
 * Lets the app tell its page something: a command of its `menu`, the state of an `update`, to open the `settings`, or
 * whether the shortcut was `added`.
 */
export async function tell({ page, wait }, kind, value) {
  await page.evaluate(
    ([kind, value]) => window.__app.tell(kind, value),
    [kind, value]
  );
  await wait(1000);
}
