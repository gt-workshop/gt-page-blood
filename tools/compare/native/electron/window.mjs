// Runs in Electron, and does what ../electron.mjs asks for. It has one window at a time. Its page is as that of the
// original's app, and keeps nothing of what others have stored.
import { setTimeout } from 'node:timers/promises';
import { app, BrowserWindow, screen } from 'electron';

/** How far left a window is that isn't below the mouse of this computer. Otherwise its page would believe the mouse to be there. */
function besideMouse(width) {
  const { x } = screen.getCursorScreenPoint();
  const { bounds } = screen.getPrimaryDisplay();
  return x < bounds.x + bounds.width / 2 ? x + 40 : x - width - 40;
}

/** Electron has names of its own for the two most common pointers. All others are called as in CSS. */
const POINTERS = { pointer: 'default', hand: 'pointer' };

let window;
/** What the pointer looks like over the page, once it was there. */
let pointer;
const orders = {
  /** Opens a window in place of the one before. Playwright finds it by its name. */
  open({ name, width, height }) {
    window?.destroy();
    window = new BrowserWindow({
      x: besideMouse(width),
      y: 0,
      width,
      height,
      useContentSize: true,
      webPreferences: {
        partition: name,
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: true,
        backgroundThrottling: false,
        spellcheck: false,
      },
    });
    window.removeMenu();
    pointer = undefined;
    window.webContents.on('cursor-changed', (_, type) => {
      pointer = POINTERS[type] ?? type;
    });
    // The app asks whoever leaves before all is saved. In a scene, they want to.
    window.webContents.on('will-prevent-unload', (event) =>
      event.preventDefault()
    );
    // Nobody looks at what is saved, and the question where to would stay open.
    window.webContents.session.on('will-download', (event) =>
      event.preventDefault()
    );
    window.loadURL(`about:blank#${name}`);
  },
  focus: () => window.focus(),
  blur: () => window.blur(),
  async print(options) {
    await window.webContents.printToPDF(options);
  },
  async pointer() {
    // The page tells of a new one a moment after it has drawn.
    await setTimeout(40);
    return pointer;
  },
};

// It has no window for a moment between two scenes.
app.on('window-all-closed', () => {});
process.on('message', async ({ order, ...options }) => {
  process.send({ said: await orders[order](options) });
});
// Waiting for this here would take forever: Electron isn't ready before all of this file has run.
app.once('ready', () => process.send('ready'));
