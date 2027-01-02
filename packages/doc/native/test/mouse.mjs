// A mouse that somebody moves in Chrome, where every event has a time of its own.
import { builtFor, isActed, isMac } from '../../../typing/test/systems.mjs';

const HELD = { alt: 1, ctrl: 2, meta: 4, shift: 8 };
/** What somebody holds to select a node, and to drop a copy. */
const [FOR_NODE, FOR_COPY] = isMac ? ['meta', 'alt'] : ['ctrl', 'ctrl'];
/** Chrome for a Mac opens its menu for a press with Control, also while it acts as another system. */
const CAN_HOLD = isMac || builtFor !== 'Mac';
const modifiersOf = (held) => held.reduce((all, name) => all + HELD[name], 0);

export class Mouse {
  constructor(page, devtools) {
    this.page = page;
    this.devtools = devtools;
    this.time = Date.now() / 1000;
    /** What the mouse drags, and somebody who waits for Chrome to say it. */
    this.dragged = undefined;
    this.onDrag = undefined;
    devtools.on('Input.dragIntercepted', ({ data }) => this.onDrag?.(data));
  }
  static async in(page, devtools) {
    await devtools.send('Input.setInterceptDrags', { enabled: true });
    return new Mouse(page, devtools);
  }
  async send(type, event) {
    const modifiers = modifiersOf(event.held);
    const at = { x: event.x, y: event.y, modifiers };
    if (this.dragged) {
      await this.devtools.send('Input.dispatchDragEvent', {
        type,
        ...at,
        data: this.dragged,
      });
      return;
    }
    const buttons = type === 'mouseReleased' ? 0 : 1;
    await this.devtools.send('Input.dispatchMouseEvent', {
      ...{
        type,
        ...at,
        button: 'left',
        buttons,
        timestamp: this.time + event.time / 1000,
      },
      ...(type !== 'mouseMoved' && { clickCount: event.clicks }),
    });
  }
  async play(event) {
    if (event.type === 'down') await this.send('mousePressed', event);
    else if (event.type === 'move') await this.move(event);
    else {
      await this.send(this.dragged ? 'drop' : 'mouseReleased', event);
      this.dragged = undefined;
    }
  }
  /** Moves, and finds out whether a drag has started with that. */
  async move(event) {
    if (this.dragged) return this.send('dragOver', event);
    const said = new Promise((done) => (this.onDrag = done));
    await this.page.evaluate(() => {
      globalThis.drag = 'none';
      const look = (event) =>
        setTimeout(
          () =>
            (globalThis.drag = event.defaultPrevented ? 'refused' : 'started')
        );
      addEventListener('dragstart', look, { capture: true, once: true });
      globalThis.endLook = () =>
        removeEventListener('dragstart', look, { capture: true });
    });
    await this.send('mouseMoved', event);
    const drag = await this.page.evaluate(
      () =>
        new Promise((done) =>
          setTimeout(() => (globalThis.endLook(), done(globalThis.drag)), 10)
        )
    );
    if (drag !== 'started') return;
    this.dragged = await said;
    await this.send('dragEnter', event);
    await this.send('dragOver', event);
  }
}

/**
 * What somebody does next with the mouse: each event, without its point for those that are at a new one. The right button
 * isn't among it, because GT Page has a menu of its own and keeps it from Chrome.
 */
export function randomGesture(c, points) {
  const forNode = CAN_HOLD ? [FOR_NODE] : [];
  const held = c.pick([[], [], [], [], ['shift'], forNode]);
  const [from, to, between] = points;
  const at = ([x, y]) => ({ x, y });
  const events = [];
  let time = 0;
  const clicks = c.pick([1, 1, 1, 2, 2, 3]);
  for (let i = 1; i <= clicks; i++) {
    events.push({ type: 'down', ...at(from), clicks: i, held, time });
    if (i < clicks || c.is(0.4))
      events.push({
        type: 'up',
        ...at(from),
        clicks: i,
        held,
        time: (time += 60),
      });
    time += 60;
  }
  if (events.at(-1).type === 'up') return events;
  // Selecting or dragging: a real mouse doesn't jump at the start.
  const wait = c.pick([0, 300]);
  time += isActed ? 300 : wait;
  const near = [
    from[0] + c.pick([-5, 5, 2, 0, 7]),
    from[1] + c.pick([0, 4, -4, 6, 8]),
  ];
  const after = c.is(0.2) ? [FOR_COPY] : held;
  for (const point of [near, ...(c.is(0.5) ? [between] : []), to]) {
    events.push({
      type: 'move',
      ...at(point),
      clicks: 0,
      held: after,
      time: (time += 30),
    });
  }
  events.push({ type: 'up', ...at(to), clicks, held: after, time: time + 30 });
  return events;
}
