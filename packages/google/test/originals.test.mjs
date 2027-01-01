// The original's own tests, with our code in place of its classes.
import { registerHooks } from 'node:module';

const OURS = {
  'google-session.test.ts?fast': ['googleSession.ts', 'session.fast.mjs'],
  'google-session.test.ts?checked': ['googleSession.ts', 'session.checked.mjs'],
  'google-threads.test.ts': ['googleThreads.ts', 'threads.mjs'],
};
registerHooks({
  resolve(specifier, context, next) {
    const [theirs, ours] = OURS[context.parentURL?.split('/').at(-1)] ?? [];
    return theirs && specifier.endsWith('/' + theirs)
      ? { url: new URL(ours, import.meta.url).href, shortCircuit: true }
      : next(specifier, context);
  },
});
for (const name of Object.keys(OURS))
  if (process.env.ONLY !== 'fast' || !name.endsWith('checked'))
    await import('../../../apps/page/tests/' + name);
