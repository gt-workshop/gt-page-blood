// The engine that the original runs rules in: QuickJS, with the original's limits.
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const app = createRequire(
  new URL('../../../apps/page/package.json', import.meta.url)
);
const load = (name) => import(pathToFileURL(app.resolve(name)).href);
const core = await load('quickjs-emscripten-core');
const variant = (await load('@jitl/quickjs-wasmfile-release-sync')).default;
const module = await core.newQuickJSWASMModuleFromVariant(
  variant.default ?? variant
);

/** What a program gives as a value, or `{ error }`. */
export function evaluate(code, { strict = true, ms = 2000 } = {}) {
  return core.Scope.withScope(({ manage }) => {
    const deadline = performance.now() + ms;
    const runtime = manage(
      module.newRuntime({
        interruptHandler: () => performance.now() >= deadline,
        memoryLimitBytes: 16 * 1024 * 1024,
        maxStackSizeBytes: 512 * 1024,
      })
    );
    const vm = manage(runtime.newContext());
    const result = manage(
      vm.evalCode(code, 'rule.ts', { type: 'global', strict })
    );
    if (result.error) return { error: vm.dump(result.error) };
    return { value: vm.dump(result.value) };
  });
}
/** The same, where an error is one of the test. */
export function run(code, options) {
  const { error, value } = evaluate(code, options);
  if (error) throw Error(`The original fails: ${JSON.stringify(error)}`);
  return value;
}
