// Scenes that chance makes up, see ../random.mjs, in our window too. What somebody does in them depends on what is in the
// page: its tenth button, or a word in its third block. So the original plays first, and each act is noted with its points
// and its keys. The window then does the same.
import { googleScene } from '../random-google.mjs';
import { randomScene, randomScenes } from '../random.mjs';
import { comparePictures } from './pictures.mjs';
import { comparePlaces } from './places.mjs';
import { areFew } from './results.mjs';

/** All that the steps of such a scene come to. */
const ACTS = [
  ...['capture', 'click', 'clickAt', 'clickText', 'compose', 'drag', 'paste'],
  ...['press', 'reload', 'resize', 'type', 'wait'],
];

/**
 * The scenes that somebody asks for: `random 4711` is one of these `words`, and `random google 4711` one with a document
 * of Google Docs. So many more, `count` and `google`, are others each time.
 */
export const madeUp = (words, count = 0, google = 0) => [
  ...words
    .map((word) => /^random (google )?(\d+)$/.exec(word))
    .filter(Boolean)
    .map(([, isGoogle, number]) =>
      (isGoogle ? googleScene : randomScene)(Number(number))
    ),
  ...randomScenes(Number(count)),
  ...randomScenes(Number(google), googleScene),
];

/** Runs in the page: how far each element is scrolled, by its class and its number among those that have the same one. */
function readScrolled() {
  const counts = {};
  return [...document.querySelectorAll('[class]')].map((element) => {
    const name = element.getAttribute('class');
    counts[name] = (counts[name] ?? -1) + 1;
    return [name, counts[name], element.scrollLeft, element.scrollTop];
  });
}

/** A scene for the original, in which all that somebody does goes into `notes`. */
export const noted = (scene, notes) => ({
  ...scene,
  async play(person) {
    const read = async () =>
      new Set(
        (await person.page.evaluate(readScrolled)).map((one) =>
          JSON.stringify(one)
        )
      );
    let before = await read();
    const act =
      (name) =>
      async (...given) => {
        // Before somebody points at something, the scene may have scrolled there.
        const moved = [...(await read()).difference(before)];
        if (moved.length)
          notes.push(['scrollTo', moved.map((one) => JSON.parse(one))]);
        notes.push([name, ...given]);
        await person[name](...given);
        before = await read();
      };
    await scene.play({
      ...person,
      ...Object.fromEntries(ACTS.map((name) => [name, act(name)])),
      google: person.google && outsider(person.google, notes),
    });
  },
});

/** Somebody else, or an account, all of whose deeds are noted. */
const outsider = (one, notes) =>
  new Proxy(one, {
    get(target, name) {
      const own = target[name];
      if (typeof own !== 'function') return own;
      return (...given) => {
        notes.push(['google', name, ...given]);
        return own.apply(target, given);
      };
    },
  });

/** The same scene for the window, where somebody does what is in the notes. */
export const followed = (scene, notes) => ({
  ...scene,
  async play(person) {
    for (const [name, ...given] of notes) {
      const [own, ...rest] = given;
      if (name === 'google') await person.google[own](...rest);
      else await person[name](...given);
    }
  },
});

/** Whether nobody would see a difference between two moments. */
export const looksAlike = (a, b, scale) =>
  !comparePlaces(a.places, b.places).said.length &&
  (a.message ?? '') === (b.message ?? '') &&
  areFew(comparePictures(a.picture, b.picture, { scale }).areas);

/** The first moment that somebody would notice, or the one after the last if one of both stopped there. */
export function firstDifference(original, native, isAlike) {
  const { captures } = original;
  const at = captures.findIndex(
    (one, i) => !native.captures[i] || !isAlike(one, native.captures[i])
  );
  if (at >= 0) return at;
  return original.failure || native.failure ? captures.length : undefined;
}
