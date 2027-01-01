/** The stylesheets of the app, which are those of the website's editor. */
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { root } from './folders.ts';

const style = (path: string) => join(root, 'apps/page/src', path);

/** What each of the app's files is made of, where a later one wins over those before it. */
export const STYLES = {
  'styles.css': [
    ...[
      'workspace/host.css',
      'workspace/githubCommit.css',
      'workspace/githubSettings.css',
      'editor/page.css',
      'editor/surfaces.css',
      'workspace/githubProject.css',
      'workspace/githubTree.css',
    ].map(style),
    // What makes a large library fast.
    join(root, 'apps/web/page/rows.css'),
  ],
  'mdx.css': ['editor/mdx.css', 'editor/mdxDocs.css'].map(style),
};

/**
 * One stylesheet out of several, with those that they import in their place.
 * The app reads them as they are written, so this leaves their rules alone.
 */
export function joined(paths: string[]): string {
  const seen = new Set<string>();
  const read = (path: string): string => {
    if (seen.has(path)) return '';
    seen.add(path);
    return readFileSync(path, 'utf8').replace(
      /^@import '([^']+)';$/gm,
      (_, name: string) => read(resolve(dirname(path), name))
    );
  };
  return paths.map(read).join('\n');
}
