// Names that two programs may write in different ways. Elements name each other by their ids, and what counts is whether
// the same element is named from the same place. So this looks for each element in the other version first.
import { changes } from './changes.mjs';

const ID = / id="((?:[^"\\]|\\.)*)"/;
const REFERENCE = /\((?:line (\d+)|nothing)\)/g;

const bare = (line) =>
  line.replace(ID, '').replaceAll(REFERENCE, '(an element)');
const tag = (line) => line.trim().split(' ')[0];

/**
 * What `b` says, with the spaces of `a`. A browser puts the name of a heading together from what is in it, and whether it
 * puts a space beside a button there depends on who listens for clicks around that. The texts are compared by themselves.
 */
export function spaced(a, b) {
  const plain = (line) => line.replaceAll(/(?<=\S)\s+/g, '');
  const known = new Map(a.map((line) => [plain(line), line]));
  return b.map((line) => known.get(plain(line)) ?? line);
}

/** Which line of `b` each line of `a` has become. */
function partners(a, b) {
  const one = a.map(bare);
  const two = b.map(bare);
  const found = new Map();
  let i = 0;
  let j = 0;
  const same = (until) => {
    while (i < until) found.set(i++, j++);
  };
  for (const [fromA, toA, fromB, toB] of changes(one, two)) {
    same(fromA);
    // Lines that changed are still the same elements, as long as they stand in the same order.
    for (let k = 0; fromA + k < toA && fromB + k < toB; k++)
      if (tag(one[fromA + k]) === tag(two[fromB + k]))
        found.set(fromA + k, fromB + k);
    i = toA;
    j = toB;
  }
  same(a.length);
  return found;
}

/**
 * Both lists of elements with names that can be compared. A made-up id goes away together with the id of the same
 * element in the other version. A reference stays apart only if it leads to another element there.
 */
export function named(a, b) {
  const isPlain = (lines) =>
    !lines.some((line) => line.includes('(made up)') || line.includes('(line'));
  if (isPlain(a) && isPlain(b)) return [a, b];
  const found = partners(a, b);
  const back = new Map([...found].map(([i, j]) => [j, i]));
  const madeUp = (line) =>
    line !== undefined && ID.exec(line)?.[1] === '(made up)';
  const targets = (line) =>
    [...line.matchAll(REFERENCE)].map(([, number]) =>
      number === undefined ? undefined : Number(number)
    );
  function write(line, other, own, isSame) {
    const more = other === undefined ? [] : targets(other);
    let n = 0;
    return (
      madeUp(line) || madeUp(other) ? line.replace(ID, '') : line
    ).replaceAll(REFERENCE, (_, number) => {
      const target = number === undefined ? undefined : Number(number);
      const partner = more[n++];
      if (target === undefined) return 'nothing';
      const what = own[target].replace(ID, '').trim();
      return partner !== undefined && isSame(target, partner)
        ? tag(what)
        : what.replaceAll('"', '').slice(0, 80);
    });
  }
  return [
    a.map((line, i) =>
      write(line, b[found.get(i)], a, (one, two) => found.get(one) === two)
    ),
    b.map((line, j) =>
      write(line, a[back.get(j)], b, (two, one) => found.get(one) === two)
    ),
  ];
}
