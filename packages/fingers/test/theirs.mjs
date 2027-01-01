// A page in Chrome, and fingers that touch it. DevTools puts the time of an event into it, so it doesn't matter to Chrome's
// gestures when it arrives.
import { CHROME, playwright } from '../../../tools/bloodjs/test/chrome.mts';
import { PAGE, SIZE } from './touching.mjs';

const wayOf = (from, to) => from.map((_, way) => to[way] - from[way]);

export class Theirs {
  static async start() {
    const browser = await playwright.chromium.launch({
      executablePath: CHROME,
      // A step of the page is the step of the finger then, a newer Chrome says how fast something slides as the one in the
      // app does, and a Mac slides as other systems do.
      args: [
        '--disable-features=ResamplingScrollEvents,ApplyScrollRailingInRenderer',
        '--enable-features=ExperimentalFlingAnimation',
      ],
    });
    // Two fingers don't make anything larger in the app, and only a page for phones can say that it wants the same.
    const context = await browser.newContext({
      ...{ viewport: SIZE, hasTouch: true, isMobile: true },
    });
    const page = await context.newPage();
    // Only a safe page is told of each move, and not just of the last one.
    await page.route('**', (route) =>
      route.fulfill({ contentType: 'text/html', body: PAGE })
    );
    await page.goto('http://localhost/');
    return Object.assign(new Theirs(), {
      ...{ browser, page },
      devtools: await context.newCDPSession(page),
      tracing: await browser.newBrowserCDPSession(),
    });
  }
  close = () => this.browser.close();

  /** A finger of the system. */
  touch = ([change, id, x, y], at) =>
    this.devtools.send('Input.dispatchTouchEvent', {
      type: { down: 'touchStart', move: 'touchMove', up: 'touchEnd' }[change],
      touchPoints: [{ id, x, y }],
      // Chrome leaves out what is less than a microsecond, and a number of seconds can be a bit less than it should be.
      timestamp: (at + 0.0005) / 1000,
    });
  /** How far the page is scrolled, once it knows what the last finger did, or once nothing slides any more. */
  scrolled = (until) =>
    this.page.evaluate((until) => window.look(until), until);

  /**
   * Plays a round. Gives what the page heard, and how far it was scrolled before the last finger left. `stops` says after
   * which events the page has to have kept up before the next one comes.
   */
  async play(events, now, stops) {
    await this.page.evaluate(() => window.mark('round'));
    const touch = (event) => this.touch(event, now + event[4]);
    await touch(events[0]);
    const start = await this.scrolled();
    // Several moves can come at once.
    const moves = [];
    for (const [n, event] of events.slice(1, -1).entries()) {
      if (event[0] !== 'move') await Promise.all(moves.splice(0));
      moves.push(touch(event));
      const isStop = stops.includes(n + 1);
      if (event[0] !== 'move' || isStop) await Promise.all(moves.splice(0));
      if (isStop) await this.scrolled();
    }
    await Promise.all(moves);
    const end = await this.scrolled();
    await touch(events.at(-1));
    const heard = await this.page.evaluate(() => window.heardNow());
    return { heard, did: [], moved: wayOf(start, end), at: end };
  }

  /** How far the page has slid once it rests, after a round. */
  slid = async ({ at }) => wayOf(at, await this.scrolled('rest'));

  /** Plays fingers of which nobody wants to know what comes of them. */
  async playAside(events, now) {
    await this.page.evaluate(() => window.mark('aside'));
    for (const event of events) await this.touch(event, now + event[4]);
  }

  /** Plays rounds, and adds to each what Chrome made of the fingers and how fast the page slid after it. */
  async tell(play) {
    const events = [];
    const keep = ({ value }) => events.push(...value);
    this.tracing.on('Tracing.dataCollected', keep);
    await this.tracing.send('Tracing.start', {
      transferMode: 'ReportEvents',
      traceConfig: { includedCategories: ['input', 'blink.user_timing'] },
    });
    const rounds = await play();
    const isDone = new Promise((done) =>
      this.tracing.once('Tracing.tracingComplete', done)
    );
    await this.tracing.send('Tracing.end');
    await isDone;
    this.tracing.off('Tracing.dataCollected', keep);
    const left = [...rounds];
    let now;
    for (const { name, args } of events.sort((a, b) => a.ts - b.ts)) {
      if (name === 'round') now = left.shift();
      if (name === 'aside') now = undefined;
      if (!now) continue;
      if (name === 'FlingBooster::ObserveGestureEvent') now.did.push(args.type);
      if (/^(FlingBooster::GetVelocityForFlingStart|Boosted)$/.test(name))
        now.speed = [args.vx, args.vy];
    }
    return rounds;
  }
}
