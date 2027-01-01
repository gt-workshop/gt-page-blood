// Plays one scene in one version of the app and brings back what there was to see.
import { readFileSync } from 'node:fs';
import { capture } from './capture.mjs';
import { Outside } from './outside.mjs';
import { read } from './page/read.mjs';
import { still } from './page/still.mjs';
import { store } from './page/store.mjs';
import { person } from './person.mjs';
import { START, Time, Traffic } from './time.mjs';

const PHONE = {
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
};

/**
 * `side` is `{ name, url }`. Gives a list of captures, each with a name, a picture and its parts as lines of text,
 * and the error that ended the scene early, if any.
 */
export async function play(scene, side, { browser, clipboard }) {
  const origin = new URL(side.url).origin;
  const { media = {}, size = [1280, 800] } = scene;
  const context = await browser.newContext({
    viewport: { width: size[0], height: size[1] },
    ...(scene.phone ? PHONE : {}),
    ...(scene.size && { viewport: { width: size[0], height: size[1] } }),
    deviceScaleFactor: scene.scale ?? 1,
    locale: 'en-US',
    timezoneId: 'America/New_York',
    reducedMotion: media.reducedMotion,
    forcedColors: media.forcedColors,
    colorScheme: media.colorScheme,
    permissions:
      scene.clipboard === false ? [] : ['clipboard-read', 'clipboard-write'],
    ...(scene.userAgent && { userAgent: scene.userAgent }),
  });
  const captures = [];
  /** What happened beside the page: messages, downloads and windows that were opened. */
  const log = [];
  const downloads = [];
  let failure;
  try {
    const traffic = new Traffic(context);
    const outside = new Outside({ sites: scene.sites, origin, traffic });
    await outside.open(context);
    await context.addInitScript(still, { start: START, seed: 1 });
    const page = await context.newPage();
    const devtools = await context.newCDPSession(page);
    await devtools.send('Animation.enable');
    // ./page/still.mjs moves animations on when time passes.
    await devtools.send('Animation.setPlaybackRate', { playbackRate: 0 });
    listen({ page, context, log, downloads, outside });
    const time = new Time(page, traffic);
    await prepare({ page, origin, scene });
    if (scene.media?.media)
      await page.emulateMedia({ media: scene.media.media });

    const actor = person({ page, time, clipboard, outside, log });
    const shoot = async (name = scene.name) => {
      await time.calm();
      captures.push(
        await capture({
          name,
          page,
          devtools,
          outside,
          clipboard,
          log,
          downloads,
          origin,
          read,
        })
      );
    };
    await page.goto(new URL(scene.address ?? '/', origin).href, {
      waitUntil: 'commit',
    });
    await time.pass(scene.opening ?? 1000);
    if (scene.play) await scene.play({ ...actor, capture: shoot });
    else await shoot();
  } catch (error) {
    failure = error;
  } finally {
    await context.close();
  }
  return { captures, failure };
}

/** Puts documents and settings into the browser before the app opens. */
async function prepare({ page, origin, scene }) {
  const { stored } = scene;
  if (!stored && !scene.theme) return;
  const address = `${origin}/nothing-here-yet`;
  const blank = (route) =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html>' });
  await page.route(address, blank);
  await page.goto(address);
  await page.evaluate(store, {
    settings: {
      ...(scene.theme && { theme: scene.theme }),
      ...stored?.settings,
    },
    raw: stored?.raw ?? {},
    documents: stored?.documents ?? [],
    versions: stored?.versions ?? [],
  });
  await page.unroute(address, blank);
}

function listen({ page, context, log, downloads, outside }) {
  page.on('console', (message) => {
    if (['error', 'warning', 'assert'].includes(message.type()))
      log.push(`console ${message.type()}: ${message.text()}`);
  });
  page.on('pageerror', (error) => log.push(`uncaught: ${error.message}`));
  page.on('dialog', async (dialog) => {
    log.push(`asks (${dialog.type()}): ${dialog.message()}`);
    await dialog.accept().catch(() => {});
  });
  page.on('download', (download) =>
    downloads.push(
      (async () => {
        const path = await download.path();
        return [download.suggestedFilename(), readFileSync(path, 'utf8')];
      })()
    )
  );
  context.on('page', (opened) => {
    opened.once('request', (request) => {
      log.push(`opens a window: ${request.url()}`);
      outside.asked = outside.asked.filter(
        (line) => !line.includes(request.url())
      );
    });
    void opened
      .waitForEvent('request', { timeout: 5000 })
      .catch(() => {})
      .then(() => opened.close())
      .catch(() => {});
  });
}
