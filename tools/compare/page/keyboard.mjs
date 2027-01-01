// The keyboard on the screen of a phone or a tablet. It's there as long as somebody can write, and lies over the lower part
// of the page: what is in sight gets lower then, and the page doesn't. Runs in the page before its own program.
export function keyboard() {
  const { prototype } = VisualViewport;
  const real = Object.getOwnPropertyDescriptor(prototype, 'height').get;
  const isOn = () =>
    document.activeElement?.matches(
      'textarea, [contenteditable=true], input:not([type=checkbox], [type=radio], [type=range], [type=file])'
    );
  let isUp = false;
  /** On its side, a phone has little room left for the page. */
  const covered = () =>
    isUp ? innerHeight * (innerWidth > innerHeight ? 0.5 : 0.4) : 0;
  Object.defineProperty(prototype, 'height', {
    configurable: true,
    get() {
      return real.call(this) - covered() / this.scale;
    },
  });
  function look() {
    if (isUp === Boolean(isOn())) return;
    isUp = !isUp;
    visualViewport.dispatchEvent(new Event('resize'));
  }
  addEventListener('focusin', look, true);
  // The focus may only go from one field to another.
  addEventListener('focusout', () => queueMicrotask(look), true);
}
