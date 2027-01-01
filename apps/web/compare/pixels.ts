/** How many pixels of two pictures differ, and where. */
import type { Page } from 'playwright-core';

export type Difference = {
  pixels: number;
  /** The part of the picture that holds them all: left, top, right and bottom. */
  box: [number, number, number, number];
  sizes: string;
};

/**
 * Chrome doesn't always smooth a round corner in the same way. Some pixels of it
 * are a little lighter or darker then, where everything else is the same.
 */
const NOISE = { pixels: 50, steps: 24 };

/** `helper` is any page, whose browser reads the pictures. */
export async function difference(
  helper: Page,
  ours: Buffer,
  theirs: Buffer
): Promise<Difference | undefined> {
  // The same pixels always make the same file.
  if (ours.equals(theirs)) return;
  return await helper.evaluate(
    async ([a, b, noise]) => {
      const read = async (data: string) => {
        const answer = await fetch('data:image/png;base64,' + data);
        const image = await createImageBitmap(await answer.blob());
        const canvas = new OffscreenCanvas(image.width, image.height);
        const context = canvas.getContext('2d')!;
        context.drawImage(image, 0, 0);
        return context.getImageData(0, 0, image.width, image.height);
      };
      const [x, y] = [await read(a!), await read(b!)];
      const width = Math.max(x.width, y.width);
      const height = Math.max(x.height, y.height);
      const at = ({ data, width }: ImageData, left: number, top: number) =>
        left < width
          ? data.subarray(
              (top * width + left) * 4,
              (top * width + left) * 4 + 4
            )
          : undefined;
      /** How far apart two colors are, in steps of 256. */
      const distance = (left: number, top: number) => {
        const [a, b] = [at(x, left, top), at(y, left, top)];
        if (!a || !b || a.length !== b.length) return 256;
        return Math.max(...a.map((part, i) => Math.abs(part - b[i]!)));
      };
      const box: [number, number, number, number] = [width, height, 0, 0];
      let pixels = 0;
      let farthest = 0;
      for (let top = 0; top < height; top++)
        for (let left = 0; left < width; left++) {
          const steps = distance(left, top);
          // The color of an edge can be rounded up in one picture and down in the next.
          if (steps <= 1) continue;
          pixels++;
          farthest = Math.max(farthest, steps);
          box[0] = Math.min(box[0], left);
          box[1] = Math.min(box[1], top);
          box[2] = Math.max(box[2], left + 1);
          box[3] = Math.max(box[3], top + 1);
        }
      const sizes = `${x.width}×${x.height} and ${y.width}×${y.height}`;
      if (pixels <= noise.pixels && farthest <= noise.steps) return;
      return { pixels, box, sizes };
    },
    [ours.toString('base64'), theirs.toString('base64'), NOISE] as const
  );
}
