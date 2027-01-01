// Plays a scene in the original's app, in a browser whose pixels are as small as those of the native window, and keeps
// pictures and places.
import { createRequire } from 'node:module';
import { openClipboard } from '../clipboard.mjs';
import { play } from '../play.mjs';
import { HERE } from '../systems.mjs';
import { withBars } from './bars.mjs';
import { sixteenthsOf } from './person.mjs';
import { read } from './read.mjs';

const require = createRequire(
  new URL('../../../apps/web/package.json', import.meta.url)
);
const { chromium } = require('playwright-core');
/** Where the browser is that Playwright starts when nobody sees it. */
const pathOfBrowser = () =>
  require('playwright-core/lib/coreBundle')
    .registry.registry.findExecutable('chromium-headless-shell')
    .executablePath();

/** Runs in the page: whether nothing in it has the focus. */
const hasNoFocus = () => document.activeElement === document.body;
/** After the last stop Chrome goes on in its own toolbar. The window of an app begins again, as after another Tab. */
function goRound(page) {
  const press = page.keyboard.press.bind(page.keyboard);
  page.keyboard.press = async (key, options) => {
    await press(key, options);
    const isTab = key === 'Tab' || key === 'Shift+Tab';
    if (isTab && (await page.evaluate(hasNoFocus))) await press(key, options);
  };
}

/** The mouse only goes where that of a window can be. A page hears of parts of a point while somebody drags something. */
function countAsWindow({ mouse }) {
  const move = mouse.move.bind(mouse);
  mouse.move = (x, y, options) => {
    const [across, down] = sixteenthsOf({ x, y });
    return move(across / 16, down / 16, options);
  };
}

/** What a browser on this system has to be told, because nobody sees it or because time stands still. */
const ownArguments = (scale) => [
  // Its wheel and its keys scroll in movements that take some time, on the real clock.
  ...(HERE === 'mac' ? [] : ['--disable-smooth-scrolling']),
  // On a desktop, letters lie on the pixels as they are if those are fine, and a little straightened otherwise. A browser
  // without a window doesn't ask the desktop, and straightens them as much as it can.
  ...(HERE === 'linux'
    ? [`--font-render-hinting=${scale > 1 ? 'none' : 'slight'}`]
    : []),
];

/**
 * A browser that draws so many pixels for each point, such as two, as a Mac's own display has them. When it only pretends
 * to, which is what Playwright makes of a scale, letters have other edges. It has no scroll bars, or some that stay.
 */
export async function openBrowser(scale = 2, hasBars = false) {
  const browser = await chromium.launch({
    headless: true,
    ...(hasBars && {
      executablePath: withBars(pathOfBrowser()),
      ignoreDefaultArgs: ['--hide-scrollbars'],
    }),
    args: [
      '--disable-partial-raster',
      `--force-device-scale-factor=${scale}`,
      // Tabs as people have them in Chrome now. This browser is ahead of that, and its tabs go further.
      '--disable-blink-features=TabStopThresholdCh',
      '--host-resolver-rules=MAP localhost localhost, MAP * ~NOTFOUND',
      ...ownArguments(scale),
    ],
  });
  const clipboard = await openClipboard(browser);
  const newContext = browser.newContext.bind(browser);
  browser.newContext = async (options) => {
    const context = await newContext(options);
    const newPage = context.newPage.bind(context);
    context.newPage = async () => {
      const page = await newPage();
      const devtools = await context.newCDPSession(page);
      await devtools.send('Animation.enable');
      const measure = ({ width, height }) =>
        devtools.send('Emulation.setDeviceMetricsOverride', {
          width,
          height,
          deviceScaleFactor: 0,
          mobile: false,
          screenWidth: width,
          screenHeight: height,
        });
      const resize = page.setViewportSize.bind(page);
      page.setViewportSize = async (size) => {
        await resize(size);
        await measure(size);
      };
      await measure(options.viewport);
      goRound(page);
      countAsWindow(page);
      const draw = (clip) =>
        devtools.send('Page.captureScreenshot', {
          format: 'png',
          optimizeForSpeed: true,
          ...(clip && { clip }),
        });
      const hurry = (playbackRate) =>
        devtools.send('Animation.setPlaybackRate', { playbackRate });
      const glance = () => draw({ x: 0, y: 0, width: 1, height: 1, scale: 1 });
      page.takePicture = async () => {
        const isMoving = await page.evaluate(creep, true);
        if (isMoving) await hurry(1);
        if (await page.evaluate(arrive, true)) {
          await glance();
          await hurry(0);
          await glance();
          await page.evaluate(arrive, false);
          await hurry(1);
        }
        await page.evaluate(drawAnew, true);
        await glance();
        await page.evaluate(drawAnew, false);
        const { data } = await draw();
        if (isMoving) {
          await hurry(0);
          await page.evaluate(creep, false);
        }
        return Buffer.from(data, 'base64');
      };
      return page;
    };
    return context;
  };
  return { browser, clipboard };
}

/**
 * Runs in the page: lets all that moves there do so a millionth as fast, and says whether there is anything. After that
 * it's where it was. What grows is drawn once, in its full size, and that picture is made smaller while it does. Only when
 * it stands still Chrome draws its letters in the size of that moment, which nobody gets to see.
 */
function creep(isOn) {
  if (isOn)
    window.__creeping = document
      .getAnimations()
      .filter(({ playState }) => playState === 'running')
      .map((animation) => {
        const { playbackRate, currentTime } = animation;
        animation.playbackRate = playbackRate / 1e6;
        return { animation, playbackRate, currentTime };
      });
  else
    for (const { animation, ...was } of window.__creeping)
      Object.assign(animation, was);
  return window.__creeping.length > 0;
}

/**
 * Runs in the page: lets all that only changes its place stand at its goal, or go back to where it was, and says whether
 * there is anything. Chrome draws what moves once and shows that picture between the pixels. It has to have drawn it on
 * whole ones for that, as where it comes from and where it goes to. Here time stands still on the way, and each time it
 * does Chrome draws it for the part of a pixel where it is. Its letters would be up to half a pixel beside where people
 * see them from then on.
 */
function arrive(isOn) {
  if (!isOn)
    for (const { effect, easing } of window.__arrived)
      effect.updateTiming({ easing });
  else
    window.__arrived = window.__creeping
      .map(({ animation: { effect } }) => effect)
      .filter(({ target, pseudoElement }) => {
        const style = getComputedStyle(target, pseudoElement);
        const { a, b, c, d } = new DOMMatrix(style.transform);
        const isMoved =
          style.transform !== 'none' || style.translate !== 'none';
        return (
          isMoved && style.scale === 'none' && `${[a, b, c, d]}` === '1,0,0,1'
        );
      })
      .map((effect) => {
        const { easing } = effect.getTiming();
        effect.updateTiming({ easing: 'step-start' });
        return { effect, easing };
      });
  return window.__arrived.length > 0;
}

/**
 * Runs in the page, and makes Chrome draw everything again. While something becomes larger or smaller, as a menu that
 * opens, it has its letters on whole pixels. Chrome leaves them there, up to half a pixel beside their place, until
 * something about them changes. What changes here can't be seen on a screen. What is behind an open dialog stays as it
 * is: people still see there what they have selected, and Chrome would no longer draw it.
 */
function drawAnew(isOn) {
  const sheet = (window.__anew ??= new CSSStyleSheet());
  const all = document.querySelector(':modal') ? ':modal, :modal *' : '*';
  sheet.replaceSync(
    isOn ? `${all} { print-color-adjust: exact !important }` : ''
  );
  if (!document.adoptedStyleSheets.includes(sheet))
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
}

/**
 * Runs in the page: what the message beside a field says that came up since somebody has asked this. ../page/still.mjs
 * notes it and doesn't let Chrome draw it.
 */
function takeMessage() {
  const noted = window.__still.hints.splice(0);
  return noted.at(-1)?.match(/^hint at (?:".*"|undefined): (.*)$/s)?.[1];
}

/** Runs in the page: whether something was copied since somebody has asked this, which ../page/still.mjs notes. */
function takeCopied() {
  const { copied } = window.__still;
  window.__still.copied = false;
  return copied;
}
/** What was copied since the last capture, as texts by their type. */
async function readCopied(page, clipboard) {
  if (!(await page.evaluate(takeCopied))) return undefined;
  const content = Object.fromEntries(await clipboard.read());
  await page.bringToFront();
  return content;
}

/** A scene as it is for a window: with what it says about that in `native`. */
export const inWindow = (scene) => ({ ...scene, ...scene.native });

/** What somebody sees of a page: a picture, the places of everything, and the message beside a field. */
const see = async (page) => ({
  picture: await page.takePicture(),
  places: await page.evaluate(read),
  message: await page.evaluate(takeMessage),
});

/**
 * Plays a scene. Gives its captures, each with a name, what `take` finds in the page and what was copied, and why it ended
 * early.
 */
export async function playInChrome(scene, app, opened, take = see) {
  const captures = [];
  const act = async (person) => {
    const capture = async (name = scene.name) => {
      await person.wait(0);
      captures.push({
        name,
        ...(await take(person.page)),
        copied: await readCopied(person.page, opened.clipboard),
      });
    };
    if (scene.play) await scene.play({ ...person, capture });
    else await capture();
  };
  const side = { name: 'original', url: app.url, computer: app.computer };
  const { failure } = await play(
    {
      ...scene,
      system: HERE,
      app: scene.app ?? {},
      // The window shows animations that never end as they begin.
      endless: 0,
      play: act,
    },
    side,
    opened
  );
  return { captures, failure: failure?.message };
}
