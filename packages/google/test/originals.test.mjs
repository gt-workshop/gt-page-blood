// The original's own tests, with our session in place of its class. Both builds have to pass them.
import { registerHooks } from 'node:module';

registerHooks({
  resolve(specifier, context, next) {
    const ours = /googleSession\.ts$/.test(specifier) && context.parentURL?.match(/google-session\.test\.ts\?(fast|checked)$/);
    return ours ? { url: new URL(`session.${ours[1]}.mjs`, import.meta.url).href, shortCircuit: true } : next(specifier, context);
  },
});
await import('../../../apps/page/tests/google-session.test.ts?fast');
if (process.env.ONLY !== 'fast') await import('../../../apps/page/tests/google-session.test.ts?checked');
