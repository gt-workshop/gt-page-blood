// Our own glass, which says what comes of fingers in the words of Chrome.
import { build } from '../../../tools/bloodjs/test/build.mjs';
import { SIZE, waysAt } from './touching.mjs';

const { fast } = await build(
  `/// A hand on a glass like that of the page. Chrome has a screen of 800 by 600 points when nobody sees it.
pub fn start() -> fingers.Hand {
    let h = fingers.Hand.new()
    h.glass = .{ width: ${SIZE.width}.0, height: ${SIZE.height}.0, diagonal: 1000.0 }
    h
}
/// What comes of a finger, and how far it has scrolled then.
pub fn touch(mut h: fingers.Hand, name: str, f: fingers.Finger, across: bool, down: bool, with_two: bool) -> Vec<str> {
    let change: fingers.Change = match name { "down" => .Down, "move" => .Move, _ => .Up }
    let all = h.take(change, f, fingers.Ways { across, down, with_two })
    all.append_move(h.step(f.at + 5.0))
    [word(g) for g in all]
}
/// Lets what slides come to rest.
pub fn rest(mut h: fingers.Hand, now: f64) -> Vec<str> {
    let all: Vec<str> = []
    for n in 0..300 { for g in h.step(now + n.to_f64() * 8.0) { all.push(word(g)) } }
    all
}
fn word(g: fingers.Gesture) -> str {
    match g {
        .Itself { change, finger } => match change {
            .Down => "down \${finger.id} \${finger.x} \${finger.y}"
            .Move => "move \${finger.id} \${finger.x} \${finger.y}"
            .Up => "up \${finger.id} \${finger.x} \${finger.y}"
            .Gone => "gone \${finger.id}"
        }
        .Touch { .. } => "GestureTapDown"
        .Press { .. } => "GestureShowPress"
        .Tap { x, y, times } => "GestureTap $x $y $times"
        .Release => "release"
        .Cancel { .. } => "GestureTapCancel"
        .Hold { .. } => "GestureLongPress"
        .Lift { .. } => "GestureLongTap"
        .TapTwo { .. } => "GestureTwoFingerTap"
        .Begin { .. } => "GestureScrollBegin"
        .Scroll { right, down, slides } => if slides { "slides $right $down" } else { "scroll $right $down" }
        .Slide { right, down } => "GestureFlingStart $right $down"
        .End => "GestureScrollEnd"
    }
}`,
  ['fingers'],
  { onlyFast: true }
);

/** A glass with what has come of its fingers. */
export class Ours {
  hand = fast.start();
  /**
   * Plays a round that begins at a time. `stops` says after which of its events the page in Chrome has to have kept up:
   * where the scrolling begins, and before it goes other ways than until then. A newer Chrome joins the steps of a picture,
   * and all of them go only the ways of the first one.
   */
  play(events, now) {
    const told = { heard: [], did: [], moved: [0, 0], slid: [0, 0], stops: [] };
    let ways;
    for (const [n, [change, id, x, y, at]] of events.entries()) {
      const finger = { id, x, y, at: now + at, size: SIZE_OF_FINGER };
      finger.isPen = false;
      for (const line of fast.touch(this.hand, change, finger, ...waysAt(x))) {
        note(told, line, events[0]);
        const [name, ...by] = line.split(' ');
        if (name === 'GestureScrollBegin') told.stops.push(n);
        if (name !== 'scroll') continue;
        const own = by.map((n) => Number(n) !== 0).join();
        if (ways && ways !== own) told.stops.push(n - 1);
        ways = own;
      }
    }
    return told;
  }
  /** Lets what slides come to rest, and adds that to what has come of a round. */
  rest(told, now) {
    for (const line of fast.rest(this.hand, now)) note(told, line);
  }
}
/** How wide the fingers of DevTools are. */
const SIZE_OF_FINGER = 2;

function note(told, line, first) {
  const [name, ...rest] = line.split(' ');
  const numbers = rest.map(Number);
  if (/^(down|move|up|gone)$/.test(name))
    told.heard.push([name, ...numbers].join(' '));
  if (name === 'GestureTap') {
    const [x, y, times] = numbers;
    told.heard.push(['click', ...placeOfTap([x, y], first), times].join(' '));
  }
  if (name === 'GestureFlingStart') told.speed = numbers;
  if (name.startsWith('Gesture')) told.did.push(name);
  // The page goes up when the finger does.
  const sum = { scroll: told.moved, slides: told.slid }[name];
  if (sum) for (const way of [0, 1]) sum[way] -= numbers[way];
}
/** A page takes a tap where the finger came down, as long as that is below the finger. Mice have whole points. */
function placeOfTap(at, [, , ...from]) {
  const isBelow = from
    .slice(0, 2)
    .every((n, way) => Math.abs(n - at[way]) <= SIZE_OF_FINGER / 2);
  return (isBelow ? from.slice(0, 2) : at).map(Math.floor);
}
