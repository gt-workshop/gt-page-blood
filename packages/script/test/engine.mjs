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

/** Gives `use` a new engine, which stops after some milliseconds. */
function within(ms, use) {
  return core.Scope.withScope((scope) => {
    const deadline = performance.now() + ms;
    const runtime = scope.manage(
      module.newRuntime({
        interruptHandler: () => performance.now() >= deadline,
        memoryLimitBytes: 16 * 1024 * 1024,
        maxStackSizeBytes: 512 * 1024,
      })
    );
    return use(scope.manage(runtime.newContext()), scope, deadline);
  });
}
const run = (vm, scope, source, strict) =>
  scope.manage(vm.evalCode(source, 'rule.ts', { type: 'global', strict }));

/** What a program is worth, or its error. */
export function evaluate(source, { strict = true, ms = 2000 } = {}) {
  return within(ms, (vm, scope) => {
    const { error, value } = run(vm, scope, source, strict);
    return error ? { error: vm.dump(error) } : { value: vm.dump(value) };
  });
}
/** The same, where an error is one of the test. */
export function valueOf(source, options) {
  const { error, value } = evaluate(source, options);
  if (error) throw Error(`The original fails: ${JSON.stringify(error)}`);
  return value;
}
/** The same as `gives ..` or `throws ..`, written down by the function that the program `tell` gives. */
export function told(source, tell, { strict = true, ms = 1000 } = {}) {
  return within(ms, (vm, scope, deadline) => {
    const show = run(vm, scope, tell, true).value;
    const { error, value } = run(vm, scope, source, strict);
    // Some steps of this engine don't look at the clock.
    if (performance.now() >= deadline) return 'takes too long';
    const text = vm.callFunction(show, vm.undefined, error ?? value);
    if (scope.manage(text).error) return 'takes too long';
    return (error ? 'throws ' : 'gives ') + vm.getString(text.value);
  });
}
