// Plays one scene in one version of the app and brings back what there was to see.
import { readFileSync } from 'node:fs';
import { openAccounts } from './app/accounts.mjs';
import { COMPANION, isForHost } from './app/computer.mjs';
import { capture } from './capture.mjs';
import { NOTHING } from './clipboard.mjs';
import { get } from './get.mjs';
import { configure, unset } from './google.mjs';
import { addInstallers } from './installers.mjs';
import { isFrom, Outside } from './outside.mjs';
import { bridge } from './page/app.mjs';
import { computer } from './page/computer.mjs';
import { keyboard } from './page/keyboard.mjs';
import { read } from './page/read.mjs';
import { still } from './page/still.mjs';
import { store } from './page/store.mjs';
import { person } from './person.mjs';
import { SYSTEMS } from './systems.mjs';
import { START, Time, Traffic } from './time.mjs';

const TOUCH = { isMobile: true, hasTouch: true };
/** How many pixels a device has to a point. With only one, letters get colored edges, which no phone shows. */
const FINE = 2;
/** The size of a phone. */
const PHONE = [390, 844];

/** The settings of somebody who wants no suggestions at all. */
const UNCHECKED = {
  target: { hard: 10, veryHard: 14 },
  disabled: [
    'difficulty.hard',
    'difficulty.veryHard',
    'english.adverb',
    'english.passive',
    'english.complex',
    'english.qualifier',
    'english.intensifier',
    'english.filler',
    'english.weakVerbUse',
    'english.hiddenAction',
    'english.negativeOrIndirect',
  ],
};

/**
 * `side` is `{ name, url, computer }`, where `computer` makes what is around the app in scenes that play it. `without` is
 * a selector for parts that are left out. If `unchecked`, all writing checks are off, unless the scene has settings of
 * its own. Gives a list of captures, each with a name, a picture and its parts as lines of text, and the error that
 * ended the scene early, if any.
 */
export async function play(
  scene,
  side,
  { browser, clipboard, without: left, unchecked }
) {
  const without = [left, scene.without].filter(Boolean).join(', ') || undefined;
  const origin = new URL(side.url).origin;
  const { media = {}, device } = scene;
  const size =
    device?.size ?? scene.size ?? (scene.phone ? PHONE : [1280, 800]);
  const system =
    SYSTEMS[device?.system ?? scene.system ?? (scene.phone ? 'iphone' : 'mac')];
  const captures = [];
  /** What happened beside the page: messages, downloads and windows that were opened. */
  const log = [];
  const downloads = [];
  const contexts = [];
  let app;
  let failure;

  /** Makes a page whose clock stands still, with a made-up world outside. `world` is what ./outside.mjs needs. */
  async function make({ start = START, ...world }) {
    const context = await browser.newContext({
      viewport: { width: size[0], height: size[1] },
      ...((device || scene.phone) && TOUCH),
      deviceScaleFactor: scene.scale ?? (device ? FINE : 1),
      locale: 'en-US',
      timezoneId: 'America/New_York',
      reducedMotion: media.reducedMotion,
      forcedColors: media.forcedColors,
      colorScheme: media.colorScheme,
      permissions: ['clipboard-read', 'clipboard-write'],
      userAgent: system.userAgent,
    });
    contexts.push(context);
    const page = await context.newPage();
    const devtools = await context.newCDPSession(page);
    const traffic = new Traffic(page, devtools);
    await traffic.start();
    const outside = new Outside({ page, traffic, ...world });
    const { endless } = scene;
    await context.addInitScript(still, { start, seed: 1, without, endless });
    if (device) {
      await context.addInitScript(keyboard);
      // What a scene looks for by itself may not be there on a small screen.
      context.setDefaultTimeout(5000);
    }
    await devtools.send('Emulation.setUserAgentOverride', system);
    await devtools.send('Animation.enable');
    // ./page/still.mjs moves animations on when time passes.
    await devtools.send('Animation.setPlaybackRate', { playbackRate: 0 });
    const own = scene.app && world.origin;
    listen({ page, context, log, downloads, own });
    return {
      context,
      page,
      devtools,
      outside,
      time: new Time(page, traffic),
    };
  }

  /** What a scene can do with a page. */
  function actor({ page, devtools, outside, time }, address) {
    const hasFinger = Boolean(device);
    const steps = person({
      page,
      devtools,
      time,
      clipboard,
      outside,
      log,
      isApple: /^(Mac|iP)/.test(system.platform),
      hasFinger,
      isComposing: device?.system === 'android',
    });
    return {
      ...steps,
      async capture(name = scene.name) {
        await steps.calm();
        captures.push(
          await capture({
            name,
            page,
            devtools,
            outside,
            clipboard,
            log,
            downloads,
            origin: address,
            read,
            without,
            hasFinger,
          })
        );
      },
    };
  }

  try {
    // The scene before this one may have left something.
    await clipboard.write({ text: NOTHING });
    const { accounts, sites, surround } = openAccounts(scene);
    app = await make({
      sites,
      origin,
      configure: changeFor(scene),
    });
    const { context, page, devtools, outside, time } = app;
    const host =
      scene.app &&
      surround((given) => side.computer({ time, outside, log, ...given }));
    time.host = host;
    for (const address of scene.holds ?? []) outside.hold(address);
    if (scene.isCutOff || scene.holds?.includes('later scripts'))
      outside.first = await get(origin).then((page) => page.text());
    outside.isCutOff = Boolean(scene.isCutOff);
    outside.lacks = scene.lacks;
    await outside.open(context, host);
    if (scene.installers) await addInstallers(context, origin);
    if (host) {
      await context.addInitScript(bridge, scene.app);
      await context.addInitScript(computer);
      page.on('framenavigated', (frame) => {
        const isApp = frame.url().startsWith(origin);
        if (frame === page.mainFrame() && isApp) host.disconnect();
      });
    }
    if (scene.clipboard === false) {
      const { targetInfo } = await devtools.send('Target.getTargetInfo');
      for (const name of ['clipboard-read', 'clipboard-write'])
        await devtools.send('Browser.setPermission', {
          permission: { name },
          setting: 'denied',
          origin,
          browserContextId: targetInfo.browserContextId,
        });
    }
    await prepare({ page, devtools, origin, scene, unchecked, host });
    if (scene.media?.media)
      await page.emulateMedia({ media: scene.media.media });

    /**
     * Opens an address in the browser beside the app, and plays there. Time stands still in the app until the person
     * is back.
     */
    async function visit(address, act = (tab) => tab.capture()) {
      const tab = await make({ start: time.now, beside: outside });
      await tab.outside.open(tab.context);
      await tab.page.goto(address, { waitUntil: 'commit' });
      await tab.time.pass(1000);
      const there = actor(tab, COMPANION);
      await act(there);
      await there.leave();
      await tab.context.close();
      await time.pass(1000);
    }

    // An address may be written in a way that `new URL` would tidy up.
    const answer = await page.goto(origin + (scene.address ?? '/'), {
      waitUntil: 'commit',
    });
    if (answer?.status() >= 500)
      throw new Error(`${origin} answered with status ${answer.status()}`);
    await time.pass(scene.opening ?? 1000);
    const one = actor(app, origin);
    if (scene.play)
      await scene.play({
        ...one,
        visit,
        ...accounts,
        host,
      });
    else await one.capture();
  } catch (error) {
    const picture = await app?.page
      .screenshot({ timeout: 2000 })
      .catch(() => {});
    failure = { message: error.message, picture };
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
  }
  return { captures, failure };
}

/**
 * What changes the scripts on their way, so that Google knows both versions or neither. Scenes of the app have their
 * settings from the build.
 */
function changeFor({ app, google }) {
  if (app) return google === false && unset;
  return google ? configure : unset;
}

/** Puts documents and settings into the browser before the app opens. */
async function prepare({ page, devtools, origin, scene, unchecked, host }) {
  const { stored: given } = scene;
  // What takes a while to make is only made when its scene is played.
  const stored = typeof given === 'function' ? await given() : given;
  const own = host?.settings;
  if (!stored && !scene.theme && !unchecked && !own) return;
  const address = `${origin}/nothing-here-yet`;
  const blank = (route) =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html>' });
  const limit = (quotaSize) =>
    devtools.send('Storage.overrideQuotaForOrigin', { origin, quotaSize });
  if (stored?.space) await limit(stored.space);
  await page.route(address, blank);
  await page.goto(address);
  await page.evaluate(store, {
    settings: {
      ...(scene.theme && { theme: scene.theme }),
      ...(unchecked && { checks: UNCHECKED }),
      ...stored?.settings,
    },
    raw: { ...own, ...stored?.raw },
    session: stored?.session ?? {},
    documents: stored?.documents ?? [],
    versions: stored?.versions ?? [],
    rules: stored?.rules ?? [],
    newer: stored?.newer ?? false,
    full: stored?.full ?? false,
  });
  await page.unroute(address, blank);
  if (stored?.full) await limit(1);
}

/** `own` is the address of the app's page, in scenes that play the app. */
function listen({ page, context, log, downloads, own }) {
  page.on('console', (message) => {
    const from = URL.parse(message.location().url);
    // The original's app asks the internet outside of its page, where no browser says anything about the answers.
    if (from && (isForHost(from) || (own && from.origin !== own))) return;
    if (['error', 'warning', 'assert'].includes(message.type()))
      log.push(`console ${message.type()}: ${message.text()}`);
  });
  page.on('pageerror', (error) => log.push(`uncaught: ${error.message}`));
  page.on('dialog', async (dialog) => {
    log.push(`asks (${dialog.type()}): ${dialog.message()}`);
    await dialog.accept().catch(() => {});
  });
  page.on('download', (download) => {
    const file = (async () => {
      const path = await download.path();
      return [download.suggestedFilename(), readFileSync(path, 'utf8')];
    })();
    // Whoever takes the file hears of it if none has come.
    file.catch(() => {});
    downloads.push(file);
  });
  // Only where a window goes matters, so it's closed at once.
  context.on('request', (request) => {
    if (request.isNavigationRequest() && !isFrom(page, request))
      log.push(`opens a window: ${request.url()}`);
  });
  context.on('page', (opened) => void opened.close().catch(() => {}));
}
