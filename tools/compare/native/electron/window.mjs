// Runs in Electron. Opens a window when ../electron.mjs asks for one, in place of the one before. Its page is as that of the
// original's app, and keeps nothing of what others have stored.
import { app, BrowserWindow, screen } from 'electron';

/** How far left a window is that isn't below the mouse of this computer. Otherwise its page would believe the mouse to be there. */
function besideMouse(width) {
  const { x } = screen.getCursorScreenPoint();
  const { bounds } = screen.getPrimaryDisplay();
  return x < bounds.x + bounds.width / 2 ? x + 40 : x - width - 40;
}

let window;
// It has no window for a moment between two scenes.
app.on('window-all-closed', () => {});
function open({ name, width, height }) {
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
}
process.on('message', (message) => {
  if (message === 'blur') window.blur();
  else open(message);
});
// Waiting for this here would take forever: Electron isn't ready before all of this file has run.
app.once('ready', () => process.send('ready'));
