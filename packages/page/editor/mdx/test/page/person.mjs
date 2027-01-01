// What a person can see and reach in the page, the same for both versions.
import { opened, pass } from './before.mjs';
import { noise } from '../../../../../../tools/compare/noise.mjs';
import { read } from '../../../../../../tools/compare/page/read.mjs';
import { edit, now, show } from 'side';

export { edit, now, painted, pass, show };

const INSERT = '[aria-label="Insert JSX or edit MDX source"]';
/** Where components are, and everything about them. */
const PARTS = `.writing-surface, dialog, ${INSERT}`;
const scroller = () => document.querySelector('.scroll-page');

const painted = () =>
  new Promise((done) =>
    requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done)))
  );
/** The same with the keys of every object in order. */
const ordered = (value) =>
  JSON.stringify(
    value,
    (_, one) =>
      one && typeof one === 'object' && !Array.isArray(one)
        ? Object.fromEntries(
            Object.keys(one)
              .sort()
              .map((key) => [key, one[key]])
          )
        : one,
    1
  );

/** A browser scrolls a field to its cursor by itself, now and then a few pixels further in one version. */
const unscrolled = (line) =>
  line.replace(/^(\s*textarea .*?)\(scrolled\)="[^"]*" /, '$1');

/** Everything that has to be the same, each as lines. */
export async function look() {
  await painted();
  const { page, focus, selection } = await read({ noise, within: PARTS });
  const { document: content, ...rest } = now();
  // In a document without any text, Chrome keeps or drops the selection of everything by chance, in both versions.
  const isByChance = rest.selection.type === 'all' && !`${getSelection()}`;
  // A double click also selects the word on a button.
  const isOnButton = selection[0]?.startsWith('page: outside');
  return {
    page: page.map(unscrolled),
    focus: [focus],
    selection: isByChance || isOnButton ? [] : selection,
    document: ordered(content).split('\n'),
    state: Object.entries(rest).map(([name, one]) => `${name} ${ordered(one)}`),
    scrolled: [`${Math.round(scroller().scrollTop)}`],
    opened: [...opened],
  };
}

/**
 * Whether a group shows a tab that isn't the open one. The original forgets to hide one that takes the place of a tab
 * with another name, such as when somebody edits the source of the group.
 */
export const hasLooseTab = () =>
  Boolean(
    document.querySelector(
      '.jsx-tabs > .jsx-body > .jsx-block:not([role="tabpanel"])'
    )
  );

/** Links to other files are left out, because opening one belongs to the workspace. */
const PRESSED =
  ':is(button, input, textarea, a, video):not(:disabled, .open-link:not([title^="#"]))';
/** The controls that can be pressed now: those of an open dialog, or else those of an open menu or all of them. */
function reachable(only) {
  const inside = ['dialog[open]', '.menu:not([inert])'].filter(
    (one) => document.querySelector(one) && !(only === 'all' && one[0] === '.')
  );
  const all = document.querySelectorAll(
    `${inside[0] ?? '.jsx-controls'} ${PRESSED}`
  );
  return [...all].filter(
    (one) =>
      !one.closest('.menu[inert]') &&
      one.checkVisibility({ visibilityProperty: true })
  );
}
const called = (one) =>
  [
    one.localName + [...one.classList].map((name) => `.${name}`).join(''),
    one.ariaLabel ?? one.textContent,
  ].join(' ');

/** What a person can do now. */
export function situation() {
  const field = document.activeElement?.closest('input, textarea');
  return {
    controls: reachable('all').map(called),
    menu: document.querySelector('.menu:not([inert])')
      ? reachable().map(called)
      : undefined,
    field: field?.localName,
    isInSource: Boolean(field?.closest('.jsx-source')),
    isInDialog: Boolean(document.querySelector('dialog[open]')),
  };
}
const middle = (one) => {
  const { x, y, width, height } = one.getBoundingClientRect();
  return [x + width / 2, y + height / 2];
};
/**
 * Brings a control into sight, and says where it can be pressed: in the middle, or else beside its icon. The original puts
 * another icon into the button of a component when a press on it ends the writing of its name, and a browser sends no
 * click when what the mouse went down on is gone. In ours the icon stays, so the menu opens.
 */
export function reach(only, i) {
  const one = reachable(only)[i];
  one.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  const [x, y] = middle(one);
  const { left, right } = one.getBoundingClientRect();
  const isOnIcon = (x) => document.elementFromPoint(x, y)?.closest('svg');
  return [[x, left + 3, right - 3].find((x) => !isOnIcon(x)) ?? x, y];
}
/** Whether somebody writes the name of a component, or what stands below it. */
export const isNaming = () =>
  Boolean(
    document.activeElement?.closest('.jsx-controls :is(input, textarea)')
  );
/** How far the page is scrolled. */
export const scrolled = () => scroller().scrollTop;
export function scrollTo(top) {
  scroller().scrollTop = top;
}
/** Where the toolbar's button for components is. */
export const insert = () => middle(document.querySelector(INSERT));
/** Scrolls to a part of the way down. */
export function scroll(share) {
  const { scrollHeight, clientHeight } = scroller();
  scroller().scrollTop = Math.round(share * (scrollHeight - clientHeight));
}
/** The place of the paper in the window. */
export function paper() {
  const { x, y, width, height } = document
    .querySelector('.writing-surface')
    .getBoundingClientRect();
  return { x, y, width, height };
}
