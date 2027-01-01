import { few } from '../documents.mjs';

export const covers = ['workspace/Connections.tsx'];

export const scenes = [
  {
    name: 'the connections',
    app: {},
    stored: { documents: few() },
    async play({ click, wait, capture }) {
      await capture('at rest');
      await click('button', 'Connect GitHub');
      await capture('GitHub');
      await wait(10_000);
      await capture('later');
    },
  },
];
