import { checkGitHub } from './githubAccount.mjs';
import { checkGitHubWorkspace } from './githubWorkspace.mjs';
import { checkFixes } from './fixes.mjs';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { desktopLauncher, desktopWindow, verifyBackground } from './launch.mjs';

// Exercise the renderer, private protocol, Library and grader in an isolated
// profile without external accounts or conversations.
const profile = await mkdtemp(join(tmpdir(), 'gt-page-smoke-'));
const app = await desktopLauncher(process.argv[2])(profile);
try {
  const page = await desktopWindow(app);
  page.setDefaultTimeout(10000);
  page.on('pageerror', (error) => console.error(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error')
      console.error(message.location().url, message.text());
  });
  await page.waitForSelector('.ProseMirror');
  await verifyBackground(app, profile);
  assert.equal(page.url(), 'gtpage://app/');
  assert.equal(await page.evaluate(() => typeof window.require), 'undefined');
  assert.equal(await page.evaluate(() => typeof window.process), 'undefined');
  async function captureLaunch() {
    await app.evaluate(({ shell }) => {
      globalThis.launch = new Promise((resolve) => {
        shell.openExternal = async (url) => resolve(url);
      });
    });
  }
  await captureLaunch();

  const file = join(profile, 'notes.md');
  await writeFile(file, '# Imported by the File menu');
  await app.evaluate(({ dialog, Menu }, path) => {
    dialog.showOpenDialog = async () => ({
      canceled: false,
      filePaths: [path],
    });
    Menu.getApplicationMenu().getMenuItemById('import').click();
  }, file);
  await page
    .getByRole('heading', { name: 'Imported by the File menu' })
    .waitFor();
  await app.evaluate(({ Menu }) =>
    Menu.getApplicationMenu().getMenuItemById('new').click()
  );
  await page.waitForFunction(
    () => document.querySelector('.ProseMirror')?.textContent === ''
  );
  async function pasteSource(address, raw, title) {
    await page.route(raw, async (route) => {
      const headers = await route.request().allHeaders();
      assert.equal(headers.authorization, undefined);
      assert.equal(headers.cookie, undefined);
      await route.fulfill({
        contentType: 'text/markdown',
        headers: { 'access-control-allow-origin': '*' },
        body: '# ' + title + '\n\nThis was quickly reviewed by the editor.',
      });
    });
    await page.locator('.ProseMirror').evaluate((editor, url) => {
      const data = new DataTransfer();
      data.setData('text/plain', url);
      editor.dispatchEvent(
        new ClipboardEvent('paste', {
          clipboardData: data,
          bubbles: true,
          cancelable: true,
        })
      );
    }, address);
    await page.getByRole('heading', { name: title }).waitFor();
  }
  await pasteSource(
    'https://gt.page/https://docs.example.org/guide',
    'https://docs.example.org/guide.md',
    'Documentation'
  );
  const github = 'https://github.com/example/project/blob/main/README.md';
  await pasteSource(
    github,
    'https://raw.githubusercontent.com/example/project/main/README.md',
    'Public draft'
  );
  await page.waitForSelector('.ProseMirror [class~="gt-english.passive"]');
  await page.locator('.file-menu > button').click();
  await page.getByText('View on GitHub', { exact: true }).click();
  assert.equal(await app.evaluate(() => globalThis.launch), github);
  assert.equal(page.url(), 'gtpage://app/');
  if (!(await page.locator('.library').count()))
    await page.locator('.library-toggle').click();
  const connections = page.locator('.library-connections');
  await connections
    .getByRole('button', { name: 'Connect ChatGPT', exact: true })
    .waitFor();
  assert.doesNotMatch(
    await connections.innerText(),
    /Customize with ChatGPT|Copy prompt instead|End customization/
  );
  await page.goto('gtpage://app/?safe=1');
  await page.waitForSelector('.ProseMirror');
  await page.getByRole('heading', { name: 'Public draft' }).waitFor();
  await verifyBackground(app, profile);
  assert.equal(
    await page.getByRole('button', { name: 'Connect ChatGPT' }).count(),
    0
  );
  await checkGitHub(page);
  await checkGitHubWorkspace(page);
  await checkFixes(page);
  console.log(
    'Public import, connections, GitHub, suggested fixes, grading and safe mode passed.'
  );
} finally {
  await app.close();
  await rm(profile, { recursive: true, force: true, maxRetries: 3 });
}
