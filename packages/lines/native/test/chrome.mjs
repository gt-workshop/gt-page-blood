// Lays paragraphs out in Chrome, and says where everything in them is. See paragraphs.mjs for what a paragraph is.
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { root } from './ours.mjs';

export const FONTS = {
  text: 'KatagamiText-s.p.0pcx5ymlqbm5x.woff2',
  italic: 'KatagamiText_Italic-s.p.2k9c1o9it6lv2.woff2',
  mono: 'KatagamiMono-s.3ab16mv8-q1q8.woff2',
};
/** How far a paragraph is from the corner of the page where only its cursor is drawn. */
export const ROOM = 40;
const PAGE = `<!doctype html><html lang=en><meta charset=utf-8><style>
  @font-face { font-family: 'Katagami Text'; src: url(/fonts/${FONTS.text}); font-weight: 100 900 }
  @font-face { font-family: 'Katagami Text'; src: url(/fonts/${FONTS.italic}); font-weight: 100 900; font-style: italic }
  @font-face { font-family: 'Katagami Mono'; src: url(/fonts/${FONTS.mono}); font-weight: 100 700 }
  html, body { margin: 0; -webkit-font-smoothing: antialiased }
  #it { position: absolute; left: 0; top: 0 }
  .box { display: inline-block }
  ::selection { background: var(--ground); color: var(--ink) }
</style><div id=it></div>`;

/**
 * Opens Chrome as it is on a screen with `scale` pixels to a CSS pixel. Playwright's own way to ask for a scale lays
 * pages out without it, which puts letters in other places. With CHROME=playwright it is the browser that Playwright
 * brings, as in the scenes of the app. That one is newer and faster than the one that is installed.
 */
export async function openChrome(scale = 2) {
  const { chromium } = createRequire(join(root, 'apps/desktop/package.json'))(
    'playwright-core'
  );
  const browser = await chromium.launch({
    channel: process.env.CHROME === 'playwright' ? undefined : 'chrome',
    args: [
      `--force-device-scale-factor=${scale}`,
      // Newer ones let tabs go further.
      '--disable-blink-features=TabStopThresholdCh',
      '--window-size=1600,1600',
      '--hide-scrollbars',
    ],
  });
  const page = await (await browser.newContext({ viewport: null })).newPage();
  await page.route('**/*', async (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === '/')
      return route.fulfill({ contentType: 'text/html', body: PAGE });
    const body = await readFile(join(root, 'apps/page/public', pathname)).catch(
      () => undefined
    );
    return body
      ? route.fulfill({ contentType: 'font/woff2', body })
      : route.fulfill({ status: 404 });
  });
  await page.goto('http://lines.test/');
  await page.evaluate(async () => {
    const all = [
      '16px "Katagami Text"',
      'italic 16px "Katagami Text"',
      '16px "Katagami Mono"',
    ];
    await Promise.all(all.map((font) => document.fonts.load(font)));
  });
  await page.evaluate(
    `globalThis.build = ${build}; globalThis.placeOf = ${placeOf}`
  );
  return {
    page,
    close: () => browser.close(),
    layOut: (paragraphs) => page.evaluate(measure, paragraphs),
    /**
     * Pictures of a paragraph where nothing but the cursor has color, at each of these places in the text. There are
     * `ROOM` pixels above the paragraph and on its left.
     */
    drawCursors: async (paragraph, places, width, height) => {
      const pictures = [];
      for (const at of places) {
        await page.evaluate(placeCursor, [paragraph, at, ROOM]);
        const clip = { x: 0, y: 0, width: width + ROOM, height: height + ROOM };
        pictures.push(await page.screenshot({ clip, caret: 'initial' }));
      }
      return pictures;
    },
    /** A picture of these, each of which has its place in `at`, or of the part of it that starts at `x` and `y`. */
    draw: async (paragraphs, width, height, x = 0, y = 0) => {
      await page.evaluate(draw, paragraphs);
      return page.screenshot({ clip: { x, y, width, height } });
    },
  };
}

/** Runs in the page, and makes elements of a paragraph inside of `root`. Gives its texts, boxes and spans. */
function build(p, root) {
  const NOTHING = 'data:image/gif;base64,R0lGODlhAQABAAAAACwAAAAAAQABAAA=';
  const SPACES = {
    collapse: ['normal', 'nowrap'],
    keep: ['pre-wrap', 'pre'],
    break: ['break-spaces', 'break-spaces'],
    lines: ['pre-line', 'pre-line'],
  };
  const dress = (element, look) => {
    const s = element.style;
    // As in apps/page/src/editor/page.css.
    s.fontFamily = look.family
      ? "'Katagami Mono', ui-monospace, monospace"
      : "'Katagami Text', Arial, sans-serif";
    s.fontWeight = look.weight;
    s.fontStyle = look.italic ? 'italic' : 'normal';
    s.fontSize = `${look.size}px`;
    s.letterSpacing = `${look.spacing}px`;
    s.lineHeight = look.height === 'normal' ? 'normal' : look.height;
    s.fontVariantNumeric = look.tabular ? 'tabular-nums' : 'normal';
    s.fontVariantLigatures = look.ligatures ? 'normal' : 'none';
    s.fontFeatureSettings = look.forms.length
      ? look.forms.map((f) => `"${f}"`).join()
      : 'normal';
    s.whiteSpace = SPACES[look.space][look.wraps ? 0 : 1];
    if (!look.wraps) s.textWrapMode = 'nowrap';
    s.overflowWrap = {
      never: 'normal',
      word: 'break-word',
      anywhere: 'anywhere',
    }[look.breaks];
    s.tabSize = look.tab;
  };
  const align = (element, value) => {
    element.style.verticalAlign =
      typeof value === 'number' ? `${value}px` : value;
  };
  /** The colors of an element, and what it draws under and through its text. */
  const paint = (element, { color, fill, stroke }) => {
    const s = element.style;
    const rgb = (c) => `rgb(${c.join()})`;
    if (color) s.color = rgb(color);
    if (fill) s.background = rgb(fill);
    if (!stroke) return;
    const lines = [
      stroke.under ? 'underline' : '',
      stroke.through ? 'line-through' : '',
    ];
    s.textDecoration = `${lines.join(' ')} ${rgb(stroke.color)}`;
    if (stroke.offset !== null) s.textUnderlineOffset = `${stroke.offset}px`;
  };
  root.replaceChildren();
  const s = root.style;
  s.cssText = '';
  dress(root, p.look);
  if (p.paint) paint(root, p.paint);
  s.width = `${p.width}px`;
  const r = p.rules;
  s.textAlign = r.align;
  s.textIndent = `${r.indent}px`;
  s.direction = r.rtl ? 'rtl' : 'ltr';
  s.textWrapStyle = r.balance;
  if (r.ellipsis) {
    s.overflow = 'hidden';
    s.textOverflow = 'ellipsis';
  }
  if (r.lines) {
    s.display = '-webkit-box';
    s.webkitBoxOrient = 'vertical';
    s.webkitLineClamp = r.lines;
    s.overflow = 'hidden';
  }
  const nodes = [];
  const spans = [];
  const open = [root];
  let at = 0;
  for (const part of p.parts) {
    const parent = open.at(-1);
    if (part.text !== undefined) {
      const node = parent.appendChild(document.createTextNode(part.text));
      nodes.push({ it: node, at, length: node.data.length });
      at += part.text.length;
    } else if (part.open) {
      const span = document.createElement('span');
      const o = part.open;
      dress(span, o.look);
      align(span, o.align);
      // An element with a margin or a padding has a box of its own, even if they are 0.
      const room = {
        marginInlineStart: o.marginStart,
        marginInlineEnd: o.marginEnd,
        paddingInlineStart: o.start,
        paddingInlineEnd: o.end,
        paddingTop: o.over,
        paddingBottom: o.under,
      };
      for (const [name, value] of Object.entries(room))
        if (value) span.style[name] = `${value}px`;
      if (o.paint) paint(span, o.paint);
      else if (o.marked) span.style.background = '#eee';
      parent.append(span);
      open.push(span);
      spans.push(span);
    } else if (part.close) open.pop();
    else if (part.box) {
      // The cursor treats a picture differently from other elements without text.
      const box = document.createElement('img');
      box.src = NOTHING;
      box.className = 'box';
      box.style.width = `${part.box.width}px`;
      box.style.height = `${part.box.height}px`;
      align(box, part.box.align);
      parent.append(box);
      nodes.push({ it: box, at, length: 1 });
      at += 1;
    } else {
      const it = parent.appendChild(document.createElement('br'));
      nodes.push({ it, at, length: 1 });
      at += 1;
    }
  }
  return { nodes, spans };
}

/** Where a place in the text is in the page. There are two where one text ends and another starts. */
function placeOf(nodes, root, place, isBefore = false) {
  const found = nodes.flatMap(({ it, at, length }) => {
    if (place < at || place > at + length) return [];
    if (it.nodeType === Node.TEXT_NODE) return [[it, place - at]];
    const index = [...it.parentNode.childNodes].indexOf(it);
    return [[it.parentNode, index + place - at]];
  });
  return found.at(isBefore ? 0 : -1) ?? [root, 0];
}

/** Runs in the page, and puts the cursor somewhere in a paragraph whose letters nobody sees. */
function placeCursor([p, at, room]) {
  const root = document.getElementById('it');
  const { nodes } = build(p, root);
  for (const it of [root, ...root.querySelectorAll('*')])
    it.style.color = it.style.background = 'transparent';
  root.contentEditable = true;
  root.style.outline = 'none';
  root.style.left = root.style.top = `${room}px`;
  root.style.caretColor = 'rgb(255, 0, 255)';
  root.focus();
  getSelection().collapse(...placeOf(nodes, root, at));
}

/** Runs in the page, and draws paragraphs, each at its own place. Those with a selected part have one selection. */
function draw(paragraphs) {
  for (const old of document.querySelectorAll('.drawn')) old.remove();
  document.getElementById('it').replaceChildren();
  const ends = [];
  for (const p of paragraphs) {
    const around = document.createElement('div');
    around.className = 'drawn';
    around.style.cssText = `position: absolute; left: ${p.at[0]}px; top: ${p.at[1]}px`;
    document.body.append(around);
    const root = around.appendChild(document.createElement('div'));
    const { nodes } = build(p, root);
    if (!p.selected) continue;
    const { from, to, isBefore } = p.selected;
    for (const what of ['ground', 'ink']) {
      const color = `rgb(${p.selected[what].join()})`;
      document.body.style.setProperty(`--${what}`, color);
    }
    const last = nodes.at(-1);
    const end = Math.min(to, last ? last.at + last.length : 0);
    for (const at of [from, end]) ends.push(placeOf(nodes, root, at, isBefore));
  }
  getSelection().removeAllRanges();
  if (ends.length) getSelection().setBaseAndExtent(...ends[0], ...ends.at(-1));
}

/** Runs in the page. */
function measure(paragraphs) {
  const root = document.getElementById('it');
  const rectOf = (r) => [r.left, r.top, r.width, r.height];
  const MOVES = {
    left: ['left', 'character'],
    right: ['right', 'character'],
    up: ['backward', 'line'],
    down: ['forward', 'line'],
    start: ['backward', 'lineboundary'],
    end: ['forward', 'lineboundary'],
  };
  return paragraphs.map((p) => {
    const { nodes, spans } = build(p, root);
    root.contentEditable = p.questions?.some((q) => q.moves) ?? false;
    const range = document.createRange();
    /** The rectangles of a part of what one node shows. */
    const rectsIn = ({ it }, from, to) => {
      if (it.nodeType !== Node.TEXT_NODE)
        return [...it.getClientRects()].map(rectOf);
      range.setStart(it, from);
      range.setEnd(it, to);
      return [...range.getClientRects()].map(rectOf);
    };
    const chars = nodes.flatMap((n) => {
      const starts = [...(n.it.data ?? ' ').matchAll(/./gsu)];
      return starts.map(({ 0: { length }, index }) => [
        n.at + index,
        rectsIn(n, index, index + length),
      ]);
    });
    /** Where a place in the page is in the whole text. */
    const back = (node, offset) => {
      const own = nodes.find((n) => n.it === node);
      if (own) return own.at + offset;
      // Beside a box or a line break: before or after one of the children.
      const child = node.childNodes[offset];
      const next = child && nodes.find((n) => child.contains(n.it));
      if (next) return next.at;
      const last = node.childNodes[offset - 1];
      const before = last && nodes.findLast((n) => last.contains(n.it));
      return before ? before.at + before.length : -1;
    };
    const answers = (p.questions ?? []).map((q) => {
      if (q.point) {
        // Outside of the paragraph, Chrome looks for a place in the whole page.
        if (!root.contains(document.elementFromPoint(...q.point))) return null;
        const c = document.caretPositionFromPoint(...q.point);
        return c ? back(c.offsetNode, c.offset) : -1;
      }
      if (q.span !== undefined)
        return [...spans[q.span].getClientRects()].map(rectOf);
      if (q.moves) {
        const [from, ...steps] = q.moves;
        const selection = getSelection();
        // Chrome forgets from where it moved up or down only when it isn't there any more.
        selection.removeAllRanges();
        selection.collapse(...placeOf(nodes, root, from));
        return steps.map((step) => {
          selection.modify('move', ...MOVES[step]);
          return back(selection.focusNode, selection.focusOffset);
        });
      }
      // A range with a whole element in it has the boxes of that, and not what is shown in it.
      const [from, to] = q.range;
      return nodes
        .filter((n) => n.at < to && n.at + n.length > from)
        .flatMap((n) =>
          rectsIn(n, Math.max(from - n.at, 0), Math.min(to - n.at, n.length))
        );
    });
    const s = root.style;
    const r = p.rules;
    const { height } = root.getBoundingClientRect();
    const extent = ['min-content', 'max-content'].map((width) => {
      s.width = width;
      return root.getBoundingClientRect().width;
    });
    s.width = `${p.width}px`;
    if (!r.ellipsis && !r.lines) return { height, extent, chars, answers };
    // A text that ends with three dots has two rectangles there: one for all of it, and one for the part that is left.
    const wholes = nodes.map((n) => rectsIn(n, 0, n.length));
    const isPart = (a, b) =>
      a !== b &&
      a[2] > 0 &&
      a[1] === b[1] &&
      a[2] < b[2] &&
      a[0] >= b[0] &&
      a[0] + a[2] <= b[0] + b[2];
    const cuts = wholes.flatMap((all) =>
      all.filter((a) => all.some((b) => isPart(a, b)))
    );
    const isCut =
      root.scrollWidth > root.clientWidth ||
      root.scrollHeight > root.clientHeight;
    return {
      height,
      extent,
      chars,
      answers,
      cuts,
      wholes: wholes.flat(),
      isCut,
    };
  });
}
