import { defineConfig } from 'tsdown';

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
  deps: { neverBundle: true, onlyImport: [], onlyBundle: [] },
});
