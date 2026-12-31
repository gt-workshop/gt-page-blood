import { defineConfig } from 'tsdown';

// Bundle the shared English package so this one also works on its own.
export default defineConfig({
  entry: ['src/index.ts'],
  format: 'esm',
  platform: 'neutral',
  target: 'es2022',
  fixedExtension: false,
  clean: ['dist'],
  dts: true,
  minify: true,
  report: false,
  deps: {
    alwaysBundle: [/^@gt-grader\/en(?:\/|$)/],
    onlyBundle: [],
    onlyImport: [],
  },
});
