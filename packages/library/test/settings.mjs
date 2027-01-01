// The original's settings. What they take from gt-grader comes from its last TypeScript version, because that one is
// always installed and this repository's own may not be built yet.
import { registerHooks } from 'node:module';

registerHooks({
  resolve: (name, context, next) =>
    name === 'gt-grader/plugins'
      ? next('gt-grader-typescript/plugins', {
          ...context,
          parentURL: import.meta.url,
        })
      : next(name, context),
});
export const { defaultSettings, loadSettings, readSettings } =
  await import('../../../apps/page/src/library/settings.ts');
