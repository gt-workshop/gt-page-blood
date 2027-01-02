// What somebody does with dialogs, lists, fields and bars, also with fingers, does the same in Chrome and in our own window:
// see played.mjs. What somebody selects is in selection.test.mjs.
// To play it, or only some sessions of it:
//   WINDOW_ONLY=<a part of their names> pnpm alone view.native node --test packages/view/native/test/window.test.mjs
// Without `pnpm alone` the window is made with Blood's own `ui` instead of ours, and a few pictures differ.
import { seedsOr } from '../../../../tools/bloodjs/test/seeds.mts';
import { aim } from './aims.mjs';
import { sessions as bars } from './bars.mjs';
import { sessions as behaviors } from './behaviors.mjs';
import { sessions as controls } from './controls.mjs';
import { sessions as fields } from './fields.mjs';
import { sessions as fingers } from './fingers.mjs';
import { sessions as forms } from './forms.mjs';
import { page } from './places.mjs';
import { play, playSeeds } from './played.mjs';
import { sessions as pulls } from './pulls.mjs';
import { sessions as scrolls } from './scrolls.mjs';
import { sessions as selects } from './selects.mjs';
import { sessions as sizes } from './sizes.mjs';
import { sessions as sliders } from './sliders.mjs';
import { stay } from './stays.mjs';

play('dialogs, menus, windows beside a text and drags', behaviors);
play('the list of a select', selects);
play('the cross of a search field and the corner of a long one', controls);
play('what is undone in a field', fields);
play('forms that are not right yet', forms);
play('what scrolls in a field and around it', scrolls);
playSeeds(
  'what stays in sight in a list that changes',
  () => seedsOr(1, 40),
  stay
);
play('sliders', sliders);
play('fingers on a touch screen', fingers);
play('what fingers pull', pulls);
playSeeds(
  'fingers on small things and just beside them',
  () => seedsOr(1, 20),
  aim
);
play('sizes that change', sizes);
for (const pixels of [1.25, 1.5, 2])
  playSeeds(
    `places by chance with ${pixels} pixels to a point`,
    () => seedsOr(1, 40),
    (seed) => page(seed, pixels)
  );
play('bars that stay beside what is scrolled', bars);
