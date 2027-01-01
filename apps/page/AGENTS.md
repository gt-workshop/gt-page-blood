# Working on gt.page

> **This is the original version, in TypeScript, which stays as the reference and doesn't change any more.** Work on [the product in Blood](../../AGENTS.md) instead. What this page says about dialogs, menus, the keyboard and loading states holds there too.

Read [the local setup](README.md) before building. For icons, theme controls, dropdowns, pickers, sidebars or panel motion, use the [gt-page-ui skill](.agents/skills/gt-page-ui/SKILL.md). For dialogs and other pop-ups, also use the [gt-page-dialogs skill](.agents/skills/gt-page-dialogs/SKILL.md).

## Module ownership

- Reserve the root of `src/` for the router and generated route tree. Keep routes thin. Put application controls in `workspace/` and document persistence, import and export in `library/`.
- `editor/` owns the editable UI, shared surfaces, ProseMirror schema and `PageProps`. `grading/` owns the document projection, analysis and worker. The editor can depend on grading. Neither can import the host. Pass host data through props.
- `remix/` owns customization, compilation and the isolated frame. Keep it lazy. Check incoming data at the frame and storage boundaries. Preserve the flat editor and grading source lists used by Studio, the compiler tests and `scripts/vendor.mjs`. A new runtime dependency must also work in preview.
- Import from the defining module. Prefer named exports and string unions. The sandbox loads the default export from `Page.tsx`, and React lazy-loads the defaults from `Frame.tsx` and `Studio.tsx`.
- Give shared types, values and defaults one owner. Handle missing indexed data at trust boundaries. Reserve React effects for synchronization with external systems.

## Keyboard access

Use `Modal` from `editor/Surfaces` for every dialog. It owns the heading, error, buttons, sizes, focus and dismissal. Pass content and behavior as props, with the primary command in `onSubmit`. A dialog that only offers actions has no `command`, and its first row is the submit button. Set `type="button"` on any control you add. Enter must run the primary command on open and respect any control the user tabs to. Mark commands that are hard to undo `destructive`, so focus starts on Cancel and Enter can't confirm them. Pass `invalid` when `error` is about the field. Pass `dirty` when closing would lose substantial input and `busy` while an operation can't be dismissed. Escape otherwise dismisses the dialog and restores focus. No pop-up may shift its layout while open: pass `loading` until its content is ready and `labels` when the command's text changes, and put an error between the content and the buttons, where it may only push the buttons down. Never open a dropdown or picker inside a dialog. List the choices with `ChoiceList`, and keep the command `disabled` until it would change something. Resizing the window must not close a dialog. A failed step stays in its dialog, with an `error` and a way to retry. Cover each new document dialog in `tests/dialogs.test.ts`.

Text fields, selects and menu rows get their border and focus ring from shared rules in `editor/page.css` and `editor/surfaces.css`. Don't override them in a feature stylesheet. Outline controls with `--edge`, and keep `--line` for dividers.

Use `Dropdown`, `ContextMenu` or `Picker` for menus and choices outside dialogs. Check arrow navigation, Enter and Escape with the keyboard alone. Test editor pop-ups in Customize Preview too.

## Loading states

Write short progress labels without a trailing ellipsis. Use `Loading` from `editor/Surfaces` for a subtle shimmer on the text while work is in progress. Keep icons still and labels readable with reduced motion or forced colors.

## Verification

Use the pinned Node and pnpm versions. Run `pnpm check` from the workspace root for typed Oxlint, motion checks, formatting, typechecking, tests and production build. Add behavioral tests in `tests/*.test.ts`. Change source files and regenerate build outputs. Keep unrelated work intact.
