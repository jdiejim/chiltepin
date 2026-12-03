/**
 * What the save status beside the Save button is about — one word the top
 * bar turns into text and the stylesheet keys on (`data-state`).
 *
 * Narrow windows have no room for "saved 6m ago", so the stylesheet hides
 * the status there — except in the three states the author must not miss:
 * unsaved edits, a write on the wire, and a conflict with the disk.
 */

/** The four things the status can be about. */
type SaveState = 'conflict' | 'saving' | 'dirty' | 'saved';

/**
 * The state the status reports. Precedence: a conflict outranks a write on
 * the wire, which outranks unsaved edits; a doc with none of them is saved.
 */
export function saveState(s: {
  readonly conflict: unknown;
  readonly saving: boolean;
  readonly dirty: boolean;
}): SaveState {
  if (s.conflict !== null) return 'conflict';
  if (s.saving) return 'saving';
  return s.dirty ? 'dirty' : 'saved';
}
