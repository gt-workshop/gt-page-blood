import { defineConfig } from 'tsdown';
import { bundle } from '../bundle.mts';

// The segmenter works without the checks and the vocabulary.
export default defineConfig([bundle('index'), bundle('segmenter')]);
