/** Requests to the docs that the original and our build have to answer alike. */
import type { Asked } from '../compare/answers.ts';

const addresses = `
  / /page/start /page/start/ /page/ /grader/ /grader/api/ /page//writing /page///writing//
  /page.md /page/documents.md /page/google-docs.md /page/writing.md
  /grader.md /grader/checks.md /grader/api.md /page/index.md /grader/missing.md /.md /page/.md
  /nope.md /page.md?x=1 /llms.txt?x=1 /llms-full.txt
  /gt-logo.svg /Katagami-OFL.txt /favicon.ico /nope /nope/ /page/nope /page/index /index.html
  /page /page/writing /grader /page?x=1 /assets/nope.js /404
`;

export const answers: Asked[] = [
  ...addresses
    .trim()
    .split(/\s+/)
    .map((path) => ({ path })),
  ...['/page', '/page/writing.md', '/llms.txt', '/nope', '/nope.md'].map(
    (path) => ({ method: 'HEAD', path })
  ),
  // One redirect more.
  { path: '/llms.txt/', ours: 307 },
  { path: '/page.md/', ours: 307 },
  // Rules ignore capitals, and look at an address as it was written.
  { path: '/PAGE', ours: 200 },
  { path: '/page%2Fwriting', ours: 404 },
];
