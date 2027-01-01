// What Electron gives the app's page in apps/desktop/src/preload.ts: the menu above the window, updates, and the offer
// to add the app to the computer's own list of them. It runs in the page, before anything else.
export function bridge({ updates, shortcut }) {
  const listening = { menu: new Set(), update: new Set(), open: new Set() };
  const listen = (kind) => (callback) => {
    listening[kind].add(callback);
    return () => void listening[kind].delete(callback);
  };
  const tell = (kind, value) => {
    for (const callback of listening[kind]) callback(value);
  };
  /** Captures show what the page asks of the app. */
  const note = (text) =>
    void window.__still.hints.push(`asks the app: ${text}`);
  window.gtPageMenu = { listen: listen('menu') };
  window.__app = { tell };
  if (window !== top) return;
  if (updates) {
    let state = updates;
    window.__app.tell = (kind, value) => {
      if (kind === 'update') state = value;
      tell(kind, value);
    };
    window.gtPageUpdates = {
      listen(callback) {
        queueMicrotask(() => callback(state));
        return listen('update')(callback);
      },
      onOpen: listen('open'),
      check: () => note('to look for an update'),
      download: () => note('to download the update'),
      install: () => note('to install the update'),
    };
  }
  if (shortcut)
    window.gtPageAppImage = {
      offer: async () => shortcut.offer,
      async add() {
        note('to add a shortcut');
        return shortcut.works ?? true;
      },
      skip: () => note('not to add a shortcut'),
    };
}
