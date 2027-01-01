// Runs in Electron. Opens a window for each message from ../electron.mjs, in place of the one before. Its page is as that of
// the original's app, and keeps nothing of what others have stored.
import { app, BrowserWindow } from 'electron';

let window;
// It has no window for a moment between two scenes.
app.on('window-all-closed', () => {});
process.on('message', ({ name, width, height }) => {
  window?.destroy();
  window = new BrowserWindow({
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
  window.loadURL(`about:blank#${name}`);
});
// Waiting for this here would take forever: Electron isn't ready before all of this file has run.
app.once('ready', () => process.send('ready'));
