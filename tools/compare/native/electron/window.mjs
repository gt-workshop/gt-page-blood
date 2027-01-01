// Runs in Electron, and does what ../electron.mjs asks for. It has one window at a time. Its page is as that of the
// original's app, and keeps nothing of what others have stored.
import { app, BrowserWindow, screen } from 'electron';

/** How far left a window is that isn't below the mouse of this computer. Otherwise its page would believe the mouse to be there. */
function besideMouse(width) {
  const { x } = screen.getCursorScreenPoint();
  const { bounds } = screen.getPrimaryDisplay();
  return x < bounds.x + bounds.width / 2 ? x + 40 : x - width - 40;
}

let window;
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
    // Nobody looks at what is saved, and the question where to would stay open.
    window.webContents.session.on('will-download', (event) =>
      event.preventDefault()
    );
    window.loadURL(`about:blank#${name}`);
  },
  focus: () => window.focus(),
  blur: () => window.blur(),
  print: (options) => window.webContents.printToPDF(options),
};

// It has no window for a moment between two scenes.
app.on('window-all-closed', () => {});
process.on('message', async ({ order, ...options }) => {
  await orders[order](options);
  process.send('done');
});
// Waiting for this here would take forever: Electron isn't ready before all of this file has run.
app.once('ready', () => process.send('ready'));
