// What ./compare.mjs found, counted and in words, for its own end and for the report of ./together.mjs.
//
// A moment has its `group`, `scene` and `moment`, whether it `isSame`, `why` it differs if that is on purpose, how many
// boxes and texts it has (`count`) and how many of those are elsewhere (`moved`), what there is to say about them
// (`said`), the `areas` in which pixels differ, and the `path` of its files. A scene that stopped early has its `group`,
// its `scene` and the reason as `why`. It `isUnplayed` if the tool doesn't know a step, and not because something is wrong.

/** How a report calls what a run has compared: what somebody sees, or what a screen reader hears. */
export const callsOf = (isHeard) =>
  isHeard
    ? { same: 'Sound the same', things: 'Things', others: 'Different' }
    : {
        same: 'Look the same',
        things: 'Boxes and texts',
        others: 'Elsewhere',
      };

export const title = ({ group, scene, moment }) =>
  [group, scene, moment].filter(Boolean).join(' › ');

/** What differs in a moment, in words. */
export const wordsFor = ({ said, areas }) => ({
  places: said,
  pixels: areas.map(
    ({ count, rect, at }) =>
      `${count} pixels differ in ${rect.join(' ')}${at ? `, at ${at}` : ''}`
  ),
});

const sum = (list, of) => list.reduce((all, one) => all + of(one), 0);

/** Whether somebody would hardly notice what differs: nothing is elsewhere, and fewer pixels differ than a letter has. */
export const FEW = 100;
export const areFew = (areas) => sum(areas, ({ count }) => count) < FEW;
export const isSlight = ({ isSame, why, said, areas }) =>
  !isSame && !why && !said.length && areFew(areas);

/** The numbers of a run. */
export function numbersOf(moments, stopped) {
  const shares = moments
    .map(({ share }) => share * 100)
    .toSorted((a, b) => a - b);
  return {
    moments: moments.length,
    same: sum(moments, ({ isSame }) => Number(isSame)),
    meant: sum(moments, ({ isSame, why }) => Number(!isSame && Boolean(why))),
    slight: sum(moments, (one) => Number(isSlight(one))),
    count: sum(moments, ({ count }) => count),
    moved: sum(moments, ({ moved }) => moved),
    stopped: stopped.length,
    /** How many pixels of a hundred differ at all, in the middle of all moments and at most. */
    middle: shares[Math.floor(shares.length / 2)] ?? 0,
    most: shares.at(-1) ?? 0,
  };
}

/** A table with the numbers of each group: its head, and a row for each of them. */
export function groupTable(moments, stopped, calls) {
  const names = [...moments, ...stopped].map(({ group }) => group);
  const isOwn = (group) => (one) => one.group === group;
  return {
    head: [
      'Group',
      'Moments',
      calls.same,
      'Hardly differ',
      calls.things,
      calls.others,
      'Stopped early',
    ],
    rows: [...new Set(names)].toSorted().map((group) => {
      const own = numbersOf(
        moments.filter(isOwn(group)),
        stopped.filter(isOwn(group))
      );
      return [
        group,
        own.moments,
        own.same,
        own.slight || '',
        own.count,
        own.moved,
        own.stopped || '',
      ];
    }),
  };
}

/** Why scenes stopped early, each reason with its scenes, the most frequent first. */
export const reasons = (stopped) =>
  [...Map.groupBy(stopped, ({ why }) => why)].toSorted(
    ([, a], [, b]) => b.length - a.length
  );

/** The reasons for what differs on purpose, with the number of moments. */
export const purposes = (moments) =>
  [
    ...Map.groupBy(
      moments.filter(({ isSame, why }) => !isSame && why),
      ({ group, why }) => `${group}: ${why}`
    ),
  ].map(([about, those]) => `${those.length} in ${about}`);
