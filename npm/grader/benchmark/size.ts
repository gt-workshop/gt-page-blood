import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { packageSizes } from './pack.ts';

export function measure(file = 'dist/index.js') {
  const code = readFileSync(file);
  return {
    jsBytes: code.length,
    gzipBytes: gzipSync(code, { level: 9 }).length,
  };
}

export function distributionSizes() {
  return {
    ...measure(),
    plugins: measure('dist/plugins.js'),
    packages: packageSizes(),
  };
}

if (import.meta.main)
  process.stdout.write(JSON.stringify(distributionSizes(), null, 2) + '\n');
