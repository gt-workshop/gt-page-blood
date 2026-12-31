import { defineConfig } from 'tsdown';

// Each public entry and its declarations must work without workspace links.
export default defineConfig(
  ['index', 'plugins'].map((name) => ({
    entry: [`src/${name}.ts`],
    format: 'esm' as const,
    platform: 'neutral' as const,
    target: 'es2022',
    fixedExtension: false,
    clean: ['dist'],
    dts: true,
    minify: true,
    report: false,
    deps: {
      alwaysBundle: [/^@gt-grader\/(?:core|en-us)(?:\/|$)/],
      onlyBundle: [],
      onlyImport: [],
    },
  }))
);
