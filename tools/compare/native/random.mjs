// Scenes that chance makes up, see ../random.mjs, in our window too. What somebody does in them depends on what is in the
// page: its tenth button, or a word in its third block. So the original plays first, and each act is noted with its points
// and its keys. The window then does the same.
import { randomScene, randomScenes } from '../random.mjs';
import { comparePictures } from './pictures.mjs';
import { comparePlaces } from './places.mjs';
import { areFew } from './results.mjs';

/** All that the steps of such a scene come to. */
const ACTS = [
  ...['capture', 'clickAt', 'compose', 'drag', 'paste', 'press'],
  ...['reload', 'resize', 'type', 'wait'],
];

/** The scenes that somebody asks for: `random 4711` is one of these `words`, and `count` more are others each time. */
export const madeUp = (words, count = 0) => [
  ...words
    .map((word) => /^random (?:› )?(\d+)$/.exec(word)?.[1])
    .filter(Boolean)
    .map((number) => randomScene(Number(number))),
  ...randomScenes(Number(count)),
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
    });
  },
});

/** The same scene for the window, where somebody does what is in the notes. */
export const followed = (scene, notes) => ({
  ...scene,
  async play(person) {
    for (const [name, ...given] of notes) await person[name](...given);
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
