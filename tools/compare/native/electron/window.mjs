// Runs in Electron: one empty window of the size that it is started with, whose page is as that of the original's app.
import { app, BrowserWindow } from 'electron';

const [width, height] = process.argv.at(-1).split('x').map(Number);
await app.whenReady();
const window = new BrowserWindow({
  width,
  height,
  useContentSize: true,
  webPreferences: {
    nodeIntegration: false,
    contextIsolation: true,
    sandbox: true,
    backgroundThrottling: false,
    spellcheck: false,
  },
});
window.removeMenu();
await window.loadURL('about:blank');
