/**
 * Writes down what is on a page, one element or text in a line, so that two
 * pages can be compared. This runs inside of the page, so it can't use
 * anything from around it.
 */
export function tree(): string[] {
  /** What each version needs for itself, and nobody sees. */
  const SKIPPED =
    'script, style, template, link[rel="modulepreload"], link[rel="stylesheet"]';
  /** Names that only say how an element was made. */
  const IGNORED = ['xmlns', 'data-slot', 'data-precedence', 'fill-rule'];
  const lines: string[] = [];

  const attribute = (element: Element, { name, value }: Attr) => {
    if (IGNORED.includes(name) || (name === 'class' && !value)) return [];
    // Shapes with colors of their own look the same with this or without.
    if (name === 'fill' && value === 'none' && !element.hasAttribute('stroke'))
      return [];
    // Ids in a dialog only tie its parts together, and React makes them up.
    if (element.closest('dialog') && /^(?:id$|for$|aria-)/.test(name))
      value = value.replace(/^(?:_r_\w+_|[a-z]+)-(?=[a-z]+$)/, '');
    // `/assets/gt-logo-Ot7-sFdi.svg` is `/gt-logo.svg` under a name that changes with it.
    const address = value.replace(
      /\/assets\/([\w.-]+?)-[\w-]{8}(\.\w+)/g,
      '/$1$2'
    );
    return [`${name}=${JSON.stringify(address)}`];
  };

  /** Whether a text only indents the elements of a template. Where it shows, the pictures differ. */
  const isIndent = (text: string) => /^\s*\n\s*$/.test(text);

  const visit = (node: Node, depth: number) => {
    const indent = '  '.repeat(depth);
    if (node instanceof Text && node.data && !isIndent(node.data))
      lines.push(indent + JSON.stringify(node.data));
    if (!(node instanceof Element) || node.matches(SKIPPED)) return;
    const attributes = Array.from(node.attributes)
      .flatMap((one) => attribute(node, one))
      .sort();
    // A shape can have this from the picture around it.
    const rule = node.closest('[fill-rule]')?.getAttribute('fill-rule');
    if (rule && !node.matches('svg')) attributes.push(`fill-rule=${rule}`);
    lines.push([indent + node.localName, ...attributes].join(' '));
    for (const child of node.childNodes) visit(child, depth + 1);
  };

  // React leaves comments between the pieces of a text. Without them it's one text again.
  const whole = document.documentElement.cloneNode(true) as Element;
  const walker = document.createTreeWalker(whole, NodeFilter.SHOW_COMMENT);
  const comments: ChildNode[] = [];
  while (walker.nextNode()) comments.push(walker.currentNode as ChildNode);
  for (const comment of comments) comment.remove();
  // A dialog is in front of everything, wherever it is in the page.
  for (const dialog of whole.querySelectorAll('dialog')) {
    const around = dialog.parentElement!;
    whole.append(dialog);
    if (!around.attributes.length && !around.childNodes.length) around.remove();
  }
  whole.normalize();
  visit(whole, 0);
  return lines;
}
