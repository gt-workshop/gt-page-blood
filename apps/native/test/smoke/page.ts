/** Uses GT Page in an app that nobody sees: finds what a screen reader would, and clicks and types there. */
import { tell, until } from './door.ts';

/** Something in the window. The places are in points. */
export type Thing = {
  /** What it is, such as `Button`, what it is called, and what it holds. */
  role: string;
  name: string;
  value: string;
  x: number;
  y: number;
  w: number;
  h: number;
  isOff: boolean;
  hasFocus: boolean;
};

/** The page of the app that keeps its data in this folder. */
export function pageOf(folder: string) {
  const things = async () =>
    JSON.parse(await tell(folder, 'things')) as Thing[];
  const look = async (role: string, name: string) =>
    (await things()).find((one) => one.role === role && one.name === name);
  /** Waits until it is there. */
  const find = (role: string, name: string) =>
    until(`there was the ${role} “${name}”`, () => look(role, name));
  return {
    things,
    look,
    find,
    /** Waits until it isn’t there any more. */
    gone: (role: string, name: string) =>
      until(`the ${role} “${name}” was gone`, async () =>
        (await look(role, name)) ? undefined : true
      ),
    click: async (role: string, name: string) => {
      const { x, y, w, h } = await find(role, name);
      await tell(folder, `click ${x + w / 2} ${y + h / 2}`);
    },
    type: (text: string) => tell(folder, `type ${text}`),
    /** Presses keys together, such as `Shift+Tab`. */
    press: (keys: string) => tell(folder, `key ${keys}`),
  };
}
