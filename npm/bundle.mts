/**
 * Settings for tsdown. A public entry and its declarations are one file each,
 * which works without the workspace and the other packages.
 */
export const bundle = (entry: string) => ({
  entry: [`src/${entry}.ts`],
  format: 'esm' as const,
  platform: 'neutral' as const,
  target: 'es2022',
  fixedExtension: false,
  clean: ['dist'],
  dts: true,
  minify: true,
  report: false,
  deps: { onlyBundle: [], onlyImport: [] },
});
