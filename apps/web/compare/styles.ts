/**
 * Writes down how each element of a page is styled, one in a line. That also
 * holds what no picture shows, such as the pointer over it and how it moves.
 * This runs inside of the page, so it can't use anything from around it.
 */
export function styles(): string[] {
  const all = Array.from(document.querySelectorAll('html, body, body *'));
  const isShown = (one: Element) =>
    one.getClientRects().length > 0 &&
    !one.matches('script, style, template') &&
    // Nobody sees what only holds a dialog.
    !(one.children.length === 1 && one.firstElementChild!.matches('dialog'));
  // A dialog is in front of everything, wherever it is in the page.
  const [windows, others] = [true, false].map((isIn) =>
    all.filter((one) => isShown(one) && Boolean(one.closest('dialog')) === isIn)
  );
  // What a variable does shows in the styles that use it.
  const names = Array.from(getComputedStyle(document.body)).filter(
    (name) => !name.startsWith('--')
  );
  const write = (one: Element, part?: string) => {
    const style = getComputedStyle(one, part);
    if (part && style.content === 'none') return [];
    // Only the shapes in a picture have a color, and `tree` has their rules.
    const own = names.filter(
      (name) => !one.matches('svg') || !/^fill(?:-rule)?$/.test(name)
    );
    return own.map((name) => `${name}: ${style.getPropertyValue(name)}`);
  };
  return [...others!, ...windows!].map((one) =>
    [
      `style of ${one.localName}.${one.getAttribute('class') ?? ''}`,
      ...write(one),
      ...write(one, '::before'),
      ...write(one, '::after'),
    ]
      .join('; ')
      // Files have names here that change with them.
      .replace(/https?:\/\/localhost:\d+/g, '')
      .replace(/\/assets\/([\w.-]+?)-[\w-]{8}(\.\w+)/g, '/$1$2')
  );
}
