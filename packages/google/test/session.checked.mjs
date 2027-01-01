// What the original's tests import in place of its own session.
import { checked, sessionOf } from './session.mjs';

export { canEdit, localTabContent } from './session.mjs';
export const GoogleSession = sessionOf(checked);
