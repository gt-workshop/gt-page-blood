import { defineConfig } from 'tsdown';
import { bundle } from '../bundle.mts';

export default defineConfig(bundle('index'));
