// The phones and tablets on which a scene can be played that was written for a mouse. ./finger.mjs says how.
export const DEVICES = {
  phone: { size: [390, 844], system: 'iphone' },
  'small phone': { size: [360, 740], system: 'android' },
  tablet: { size: [820, 1180], system: 'ipad' },
  'wide tablet': { size: [1180, 820], system: 'ipad' },
};

/** Scenes that are about a computer, or about a window of a certain size, say nothing new on a phone. */
const canBeTouched = ({ app, phone, size, system }) =>
  !app && !phone && !size && !system;

/** The scenes that make sense on a device, as scenes of their own. */
export function on(name, scenes) {
  const device = DEVICES[name];
  if (!device)
    throw new Error(
      `There is no “${name}”, only ${Object.keys(DEVICES).join(', ')}`
    );
  return scenes.filter(canBeTouched).map((scene) => ({
    ...scene,
    device,
    group: `${scene.group} on a ${name}`,
  }));
}
