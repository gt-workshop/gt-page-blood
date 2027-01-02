// What was copied in a scene, compared by what whoever pastes it gets.
//
// Chrome copies a part of a page with the styles of everything around it, which it writes in its own words. So HTML that
// isn't the same text goes into an empty page, and what counts is what comes of it there.
import { NOTHING, unpack } from '../clipboard.mjs';
import { noise } from '../noise.mjs';

/** What follows from other styles, and what a scene sets itself so that everything stands still. */
const FOLLOWS = [
  ...['width', 'height', 'inline-size', 'block-size'],
  ...['perspective-origin', 'transform-origin'],
  ...['caret-animation', '-webkit-tap-highlight-color'],
];
/** How much of a text a sentence quotes. */
const LENGTH = 60;
/** How many styles of an element a sentence names. */
const MOST = 4;

/** Attributes that say nothing by themselves. Which button of a dialog has the focus first is no part of what it says. */
const SILENT = [
  ...noise.attributes,
  ...noise.references,
  ...['style', 'autofocus'],
  // This one does say something, to the program that reads it.
].filter((name) => name !== 'data-pm-slice');

/** Runs in an empty page: in which ways one HTML isn't there what the other is, as sentences. */
function compareThere({ theirs, ours, silent, generated, follows, most }) {
  const said = [];
  const put = (html) => {
    const root = document.createElement('div');
    root.innerHTML = html;
    document.body.append(root);
    return root;
  };
  /** Whether the original has made up the id of an element, for which ours has one that people can read. */
  const isMadeUp = (node) =>
    generated.some((one) => new RegExp(one).test(node?.id ?? ''));
  const nameOf = (node, without) => {
    if (!node) return 'nothing';
    if (node.nodeType !== Node.ELEMENT_NODE) return `“${node.data}”`;
    const attributes = [...node.attributes]
      .filter(({ name }) => !without.includes(name))
      .map(({ name, value }) => `${name}="${value}"`)
      .toSorted();
    return `<${[node.localName, ...attributes].join(' ')}>`;
  };
  /** Their styles that aren't the same, but only where that begins, and not in everything inside. */
  const compareStyles = (a, b) => {
    const [x, y, outerX, outerY] = [a, b, a.parentNode, b.parentNode].map(
      (node) => getComputedStyle(node)
    );
    // Nothing of a length is nothing, in whatever that is measured.
    const values = (name) =>
      [x, y, outerX, outerY].map((style) =>
        style.getPropertyValue(name).replaceAll(/\b0%/g, '0px')
      );
    const wrong = [...x].filter((name) => {
      if (follows.includes(name)) return false;
      const [should, is, outerShould, outerIs] = values(name);
      return should !== is && (should !== outerShould || is !== outerIs);
    });
    if (!wrong.length) return;
    const some = wrong.slice(0, most).map((name) => {
      const [should, is] = values(name);
      return `${name} ${is} and not ${should}`;
    });
    const more = wrong.length > most ? `, and ${wrong.length - most} more` : '';
    said.push(`${nameOf(a, silent)} has ${some.join(', ')}${more}`);
  };
  const compare = (a, b) => {
    const [all, own] = [a, b].map((node) => [...node.childNodes]);
    for (let i = 0; i < Math.max(all.length, own.length); i++) {
      const without = isMadeUp(all[i]) ? [...silent, 'id'] : silent;
      const [should, is] = [all[i], own[i]].map((node) =>
        nameOf(node, without)
      );
      // After one that is missing, all others would be wrong too.
      if (should !== is) {
        said.push(
          `in ${nameOf(a, silent)} there is ${is} instead of ${should}`
        );
        return;
      }
      if (all[i].nodeType !== Node.ELEMENT_NODE) continue;
      compareStyles(all[i], own[i]);
      compare(all[i], own[i]);
    }
  };
  compare(put(theirs), put(ours));
  return said;
}

const noAttributes = new RegExp(noise.noAttributes, 'g');
const htmlOf = (copied) =>
  unpack(copied['text/html'] ?? '').replaceAll(noAttributes, 'null');
/** As much of a text as is needed to see where it isn't the same as another one. */
function quote(text, other) {
  let at = 0;
  while (at < text.length && text[at] === other[at]) at++;
  const from = Math.max(0, at - LENGTH / 2);
  const part = text.slice(from, from + LENGTH).replaceAll('\n', '⏎');
  return `“${from ? '…' : ''}${part}${from + LENGTH < text.length ? '…' : ''}”`;
}

/**
 * What to say about what was copied since the last moment, as texts by their type or `undefined`. `open` opens an empty
 * page.
 */
export async function compareCopied(given, ours, open) {
  const theirs = given?.['text/plain'] === NOTHING ? undefined : given;
  if (!theirs && !ours) return [];
  if (!ours) return ['Nothing was copied'];
  if (!theirs) return ['Something was copied that the original doesn’t copy'];
  const said = [];
  // Windows has other ends of lines, and more around HTML. The app's own clipboard writes them, which isn't the one that plays here.
  const [text, own] = [theirs, ours].map((one) =>
    (one['text/plain'] ?? '').replaceAll('\r\n', '\n')
  );
  if (text !== own)
    said.push(
      `The copied text is ${quote(own, text)} and should be ${quote(text, own)}`
    );
  const [html, ownHtml] = [theirs, ours].map(htmlOf);
  if (html === ownHtml) return said;
  const page = await open();
  const found = await page.evaluate(compareThere, {
    ...{ theirs: html, ours: ownHtml },
    ...{ silent: SILENT, generated: noise.generatedIds },
    ...{ follows: FOLLOWS, most: MOST },
  });
  await page.close();
  return [...said, ...found.map((one) => `In the copied HTML, ${one}`)];
}
