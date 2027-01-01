/**
 * Makes each text of a page one again, and gives a function that takes it back.
 * React writes `22 words` as two texts. Chrome rounds the width of each, which
 * moves the second by up to a 64th of a pixel. Nobody sees that, but pixels
 * differ. This runs inside of the page, so it can't use anything from around it.
 */
export function joinTexts(): () => void {
  const undo: (() => void)[] = [];
  const join = (parts: ChildNode[]) => {
    const texts = parts.filter((one) => one instanceof Text && one.data);
    if (texts.length < 2) return;
    const whole = new Text(texts.map((one) => one.textContent).join(''));
    parts[0]!.before(whole);
    for (const part of parts) part.remove();
    undo.push(() => whole.replaceWith(...parts));
  };
  for (const element of document.body.querySelectorAll('*')) {
    let parts: ChildNode[] = [];
    for (const node of Array.from(element.childNodes)) {
      if (node instanceof Text || node instanceof Comment) parts.push(node);
      else {
        join(parts);
        parts = [];
      }
    }
    join(parts);
  }
  return () => {
    for (const one of undo) one();
  };
}
