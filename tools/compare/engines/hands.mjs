// What somebody can press in a page, and where that is. Runs in the page before its own program.
export function hands() {
  const CONTROLS = 'button, a, input, select, summary, [role=option]';
  const BESIDE = '[role=separator], .sidebar-handle, .resize-handle';
  /** What needs an account or leads away from the page. */
  const AWAY =
    /Google|Terms|Privacy|Download for|Connect|GitHub|Install|View on/;

  /** What was there when somebody looked last. */
  let elements = [];
  const dialog = () =>
    [...document.querySelectorAll('dialog')].findLast((one) =>
      one.matches(':modal')
    );
  const called = (element) =>
    (
      element.ariaLabel ||
      element.textContent.trim().replaceAll(/\s+/g, ' ') ||
      element.title ||
      element.placeholder ||
      element.localName
    ).slice(0, 60);

  /** Without the document, in which ./walks.mjs finds its places with ../random.mjs. */
  function canPress(element, front) {
    if (!front && element.closest('.real-page')) return false;
    // A menu that fades away can't be clicked any more.
    if (element.disabled || element.closest('[inert]')) return false;
    const { width, height } = element.getBoundingClientRect();
    return (
      width > 1 &&
      height > 1 &&
      element.checkVisibility({ visibilityProperty: true }) &&
      !AWAY.test(called(element))
    );
  }

  /** All that can be pressed, in the dialog in front or around the document. */
  function look() {
    const front = dialog();
    const all = front
      ? front.querySelectorAll(CONTROLS)
      : document.querySelectorAll(`${CONTROLS}, ${BESIDE}`);
    elements = [...all].filter((element) => canPress(element, front));
    const { activeElement: field } = document;
    return {
      things: elements.map((element, index) => ({
        index,
        tag: element.localName,
        name: called(element),
        isRow: element.dataset.file !== undefined,
        isFolder: element.dataset.folder !== undefined,
      })),
      hasDialog: Boolean(front),
      isInField: field.matches('input') && /text|search/.test(field.type),
    };
  }

  /** Whether the next key writes something. Elsewhere it can press a button. */
  const isInText = () =>
    document.activeElement?.matches('input, textarea, [contenteditable=true]');

  /** What lies above the document at a place, such as an open menu, and whether a click there would lead away. */
  function above({ x, y }) {
    const element = document.elementFromPoint(x, y);
    if (!element || element.closest('.real-page')) return undefined;
    const name = called(element.closest(CONTROLS) ?? element);
    return { name, isAway: AWAY.test(name) };
  }

  const middle = (index) => {
    const box = elements[index].getBoundingClientRect();
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  /** Brings one of them into sight, and says where it is then. */
  function reach(index) {
    elements[index].scrollIntoView({ block: 'nearest', inline: 'nearest' });
    return middle(index);
  }

  /** Whether something still moves, apart from what never ends. */
  const isMoving = () =>
    document
      .getAnimations()
      .some(
        ({ playState, effect }) =>
          playState === 'running' &&
          effect?.getComputedTiming().endTime !== Infinity
      );

  window.__hands = { look, isInText, above, reach, middle, isMoving };
}
