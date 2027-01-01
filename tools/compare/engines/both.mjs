// Goes for a walk in both versions side by side, in the engine of Safari or Firefox. The scenes of ../play.mjs need what only
// Chrome has, such as a clock that stands still. Here time goes by as it does for people, so what counts is where both
// versions end up after each step.
import { readFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { entry, withoutChance } from '../capture.mjs';
import { compare } from '../difference.mjs';
import { noise } from '../noise.mjs';
import { read } from '../page/read.mjs';
import { store } from '../page/store.mjs';
import { bringWholeFonts } from './fonts.mjs';
import { hands } from './hands.mjs';

/** How long the slower one may take after a step to show the same, in milliseconds. A busy computer takes its time. */
const PATIENCE = 5000;
const PAUSE = 150;

/** Opens a version, with what the browser has kept from the time before. */
async function open(browser, url, { size, stored, device }) {
  const { origin } = new URL(url);
  const context = await browser.newContext({
    ...device?.options,
    viewport: { width: size[0], height: size[1] },
    locale: 'en-US',
    timezoneId: 'America/New_York',
  });
  context.setDefaultTimeout(30_000);
  // Nothing leaves this computer.
  await context.route(
    (address) => address.origin !== origin,
    (route) => route.abort()
  );
  await bringWholeFonts(context);
  await device?.prepare(context);
  await context.addInitScript(hands);
  const page = await context.newPage();
  const version = { page, context, origin, device, messages: [], files: [] };
  listen(version);
  const before = `${origin}/nothing-here-yet`;
  await page.route(before, (route) =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html>' })
  );
  await page.goto(before);
  await page.evaluate(store, { raw: {}, session: {}, rules: [], ...stored });
  await page.goto(url);
  return version;
}

/**
 * Something got another size twice in one frame, which does no harm. Only Safari's engine tells a tool about it, so the scenes
 * in Chrome don't compare it either.
 */
const HARMLESS = /^ResizeObserver loop/;

function listen({ page, context, messages, files }) {
  page.on('pageerror', ({ message }) => {
    if (!HARMLESS.test(message)) messages.push(`uncaught: ${message}`);
  });
  page.on('console', (message) => {
    if (message.type() === 'error') messages.push(`error: ${message.text()}`);
  });
  page.on('dialog', async (dialog) => {
    messages.push(`asks (${dialog.type()}): ${dialog.message()}`);
    await dialog.accept().catch(() => {});
  });
  page.on('download', async (download) => {
    const text = readFileSync(await download.path(), 'utf8');
    files.push(download.suggestedFilename(), ...text.split('\n'));
  });
  context.on('page', async (opened) => {
    if (opened !== page) await opened.close();
  });
}

/** What a version shows and keeps, unless it's on its way to something else. */
async function look({ page, origin, device, messages, files }, started) {
  const isOnItsWay = () =>
    !document.querySelector('.ProseMirror') || window.__hands.isMoving();
  try {
    if (await page.evaluate(isOnItsWay)) return undefined;
    const seen = await page.evaluate(read, { noise });
    const { focus, pointed, title, address, stored } = seen;
    const parts = {
      page: seen.page,
      focus: [focus],
      pointed: device ? [pointed] : [],
      selection: seen.selection,
      title: [title],
      address: [address],
      // The two don't save in the same millisecond.
      stored: stored
        .flatMap(([key, value]) => entry(key, value))
        .map((line) =>
          line.replaceAll(/\b\d{13}\b/g, (moment) =>
            moment < started ? moment : '(now)'
          )
        ),
      messages: [...messages],
      files: [...files],
    };
    return withoutChance(parts, origin);
  } catch {
    // A page that is loading can't say anything.
    return undefined;
  }
}

/**
 * Waits until nothing changes any more and both show the same, or until they have had enough time for that. A version that
 * still moves then, or is somewhere else, has one of the `failures`.
 */
async function rest(both, started) {
  const end = performance.now() + PATIENCE;
  let last;
  for (;;) {
    await sleep(PAUSE);
    const isLate = performance.now() > end;
    const parts = await Promise.all(both.map((one) => look(one, started)));
    const now = parts.every(Boolean) ? JSON.stringify(parts) : undefined;
    if (now && (now === last || isLate)) {
      const pictures = await photograph(both);
      const captures = parts.map((one, i) => ({
        parts: one,
        picture: pictures[i],
      }));
      const difference = compare(...captures);
      if (!difference || isLate) return { captures, difference };
    } else if (performance.now() > end + 2 * PATIENCE) {
      const failures = parts.map((one) =>
        one ? undefined : new Error('It never came to rest')
      );
      return { failures };
    }
    last = now;
  }
}

const photograph = (both) =>
  Promise.all(both.map(({ page }) => page.screenshot()));

const isStopped = ({ failure }) => failure !== undefined;

/**
 * Takes the steps of a walk until the two versions differ. Each has a `browser` of its own, because all pages of one share
 * its clipboard. Gives what each has shown in `captures`, and at which moment they differ and how, with their `pictures`
 * then. A version that couldn't go on has a `failure`, and `doing` says at which step.
 */
export async function walkBoth(sides, walk) {
  const started = Date.now();
  const plays = sides.map(() => ({ captures: [] }));
  const both = await Promise.all(
    sides.map(({ browser, url }) => open(browser, url, walk))
  );
  /** Lets each of them do something, and says what it was. */
  const act = (step) =>
    Promise.all(
      both.map(({ page }, i) =>
        step.act(page).catch((error) => {
          plays[i].failure = error;
        })
      )
    );
  try {
    for (const step of [{ act: async () => 'at first' }, ...walk.steps]) {
      const at = plays[0].captures.length;
      const names = await act(step);
      const now = plays.some(isStopped) ? undefined : await rest(both, started);
      for (const [i, failure] of (now?.failures ?? []).entries())
        plays[i].failure = failure;
      if (plays.some(isStopped)) {
        const doing = names.find(Boolean);
        return { both: plays, at, doing, pictures: await photograph(both) };
      }
      for (const [i, capture] of now.captures.entries())
        plays[i].captures.push({ name: names[i], ...capture });
      const pictures = now.captures.map(({ picture }) => picture);
      if (now.difference)
        return { both: plays, at, difference: now.difference, pictures };
    }
    return { both: plays };
  } finally {
    await Promise.all(both.map(({ context }) => context.close()));
  }
}
