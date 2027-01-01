/** How many pixels of two pictures differ, and where. */
import type { Page } from 'playwright-core';

export type Difference = {
  pixels: number;
  /** The part of the picture that holds them all: left, top, right and bottom. */
  box: [number, number, number, number];
  sizes: string;
};

/** `helper` is any page, whose browser reads the pictures. */
export async function difference(
  helper: Page,
  ours: Buffer,
  theirs: Buffer
): Promise<Difference | undefined> {
  // The same pixels always make the same file.
  if (ours.equals(theirs)) return;
  return await helper.evaluate(
    async ([a, b]) => {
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
      // Chrome can round the color of an edge up in one picture and down in the next.
      const isSame = (left: number, top: number) => {
        const [a, b] = [at(x, left, top), at(y, left, top)];
        return (
          a?.length === b?.length &&
          a?.every((part, i) => Math.abs(part - b![i]!) <= 1)
        );
      };
      const box: [number, number, number, number] = [width, height, 0, 0];
      let pixels = 0;
      for (let top = 0; top < height; top++)
        for (let left = 0; left < width; left++) {
          if (isSame(left, top)) continue;
          pixels++;
          box[0] = Math.min(box[0], left);
          box[1] = Math.min(box[1], top);
          box[2] = Math.max(box[2], left + 1);
          box[3] = Math.max(box[3], top + 1);
        }
      const sizes = `${x.width}×${x.height} and ${y.width}×${y.height}`;
      return pixels ? { pixels, box, sizes } : undefined;
    },
    [ours.toString('base64'), theirs.toString('base64')]
  );
}
