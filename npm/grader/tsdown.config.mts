import { defineConfig } from 'tsdown';
import { bundle } from '../bundle.mts';

// The plugins work without the scoring and the segmenter.
export default defineConfig([bundle('index'), bundle('plugins')]);
