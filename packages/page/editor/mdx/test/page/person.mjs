// What a person can see and reach in the page, the same for both versions.
import { opened, pass } from './before.mjs';
import { noise } from '../../../../../../tools/compare/noise.mjs';
import { read } from '../../../../../../tools/compare/page/read.mjs';
import { edit as change, isLost, now, show } from 'side';

export { isLost, now, painted, pass, rested, show };

const INSERT = '[aria-label="Insert JSX or edit MDX source"]';
/** Where components are, and everything about them. */
const PARTS = `.writing-surface, dialog, ${INSERT}`;
const scroller = () => document.querySelector('.scroll-page');

const painted = () =>
  new Promise((done) =>
    requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done)))
  );
/** How long to wait after a focus, in milliseconds. What follows it in the original comes after 20 of them. */
const AFTER_FOCUS = 40;
let focused = -AFTER_FOCUS;
addEventListener('focus', () => (focused = performance.now()), true);
/**
 * Comes when all has happened that follows from what somebody did. Something that is done sooner after a focus ends by
 * chance in one way or another, in both versions. So the page counts the time itself: its timers come in their order,
 * however slow the machine is.
 */
async function rested() {
  await painted();
  for (let left; (left = focused + AFTER_FOCUS - performance.now()) > 0; )
    await new Promise((done) => setTimeout(done, left));
  // When a dialog has closed, the document can have the focus without a cursor anywhere. Chrome puts one at the start as
  // soon as the window gets the focus, which each click and key of a test gives it, and the editors put it back a moment
  // later. So that comes here, and not at the same time as what somebody does next.
  if (getSelection().anchorNode || !document.activeElement.isContentEditable)
    return;
  getSelection().collapse(document.activeElement, 0);
  await painted();
}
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
  await rested();
  const { page, focus, selection } = await read({ noise, within: PARTS });
  const { document: content, ...rest } = now();
  // Where nothing of what is selected can be seen, such as in a document without any text or in a closed tab, Chrome keeps
  // or drops the selection by chance, in both versions.
  const isByChance = rest.selection.type !== 'text' && !`${getSelection()}`;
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

/** Whether the component with this number in the document is in a tab that isn't the open one. */
export const isHidden = (n) =>
  Boolean(
    document
      .querySelectorAll('.ProseMirror :is(.jsx-block, .jsx-inline)')
      [n]?.closest('.jsx-body > [hidden]')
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
/** How far the page is scrolled, and how much further it goes. */
export function scrolled() {
  const { scrollTop: top, scrollHeight, clientHeight } = scroller();
  return { top, rest: scrollHeight - clientHeight - top };
}
export function scrollTo(top) {
  scroller().scrollTop = top;
}
/** Where the toolbar's button for components is. */
export const insert = () => middle(document.querySelector(INSERT));
/**
 * Puts the cursor at the start of a text there once more. When the document gets the focus, Chrome puts it before everything
 * in that by itself, and there it stays when something comes in front of that text. Only the next key shows that. Whether
 * the original or Chrome was the last to put it there depends on what came first, so the test does.
 */
export function placeCursor() {
  const { anchorNode, anchorOffset, isCollapsed } = getSelection();
  const isInDocument = document.activeElement?.matches('.ProseMirror');
  if (isCollapsed && anchorOffset === 0 && isInDocument)
    getSelection().collapse(anchorNode, 0);
}
/**
 * Makes an edit that isn't typed. While the name of a tab is written, the original selects all of it again at every edit in
 * the group, because React hands over the field again. Nobody can make such an edit without leaving the field, so the test
 * selects it in ours too.
 */
export async function edit(given) {
  change(given);
  await painted();
  const field = isNaming() && document.activeElement;
  if (field?.localName === 'input') field.select();
}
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
