/**
 * DOM guards shared by the global keyboard handlers. Written against duck
 * types (tagName / isContentEditable) so they are unit-testable without a DOM.
 */

/** True when a keystroke targeted an editable control (input/textarea/select/contenteditable). */
export function isEditableTarget(target: EventTarget | null): boolean {
  if (target === null || typeof target !== 'object') return false;
  const el = target as { tagName?: unknown; isContentEditable?: unknown };
  const tag = typeof el.tagName === 'string' ? el.tagName.toUpperCase() : '';
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return el.isContentEditable === true;
}

/** `target.closest(selector) !== null`, against a duck type (no DOM needed). */
function within(target: EventTarget | null, selector: string): boolean {
  if (target === null || typeof target !== 'object') return false;
  const closest = (target as { closest?: unknown }).closest;
  if (typeof closest !== 'function') return false;
  return (closest as (this: unknown, s: string) => unknown).call(target, selector) !== null;
}

/**
 * Things that act on ⏎ themselves: a focused button or link activates, and a
 * dialog, popover, or menu owns the keys pressed inside it.
 */
const OWNS_ENTER =
  'button, a[href], summary, [role="button"], [role="option"], [role="menuitem"], [role="tab"], ' +
  '[role="dialog"], [role="alertdialog"], [role="menu"]';

/**
 * True while a store-driven overlay owns the keyboard: the delete popover,
 * the review dialog, the insert picker, or the import dialog. Canvas-level
 * key handlers stand down for all of them.
 */
export function overlayOwnsKeys(ui: {
  readonly pendingDelete: unknown;
  readonly review: unknown;
  readonly picker: unknown;
  readonly pendingImport: unknown;
}): boolean {
  return (
    ui.pendingDelete !== null || ui.review !== null || ui.picker !== null || ui.pendingImport !== null
  );
}

/**
 * Whether ⏎ should open the selected block's editor. It must not when an
 * overlay owns the keyboard, or when the key was pressed on something that
 * handles ⏎ itself — otherwise the canvas swallows the keystroke a focused
 * Cancel button, library card, or menu item was about to act on.
 */
export function shouldEditOnEnter(
  e: {
    readonly key: string;
    readonly metaKey: boolean;
    readonly ctrlKey: boolean;
    readonly altKey: boolean;
    readonly shiftKey: boolean;
    readonly target: EventTarget | null;
  },
  overlayOpen: boolean,
): boolean {
  if (e.key !== 'Enter' || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return false;
  if (overlayOpen) return false;
  return !isEditableTarget(e.target) && !within(e.target, OWNS_ENTER);
}

/**
 * True when a click landed on a block's floating toolbar. The toolbar acts on
 * the block; it is not a click on the block's text, so it never starts
 * in-place prose editing.
 */
export function isToolbarTarget(target: EventTarget | null): boolean {
  return within(target, '.stu-blocktools');
}

/**
 * The slash-command guard: `/` (no modifiers) pressed outside any editable
 * control should open the insert palette.
 */
export function shouldOpenSlash(e: {
  readonly key: string;
  readonly metaKey: boolean;
  readonly ctrlKey: boolean;
  readonly altKey: boolean;
  readonly target: EventTarget | null;
}): boolean {
  if (e.key !== '/') return false;
  if (e.metaKey || e.ctrlKey || e.altKey) return false;
  return !isEditableTarget(e.target);
}
