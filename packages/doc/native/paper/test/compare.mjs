// What is different between two documents that are laid out.

/** As much can be different without anybody seeing it: Chrome rounds some places to a 64th of a pixel. */
const NEAR = 0.05;
const isNear = (a, b) => a.every((n, i) => Math.abs(n - b[i]) <= NEAR);
const show = (rect) => rect?.map((n) => +n.toFixed(3)).join(' ');

/** Rectangles beside each other as one, and none that are empty. */
function joined(rects) {
  const out = [];
  for (const [x, y, width, height] of rects.toSorted(
    (a, b) => a[1] - b[1] || a[0] - b[0]
  )) {
    const last = out.at(-1);
    const isBeside =
      last &&
      Math.abs(last[1] - y) <= NEAR &&
      Math.abs(last[3] - height) <= NEAR &&
      x <= last[0] + last[2] + NEAR;
    if (isBeside) last[2] = Math.max(last[2], x + width - last[0]);
    else out.push([x, y, width, height]);
  }
  return out.filter(([, , width]) => width > NEAR);
}

/** A list of differences, in words. */
export function compare(ours, theirs) {
  const said = [];
  if (ours.wrong) return [`ours says ${ours.wrong}`];
  const blocks = new Map(ours.blocks.map(([pos, ...rect]) => [pos, rect]));
  const check = (name, pos, own, rect) => {
    if (!own || !isNear(own, rect))
      said.push(`${name} at ${pos}: ${show(own)} and not ${show(rect)}`);
  };
  for (const [pos, ...rest] of theirs.blocks) {
    const name = rest.pop();
    check(name, pos, blocks.get(pos), rest);
  }
  const bars = new Map(ours.bars.map(([pos, ...rect]) => [pos, rect]));
  for (const [pos, ...rect] of theirs.bars)
    check('controls', pos, bars.get(pos), rect);
  for (const what of ['height', 'below'])
    if (Math.abs(ours[what] - theirs[what]) > NEAR)
      said.push(`${what}: ${ours[what]} and not ${theirs[what]}`);
  for (const [i, [text, rects]] of theirs.texts.entries()) {
    const own = ours.texts[i];
    const [a, b] = [joined(own?.[1] ?? []), joined(rects)];
    if (a.length !== b.length || !a.every((rect, k) => isNear(rect, b[k])))
      said.push(
        `${JSON.stringify(text)}: ${a.map(show).join(', ')} and not ${b.map(show).join(', ')}`
      );
  }
  return said;
}
