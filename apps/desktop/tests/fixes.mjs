import assert from 'node:assert/strict';
import { fixLimits } from '../../page/src/editor/fixLimits.ts';

const sentence =
  'When the village council met on Friday to discuss the construction of a new bridge over the river that divides the village into two separate neighborhoods, the members decided to ask the county for additional funding before construction could begin.';
const replacement =
  'On Friday, the village council discussed a new bridge. It would span the river between two neighborhoods. The council will ask the county for more money before work starts.';
const draft = replacement.replace('discussed', 'really discussed');
const passive = replacement.replace(
  'the village council discussed a new bridge',
  'a new bridge was discussed by the village council'
);

// Use the normal grader and editor in the disposable desktop profile. Mock
// only the private account transport, before the first connection check.
export async function checkFixes(page) {
  await page.clock.install();
  await page.addInitScript(
    ({ proposal, revision, rewrite }) => {
      const send = window.fetch;
      const account = JSON.parse(sessionStorage.getItem('mock-account')) ?? {
        connected: false,
        enabled: false,
        pending: false,
        model: '',
      };
      const calls = (window.fixRequests = []);
      const checks = (window.accountChecks = []);
      const actions = (window.accountActions = []);
      window.modelRequests = 0;
      window.cacheHits = [];
      window.fetch = async (url, options) => {
        if (url !== '/chatgpt') return send(url, options);
        const request = JSON.parse(options.body);
        // Simulate desktop storage across reloads of this test window only.
        const cacheKey = ({ type, text, before, after }) =>
          JSON.stringify([
            'mock-fix',
            account.model,
            request.config,
            type,
            text,
            before,
            after,
          ]);
        switch (request.action) {
          case 'status':
            checks.push(request);
            if (request.startup && !account.enabled)
              return Response.json({ ...account, deferred: true });
            if (!account.connected && checks.length === 2)
              return Response.json(
                { error: 'Secure storage is locked.' },
                { status: 502 }
              );
            if (account.pending && window.chatGPTAuthorized) {
              account.pending = false;
              account.connected = true;
              account.email = 'writer@example.org';
            }
            return Response.json(account);
          case 'stop':
            return Response.json(account);
          case 'logout':
            actions.push(request);
            account.connected = false;
            account.enabled = false;
            account.savedEmail = account.email;
            delete account.email;
            sessionStorage.setItem('mock-account', JSON.stringify(account));
            return Response.json(account);
          case 'cancel':
          case 'login':
            actions.push(request);
            account.pending = request.action === 'login';
            return Response.json(account);
          case 'models':
            window.modelRequests++;
            await window.holdModels?.promise;
            return Response.json({
              defaultModel: 'gpt-6.2-sol',
              models: [
                'GPT-6.3-Astra',
                'GPT-6.2-Astra',
                'GPT-6.2-Sol',
                'GPT-6.1-Terra',
                'GPT-6.1-Sol',
                'GPT-6-Astra',
                'GPT-6-Sol',
                'GPT-6-Luna',
                'GPT-5.6-Sol',
                'GPT-5.6-Terra',
                'GPT-5.6-Luna',
              ].map((name) => ({ id: name.toLowerCase(), name })),
            });
          case 'settings':
            actions.push(request);
            account.model = request.model;
            account.enabled = request.enabled;
            sessionStorage.setItem('mock-account', JSON.stringify(account));
            return Response.json(account);
          case 'cachedFixes': {
            const fixes = [];
            for (const issue of request.issues) {
              const saved = sessionStorage.getItem(cacheKey(issue));
              if (!saved) continue;
              window.cacheHits.push(issue.text);
              fixes.push({ id: issue.id, ...JSON.parse(saved) });
            }
            return Response.json({ fixes });
          }
          case 'fixes': {
            const { issues } = request;
            calls.push(issues);
            if (issues[0].review) {
              // Hold each review until the test has verified the grader's
              // feedback and that the proposal is still private.
              await new Promise((resolve) => {
                window.finishReview = () => {
                  delete window.finishReview;
                  resolve();
                };
              });
              return Response.json({
                fixes: issues.map((issue) => {
                  const { id, review } = issue;
                  if (review.problems.length)
                    return {
                      id,
                      approved: false,
                      replacement:
                        review.replacement === proposal ? revision : rewrite,
                    };
                  const fix = {
                    approved: true,
                    original: review.original,
                    replacement: review.replacement,
                  };
                  sessionStorage.setItem(cacheKey(issue), JSON.stringify(fix));
                  return { id, ...fix };
                }),
              });
            }
            if (calls.length === 2)
              return Response.json(
                { error: 'ChatGPT is temporarily unavailable.' },
                { status: 503 }
              );
            // Hold the retry until its drafting row has rendered.
            if (calls.length === 3)
              await new Promise((resolve) => {
                window.finishDraft = resolve;
              });
            // Simulate a late response even when the editor cancels the request.
            const late = calls.length === 1;
            if (late)
              await new Promise((resolve) => {
                window.finishOldFix = resolve;
              });
            return Response.json({
              fixes: issues.map(({ id, before, text, after }) => {
                if (text === 'really') return { id, replacement: '' };
                if (text === 'was really hurt' || text === 'was hurt')
                  return {
                    id,
                    original: before + text + after,
                    replacement:
                      text === 'was hurt'
                        ? 'The resolution hurt me.'
                        : 'The resolution really hurt me.',
                  };
                if (text === 'was written')
                  return {
                    id,
                    original: 'The letter was written by Sam.',
                    replacement: 'Sam wrote the letter.',
                  };
                return {
                  id,
                  replacement: late ? 'Obsolete suggestion.' : proposal,
                };
              }),
            });
          }
          default:
            throw new Error('Unexpected ChatGPT request');
        }
      };
    },
    { proposal: draft, revision: passive, rewrite: replacement }
  );
  await page.goto('gtpage://app/');
  const editor = page.locator('.ProseMirror');
  const button = (name) => page.getByRole('button', { name, exact: true });
  await editor.waitFor();
  if (!(await page.locator('.library').count()))
    await page.locator('.library-toggle').click();
  await button('New document').click();
  const checks = () => page.evaluate(() => window.accountChecks);
  const startup = { action: 'status', startup: true };
  assert.deepEqual(await checks(), [startup]);
  await button('Connect ChatGPT').press('Enter');
  await page
    .getByRole('alert')
    .filter({ hasText: 'Secure storage is locked.' })
    .waitFor();
  const actions = () => page.evaluate(() => window.accountActions);
  const dialog = page.getByRole('dialog');
  const cancel = page.locator('.library').getByRole('button', {
    name: 'Cancel ChatGPT sign-in',
  });
  const automatic = page.getByRole('switch', {
    name: 'Suggest fixes automatically',
  });
  assert.equal(await dialog.count(), 0);
  assert.deepEqual(await actions(), []);
  assert.ok(
    await button('Connect ChatGPT').evaluate(
      (el) => el === document.activeElement
    )
  );
  await page.keyboard.press('Enter');
  await cancel.waitFor();
  assert.equal(await dialog.count(), 0);
  assert.deepEqual(await checks(), [
    startup,
    { action: 'status' },
    { action: 'status' },
  ]);
  assert.deepEqual(await actions(), [{ action: 'login' }]);
  await cancel.press('Enter');
  await cancel.waitFor({ state: 'detached' });
  assert.equal(await dialog.count(), 0);
  await button('Connect ChatGPT').click();
  await cancel.waitFor();
  // Hiding the Library must not interrupt sign-in or skip setup.
  await button('Toggle library').click();
  await page.locator('.library').waitFor({ state: 'detached' });
  await page.clock.runFor(1100);
  assert.equal(await dialog.count(), 0);
  await page.evaluate(() => {
    window.chatGPTAuthorized = true;
  });
  await page.clock.runFor(1100);
  await dialog.getByText('writer@example.org').waitFor();
  assert.ok(await automatic.isChecked());
  assert.deepEqual(await actions(), [
    { action: 'login' },
    { action: 'cancel' },
    { action: 'login' },
  ]);
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'detached' });
  await button('Toggle library').click();
  const settings = button('ChatGPT Settings');
  await settings.waitFor();
  assert.equal(await button('Connect ChatGPT').count(), 0);
  assert.equal(await dialog.count(), 0);
  assert.deepEqual(await actions(), [
    { action: 'login' },
    { action: 'cancel' },
    { action: 'login' },
    { action: 'settings', enabled: true, model: '' },
  ]);
  assert.deepEqual(await page.evaluate(() => window.fixRequests), []);
  assert.equal(await settings.count(), 1);
  assert.equal(await button('Connect ChatGPT').count(), 0);
  assert.equal(await button('Customize with ChatGPT').count(), 0);
  const model = (name) => dialog.getByRole('radio', { name });
  const alternate = model('GPT-6-Luna');
  await page.evaluate(() => {
    window.holdModels = Promise.withResolvers();
  });
  const trigger = await settings.elementHandle();
  const idleSettings = await trigger.innerHTML();
  await settings.click();
  await page.waitForFunction(() => window.modelRequests === 1);
  assert.equal(await settings.getAttribute('aria-busy'), 'true');
  assert.equal(await settings.textContent(), 'ChatGPT Settings');
  const spinner = settings.locator('svg');
  assert.equal(await spinner.getAttribute('aria-hidden'), 'true');
  assert.equal(await spinner.getAttribute('width'), '14');
  assert.match(await spinner.getAttribute('class'), /lucide-loader-circle/);
  assert.equal(await page.locator('output.warning').count(), 0);
  assert.equal(await dialog.count(), 0);
  await settings.press('Enter');
  assert.equal(await page.evaluate(() => window.modelRequests), 1);
  await page.evaluate(() => window.holdModels.resolve());
  await dialog.getByRole('heading', { name: 'ChatGPT Settings' }).waitFor();
  assert.notEqual(await trigger.getAttribute('aria-busy'), 'true');
  assert.equal(await trigger.innerHTML(), idleSettings);
  const preferred = model('Automatic · GPT-6.2-Sol');
  assert.ok(await preferred.isChecked());
  assert.equal(await preferred.inputValue(), '');
  assert.equal(await dialog.getByRole('radio').count(), 4);
  assert.equal(await model('GPT-6.3-Astra').count(), 1);
  assert.equal(await model('GPT-6.1-Terra').count(), 1);
  assert.equal(await model('GPT-6.2-Sol').count(), 1);
  assert.equal(await dialog.getByRole('searchbox').count(), 0);
  await alternate.check();
  await button('Save changes').click();
  await editor.click();
  await page.keyboard.insertText(sentence.replace('Friday', 'Thursday'));
  const quote = page.locator('.note-quote');
  await quote.filter({ hasText: 'Thursday' }).waitFor();
  await page.clock.runFor(2100);
  await page.waitForFunction(() => window.fixRequests.length === 1);
  const fix = page.locator('.note .note-fix');
  const shimmer = fix.locator('.loading-shimmer');
  await shimmer.waitFor();
  assert.equal(await shimmer.textContent(), 'Drafting a fix');
  const motion = () =>
    shimmer.evaluate((el) => getComputedStyle(el).animationName);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  assert.equal(await motion(), 'loading-shimmer');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  assert.equal(await motion(), 'none');
  await page.emulateMedia({ reducedMotion: null });
  await editor.press('ControlOrMeta+a');
  await page.keyboard.insertText(sentence);
  await quote.filter({ hasText: 'Friday' }).waitFor();
  await page.evaluate(() => window.finishOldFix());
  await page.clock.runFor(15_100);
  await fix
    .filter({ hasText: 'ChatGPT is temporarily unavailable.' })
    .waitFor();
  await button('Try again').click();
  await page.waitForFunction(() => !!window.finishDraft);
  const drafting = await shimmer.elementHandle();
  assert.equal(await drafting.textContent(), 'Drafting a fix');
  const cardHeight = () =>
    drafting.evaluate((el) => el.closest('.note').offsetHeight);
  const height = await cardHeight();
  await page.evaluate(() => window.finishDraft());
  async function review(expected, problems, original) {
    await page.waitForFunction(() => !!window.finishReview);
    const pending = await page.evaluate(
      () => window.fixRequests.at(-1)[0].review
    );
    assert.equal(pending.replacement, expected);
    assert.deepEqual(pending.problems, problems);
    if (original) assert.equal(pending.original, original);
    assert.equal(await button('Apply').count(), 0);
    const loading = page
      .locator('output.note-fix')
      .filter({ hasText: 'Checking the rewrite' });
    await loading.waitFor();
    assert.equal(await shimmer.textContent(), 'Checking the rewrite');
    if (!original) {
      // Even a brief unmount during local grading replaces the animated node.
      assert.ok(await shimmer.evaluate((el, prior) => el === prior, drafting));
      assert.equal(await cardHeight(), height);
    }
    assert.equal(
      await loading.locator('.fix-loading svg[aria-hidden="true"]').count(),
      1
    );
    const note = await fix.textContent();
    for (const candidate of [draft, passive, expected])
      assert.ok(!note.includes(candidate));
    await page.evaluate(() => window.finishReview());
  }
  await review(draft, ['english.intensifier']);
  await review(passive, ['english.passive']);
  await review(replacement, []);
  await fix.filter({ hasText: replacement }).waitFor();
  const calls = await page.evaluate(() => window.fixRequests);
  assert.deepEqual(
    calls
      .filter(([item]) => !item.review)
      .map((list) => list.map((item) => item.text)),
    [[sentence.replace('Friday', 'Thursday')], [sentence], [sentence]]
  );
  const apply = fix.and(button('Apply'));
  await apply.waitFor();
  const dismiss = button('Dismiss comment');
  const adjacent = page.locator(
    '.note-select + button[aria-label="Dismiss comment"]'
  );
  assert.equal(
    await apply.and(page.locator('.note-select + button + .note-fix')).count(),
    1
  );
  assert.equal(await dismiss.and(adjacent).count(), 1);
  assert.doesNotMatch(await fix.textContent(), /Obsolete|Using ChatGPT plan/);
  assert.equal(await apply.locator('button').count(), 0);
  const heading = apply.locator('.fix-heading');
  assert.equal(await heading.locator('strong').textContent(), 'Suggested fix');
  assert.equal(await heading.locator('svg[aria-hidden="true"]').count(), 1);
  const label = heading.locator('span.fix-apply');
  assert.equal(await label.textContent(), 'Apply');
  assert.equal(
    await label.evaluate((el) => getComputedStyle(el).textDecorationLine),
    'underline'
  );
  assert.equal(await editor.textContent(), sentence);
  // The comment and its highlight leave with the edit, before any timer or
  // paint could show them beside the new text.
  assert.deepEqual(
    await apply.locator('.fix-replacement').evaluate(async (el) => {
      el.click();
      await Promise.resolve();
      return [
        document.querySelector('.ProseMirror').textContent,
        document.querySelectorAll('.note, .gt-issue').length,
      ];
    }),
    [replacement, 0]
  );
  assert.equal(await editor.textContent(), replacement);
  await editor.press('ControlOrMeta+z');
  await quote.filter({ hasText: 'Friday' }).waitFor();
  assert.equal(await editor.textContent(), sentence);

  // After either overlapping fix, the other needs a fresh review in context.
  const note = page.locator('.note');
  const original = 'I was really hurt by the resolution.';
  async function approveSentence(text, count) {
    await page.waitForFunction(() => !!window.finishReview);
    const pending = await page.evaluate(() => window.fixRequests.at(-1));
    assert.equal(pending.length, count);
    for (const issue of pending) {
      assert.equal(issue.before + issue.text + issue.after, text);
      assert.deepEqual(issue.review.problems, []);
    }
    assert.equal(await apply.count(), 0);
    await page.evaluate(() => window.finishReview());
  }
  for (const [first, edited] of [
    ['Passive voice', 'The resolution really hurt me.'],
    ['Intensifiers', 'I was hurt by the resolution.'],
  ]) {
    await editor.press('ControlOrMeta+a');
    await page.keyboard.insertText(original);
    await quote.filter({ hasText: 'was really hurt' }).waitFor();
    await page.clock.runFor(15_100);
    // The second pass starts from the two cached approvals.
    if (first === 'Passive voice') await approveSentence(original, 2);
    await apply.nth(1).waitFor();
    await note
      .filter({ hasText: first })
      .getByRole('button', { name: 'Apply' })
      .click();
    await note.nth(1).waitFor({ state: 'detached' });
    assert.equal(await editor.textContent(), edited);
    assert.equal(await apply.count(), 0);
    await page.clock.runFor(15_100);
    await approveSentence(edited, 1);
    await apply.click();
    await note.waitFor({ state: 'detached' });
    assert.equal(await editor.textContent(), 'The resolution hurt me.');
  }

  // A large paste still gets local comments, but only the chosen one should
  // spend plan usage. Leave exactly the manual threshold after applying it.
  const remaining = fixLimits.manualAtIssues;
  const groups = Array.from(
    { length: remaining + 1 },
    (_, i) => `Group ${i + 1} really left.`
  );
  const baseline = await page.evaluate(() => window.fixRequests.length);
  await editor.press('ControlOrMeta+a');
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
  }, groups.join(' '));
  const manual = button('Suggest fix');
  await manual.nth(remaining).waitFor();
  await page.clock.runFor(15_100);
  assert.equal(await manual.count(), groups.length);
  assert.equal(await page.evaluate(() => window.fixRequests.length), baseline);
  await manual.nth(2).press('Enter');
  await approveSentence(groups[2], 1);
  await apply.waitFor();
  assert.equal(await manual.count(), remaining);
  await apply.click();
  await note.nth(remaining).waitFor({ state: 'detached' });
  await page.clock.runFor(15_100);
  assert.equal(
    await editor.textContent(),
    groups.join(' ').replace(groups[2], 'Group 3 left.')
  );
  assert.equal(await manual.count(), remaining);
  const requested = await page.evaluate(
    (index) => window.fixRequests.slice(index),
    baseline
  );
  assert.deepEqual(
    requested.map((batch) =>
      batch.map(({ before, text, after, review }) => [
        before + text + after,
        !!review,
      ])
    ),
    [[[groups[2], false]], [[groups[2], true]]]
  );

  await editor.press('ControlOrMeta+a');
  await page.keyboard.insertText('The letter was written by Sam.');
  await quote.filter({ hasText: 'was written' }).waitFor();
  await page.clock.runFor(15_100);
  await review('Sam wrote the letter.', [], 'The letter was written by Sam.');
  await fix
    .filter({ hasText: 'Replace “The letter was written by Sam.” with' })
    .waitFor();
  // Give both fragments enough room to distinguish wrapping from a forced break.
  const inline = await apply.evaluate((el) => {
    const before = el.querySelector('.fix-status');
    const after = el.querySelector('.fix-replacement');
    const width = el.style.width;
    el.style.width = 'max-content';
    const sameLine =
      before.getBoundingClientRect().top === after.getBoundingClientRect().top;
    el.style.width = width;
    return { sameLine, text: before.parentElement.textContent };
  });
  assert.deepEqual(inline, {
    sameLine: true,
    text: 'Replace “The letter was written by Sam.” with Sam wrote the letter.',
  });
  // The inset divider should not leave an inactive gutter below it.
  const bounds = await note.boundingBox();
  await note.click({ position: { x: 5, y: bounds.height - 10 } });
  await note.waitFor({ state: 'detached' });
  assert.equal(await editor.textContent(), 'Sam wrote the letter.');
  await editor.press('ControlOrMeta+z');
  await quote.filter({ hasText: 'was written' }).waitFor();
  await page.clock.runFor(15_100);
  await apply.waitFor();

  // Reload clears the renderer's in-memory approvals. The same signed-in
  // account should get the saved edit without another model or fixes request.
  await page.reload();
  await quote.filter({ hasText: 'was written' }).waitFor();
  await page.clock.runFor(15_100);
  await apply.filter({ hasText: 'Sam wrote the letter.' }).waitFor();
  assert.ok(
    await page.evaluate(() => window.cacheHits.includes('was written'))
  );
  assert.deepEqual(await page.evaluate(() => window.fixRequests), []);
  assert.equal(await page.evaluate(() => window.modelRequests), 0);
  assert.equal(await editor.textContent(), 'The letter was written by Sam.');
  await apply.press('Enter');
  await page.locator('.note').waitFor({ state: 'detached' });
  assert.equal(await editor.textContent(), 'Sam wrote the letter.');

  // Identical comments share a potential request, but dismissal is per occurrence.
  const repeated = 'We really left. We really left.';
  const countBeforeDismiss = await page.evaluate(
    () => window.fixRequests.length
  );
  await editor.press('ControlOrMeta+a');
  await page.keyboard.insertText(repeated);
  const marks = editor.locator('.gt-issue');
  await dismiss.nth(1).waitFor();
  assert.equal(await marks.count(), 2);
  assert.equal(await dismiss.and(adjacent).count(), 2);
  await dismiss.first().click();
  await dismiss.nth(1).waitFor({ state: 'detached' });
  assert.equal(await dismiss.count(), 1);
  assert.equal(await marks.count(), 1);
  assert.equal(
    await marks.evaluate((el) => {
      const range = document.createRange();
      range.selectNodeContents(el.closest('.ProseMirror'));
      range.setEndBefore(el);
      return range.toString();
    }),
    'We really left. We '
  );
  assert.equal(await editor.textContent(), repeated);
  // Dismissing returns focus to the caret after the inserted paragraph.
  const more = ' Our friends stayed.';
  await page.keyboard.insertText(more);
  assert.equal(await editor.textContent(), repeated + more);
  await page.clock.runFor(250);
  await page.locator('.note-select').click();
  await dismiss.press('Enter');
  await note.waitFor({ state: 'detached' });
  assert.equal(
    await page.evaluate(() => window.getSelection().isCollapsed),
    true
  );
  await page.clock.runFor(15_100);
  assert.equal(await marks.count(), 0);
  assert.equal(await editor.textContent(), repeated + more);
  assert.equal(
    await page.evaluate(() => window.fixRequests.length),
    countBeforeDismiss
  );

  await settings.click();
  assert.ok(await alternate.isChecked());
  await automatic.uncheck();
  await button('Save changes').click();
  await page.locator('dialog').waitFor({ state: 'detached' });
  await fix.waitFor({ state: 'detached' });
  const count = await page.evaluate(() => window.fixRequests.length);
  await editor.click();
  await editor.press('ControlOrMeta+a');
  await page.keyboard.insertText('We read a very long letter.');
  await quote.filter({ hasText: 'very' }).waitFor();
  await page.clock.runFor(15_100);
  assert.equal(await page.evaluate(() => window.fixRequests.length), count);
  assert.equal(await fix.count(), 0);

  // A paused profile loads account details only when ChatGPT Settings opens.
  await page.reload();
  await editor.waitFor();
  if (!(await page.locator('.library').count()))
    await page.locator('.library-toggle').click();
  await settings.waitFor();
  assert.deepEqual(await checks(), [startup]);
  await settings.press('Enter');
  await automatic.waitFor();
  assert.equal(await automatic.isChecked(), false);
  assert.deepEqual(await checks(), [startup, { action: 'status' }]);
  assert.deepEqual(await page.evaluate(() => window.fixRequests), []);
  await page.keyboard.press('Escape');
  await page.locator('dialog').waitFor({ state: 'detached' });
  assert.ok(await settings.evaluate((el) => el === document.activeElement));
  await settings.press('Enter');
  await button('Disconnect ChatGPT').click();
  await button('Connect ChatGPT').waitFor();
  assert.equal(await settings.count(), 0);
  assert.deepEqual((await actions()).at(-1), { action: 'logout' });
}
