import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import metadata from '../../page/public/oauth/client.json' with { type: 'json' };
import { desktopLauncher, desktopWindow, verifyBackground } from './launch.mjs';
import { issuer, resource, callbackUri } from '../src/pangramAuth.ts';

// Only the system browser launch, keychain and off-device API are simulated.
// Use the installed protocol, loopback callback, grader and ProseMirror view.
const profile = await mkdtemp(join(tmpdir(), 'gt-page-pangram-'));
const app = await desktopLauncher(process.argv[2])(profile);
try {
  const page = await desktopWindow(app);
  page.setDefaultTimeout(10000);
  await page.waitForSelector('.ProseMirror');
  await verifyBackground(app, profile);
  await app.evaluate(
    ({ safeStorage, shell }, { issuer, resource, metadata }) => {
      const vault = new Map();
      safeStorage.isAsyncEncryptionAvailable = async () => true;
      safeStorage.encryptStringAsync = async (data) => {
        const handle = crypto.randomUUID();
        vault.set(handle, data);
        return Buffer.from(handle);
      };
      safeStorage.decryptStringAsync = async (bytes) => ({
        result: vault.get(bytes.toString()),
        shouldReEncrypt: false,
      });
      shell.openExternal = async (url) => {
        globalThis.login = url;
      };
      const oauth = issuer + '/oauth2/';
      globalThis.calls = [];
      globalThis.fetch = async (url, init) => {
        if (
          url ===
          new URL(resource).origin + '/.well-known/oauth-protected-resource'
        )
          return Response.json({ resource, authorization_servers: [issuer] });
        if (url === issuer + '/.well-known/oauth-authorization-server')
          return Response.json({
            issuer,
            client_id_metadata_document_supported: true,
            authorization_endpoint: oauth + 'authorize',
            token_endpoint: oauth + 'token',
            revocation_endpoint: oauth + 'revoke',
            code_challenge_methods_supported: ['S256'],
          });
        if (url === metadata.client_id) return Response.json(metadata);
        if (url === oauth + 'token' && init.body.get('code') === 'fixture')
          return Response.json({
            access_token: 'test-token',
            refresh_token: 'test-refresh',
            expires_in: 3600,
            token_type: 'Bearer',
          });
        if (url === oauth + 'revoke')
          return new Response(null, { status: 200 });
        if (
          url !== resource ||
          init.headers.Authorization !== 'Bearer test-token'
        )
          throw new Error('Unexpected request');
        const { method, id, params } = JSON.parse(init.body);
        const reply = (result) => Response.json({ jsonrpc: '2.0', id, result });
        if (method === 'initialize')
          return reply({
            protocolVersion: params.protocolVersion,
            capabilities: { tools: {} },
          });
        if (method === 'notifications/initialized')
          return new Response(null, { status: 202 });
        if (method === 'tools/list')
          return reply({
            tools: [
              {
                name: 'check_for_ai',
                inputSchema: { properties: { text: {}, include_segments: {} } },
              },
            ],
          });
        if (method !== 'tools/call' || params.name !== 'check_for_ai')
          throw new Error('Unexpected tool');
        const { text } = params.arguments;
        globalThis.calls.push(text);
        if (globalThis.calls.length === 2) {
          await new Promise((resolve) =>
            init.signal.addEventListener('abort', resolve, { once: true })
          );
          globalThis.aborted = true;
        }
        if (globalThis.calls.length === 3)
          return new Response(null, { status: 402 });
        const quote = 'A line to flag.';
        if (!text.includes(quote))
          return reply({
            structuredContent: {
              stage: 'STAGE_SUCCESS',
              text,
              windows: [{ label: 'Human Written', text }],
            },
          });
        const start = Array.from(text.slice(0, text.indexOf(quote))).length;
        const windows = [
          {
            label: 'AI-Generated',
            confidence: 'High',
            calibrated_confidence: 0.9569,
            text: quote,
            start_index: start,
            end_index: start + quote.length,
          },
        ];
        return reply({
          structuredContent: { stage: 'STAGE_SUCCESS', text, windows },
        });
      };
    },
    { issuer, resource, metadata }
  );
  const button = (name) => page.getByRole('button', { name, exact: true });
  const editor = page.locator('.ProseMirror');
  const mark = editor.locator('[class~="gt-pangram.likelyAI"]');
  const automatic = page.getByRole('switch', {
    name: 'Check documents automatically',
  });
  const calls = () => app.evaluate(() => globalThis.calls);
  async function waitForChecks(count) {
    for (
      let i = 0;
      i < 200 && (await app.evaluate(() => globalThis.calls.length)) < count;
      i++
    )
      await page.waitForTimeout(50);
    const checks = await calls();
    assert.equal(checks.length, count);
    return checks;
  }
  const text = '🍏 We felt very tired. A line to flag.';
  await editor.click();
  await page.keyboard.insertText(text);
  if (!(await page.locator('.library').count()))
    await page.locator('.library-toggle').click();
  const setup = page.getByRole('dialog', { name: 'Connect Pangram' });
  const library = page.locator('.library');
  const cancel = library.getByRole('button', {
    name: 'Cancel Pangram sign-in',
  });
  async function pendingLogin() {
    await cancel.waitFor();
    assert.equal(await page.locator('dialog[open]').count(), 0);
    assert.deepEqual(await calls(), []);
    const login = new URL(await app.evaluate(() => globalThis.login));
    assert.equal(login.origin, issuer);
    assert.equal(login.searchParams.get('client_id'), metadata.client_id);
    assert.equal(login.searchParams.get('redirect_uri'), callbackUri);
    assert.equal(login.searchParams.get('resource'), resource);
    return login;
  }
  async function finishLogin(login, result) {
    const callback = new URL(callbackUri);
    callback.search = new URLSearchParams({
      ...result,
      state: login.searchParams.get('state'),
      iss: issuer,
    });
    const response = await fetch(callback);
    assert.equal(response.status, 200);
    return response.text();
  }
  await button('Connect Pangram').click();
  const first = await pendingLogin();
  await cancel.press('Enter');
  await button('Connect Pangram').waitFor();
  assert.equal(await setup.count(), 0);
  await button('Connect Pangram').press('Enter');
  const denied = await pendingLogin();
  assert.notEqual(denied.href, first.href);
  assert.match(
    await finishLogin(denied, { error: 'access_denied' }),
    /Pangram didn’t connect/
  );
  await library.getByRole('alert').filter({ hasText: 'Pangram' }).waitFor();
  assert.equal(await setup.count(), 0);
  await button('Connect Pangram').press('Enter');
  const login = await pendingLogin();
  assert.notEqual(login.href, denied.href);
  assert.match(
    await finishLogin(login, { code: 'fixture' }),
    /Pangram connected/
  );
  // Connecting alone sends nothing. Turning the switch off keeps it that way.
  await setup.waitFor();
  await button('Disconnect Pangram').waitFor();
  assert.ok(await automatic.isChecked());
  assert.deepEqual(await calls(), []);
  await automatic.uncheck();
  await button('Done').click();
  await setup.waitFor({ state: 'detached' });
  assert.ok(
    await button('Pangram Settings').evaluate((el) => el.matches(':focus'))
  );
  await button('Pangram Settings').click();
  await page.getByRole('dialog', { name: 'Pangram Settings' }).waitFor();
  assert.equal(await button('Check text').count(), 0);
  assert.ok(await button('Cancel check').isDisabled());
  assert.ok(await button('Save changes').isDisabled());
  assert.equal(await automatic.isChecked(), false);
  assert.deepEqual(await calls(), []);
  await automatic.check();
  await button('Save changes').click();
  const note = page
    .locator('article.note')
    .filter({ hasText: 'Likely AI-generated' });
  await note.waitFor();
  assert.equal(await note.count(), 1);
  assert.equal(
    await note.locator('.note-advice').textContent(),
    'Pangram flagged this passage with 95.6% confidence.'
  );
  assert.equal(await note.locator('.note-heading svg').count(), 1);
  assert.equal(await note.locator('.note-heading .swatch').count(), 0);
  assert.equal(await mark.textContent(), 'A line to flag.');
  assert.deepEqual(await calls(), [text]);
  assert.equal(
    await editor.locator('[class~="gt-english.intensifier"]').textContent(),
    'very'
  );
  await note.locator('.note-select').click();
  assert.equal(await note.getAttribute('aria-current'), 'true');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.insertText(' More.');
  await note.waitFor({ state: 'detached' });
  const progress = page
    .locator('.note-checking')
    .filter({ hasText: 'Checking with Pangram' });
  await progress.waitFor();
  assert.equal(await progress.count(), 1);
  await waitForChecks(2);
  await button('Pangram Settings').click();
  await button('Cancel check').click();
  await page.waitForFunction(() => !document.querySelector('.note-checking'));
  assert.ok(await button('Cancel check').isDisabled());
  await page.keyboard.press('Escape');
  for (
    let i = 0;
    i < 80 && !(await app.evaluate(() => globalThis.aborted));
    i++
  )
    await page.waitForTimeout(50);
  assert.equal(await app.evaluate(() => globalThis.aborted), true);
  await editor.press('End');
  await page.keyboard.insertText(' Again.');
  await waitForChecks(3);
  await page.waitForFunction(() => !document.querySelector('.note-checking'));
  assert.equal(await page.getByText(/Pangram needs API credits/).count(), 0);
  await button('Pangram Settings').click();
  await page.getByText(/Pangram needs API credits/).waitFor();
  await page.keyboard.press('Escape');
  assert.equal(await note.count(), 0);
  assert.equal(await app.evaluate(() => globalThis.calls.length), 3);
  const original = await editor.textContent();
  await page.clock.install();
  await page.reload();
  await editor.filter({ hasText: 'very tired' }).waitFor();
  assert.equal((await waitForChecks(4)).at(-1), original);

  // Only the open draft is sent. The previous draft and the unopened samples
  // stay on this device.
  const samples = await page
    .locator('[data-file]:not([aria-current]) .ellipsis')
    .allTextContents();
  assert.equal(samples.length, 3);
  await button('New document').click();
  const second = 'Another draft. A line to flag.';
  await editor.click();
  await page.keyboard.insertText(second);
  await page.clock.runFor(2500);
  await mark.waitFor();
  await page.clock.runFor(5000);
  await page.waitForTimeout(500);
  const checked = await calls();
  assert.deepEqual(checked.slice(4), [second]);

  // A burst of edits should invalidate the mark immediately but send only
  // the settled text, without taking focus away from the editor.
  await editor.press('ControlOrMeta+a');
  await page.keyboard.insertText(second + ' One.');
  await mark.waitFor({ state: 'detached' });
  await page.clock.runFor(500);
  await page.keyboard.insertText(' Two.');
  await page.clock.runFor(500);
  assert.deepEqual(await calls(), checked);
  await mark.waitFor();
  const edited = second + ' One. Two.';
  const expected = [...checked, edited];
  assert.deepEqual(await calls(), expected);
  assert.ok(await editor.evaluate((el) => el === document.activeElement));

  // Deleting everything leaves nothing to check, so no progress appears
  // during the quiet period either. Restoring the text restores its flag.
  await editor.press('ControlOrMeta+a');
  await page.keyboard.press('Backspace');
  await mark.waitFor({ state: 'detached' });
  assert.equal(await progress.count(), 0);
  await page.clock.runFor(5000);
  assert.equal(await progress.count(), 0);
  assert.deepEqual(await calls(), expected);
  await page.keyboard.insertText(edited);
  await mark.waitFor();
  assert.deepEqual(await calls(), expected);

  // A long document keeps its distant flag during an edit and sends only the
  // paragraphs around the change.
  await button('New document').click();
  await editor.click();
  const long = ['A line to flag.'];
  for (let i = 1; i < 30; i++)
    long.push(('Fox' + i + ' ').repeat(50).trim() + '.');
  await editor.evaluate((el, text) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData('text/plain', text);
    el.dispatchEvent(
      new ClipboardEvent('paste', {
        clipboardData,
        bubbles: true,
        cancelable: true,
      })
    );
  }, long.join('\n\n'));
  await page.clock.runFor(2500);
  await mark.waitFor();
  expected.push(long.join('\n'));
  assert.deepEqual(await calls(), expected);
  await editor.locator('p', { hasText: 'Fox20 ' }).click();
  await page.keyboard.insertText(' Changed. ');
  await progress.waitFor();
  assert.equal(await progress.count(), 1);
  assert.match(await progress.textContent(), /Fox20/);
  assert.equal(await mark.textContent(), 'A line to flag.');
  assert.equal(await note.count(), 1);
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await page.clock.runFor(2500);
  await progress.waitFor({ state: 'detached' });
  const excerpt = (await calls()).at(-1);
  assert.match(excerpt, /Changed\./);
  assert.doesNotMatch(excerpt, /A line to flag|Fox10 /);
  assert.ok(excerpt.trim().split(/\s+/).length < 560);
  assert.equal(await note.count(), 1);
  expected.push(excerpt);
  assert.deepEqual(await calls(), expected);

  // Opening another document checks it. Reloading the renderer must restore
  // its mark without another paid check.
  await page.locator('[data-file]').filter({ hasText: 'very tired' }).click();
  await editor.filter({ hasText: 'very tired' }).waitFor();
  await mark.waitFor();
  assert.deepEqual(await calls(), expected);
  await page.reload();
  await mark.waitFor();
  assert.equal(await editor.textContent(), original);
  assert.deepEqual(await calls(), expected);

  await button('Pangram Settings').click();
  assert.ok(await automatic.isChecked());
  await automatic.uncheck();
  await button('Save changes').click();
  await editor.press('ControlOrMeta+a');
  await page.keyboard.insertText('Paused. A line to flag.');
  await page.clock.runFor(3000);
  assert.equal(await mark.count(), 0);
  assert.deepEqual(await calls(), expected);
  await button('Pangram Settings').click();
  await button('Disconnect Pangram').click();
  await button('Connect Pangram').waitFor();
  assert.deepEqual(await calls(), expected);
  await verifyBackground(app, profile);
  console.log(
    'Pangram sign-in, automatic checks and excerpts, notes, cancellation, credits, edits, document switching, cache, pause and logout passed.'
  );
} finally {
  await app.close();
  await rm(profile, { recursive: true, force: true, maxRetries: 3 });
}
