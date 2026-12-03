/**
 * The words of the conflict banner and the save status, per kind of conflict.
 * Pure — the banner and the top bar render what this returns.
 *
 * Both kinds offer the same two moves under different names: let the disk
 * win (`theirs`) or let the editor win (`mine`). For a file that is gone,
 * "the disk wins" means there is no doc to keep open.
 */

import { isDeletedOnDisk, type DocConflict } from '../state/sync.js';

/** Everything the UI says about one conflict. */
interface ConflictCopy {
  /** Accessible name of the banner. */
  readonly label: string;
  /** What happened, in one sentence. */
  readonly title: string;
  /** What that means for the text in the editor. */
  readonly detail: string;
  /** Button: the disk wins. */
  readonly theirs: string;
  /** Button: the editor wins. */
  readonly mine: string;
  /** The save-status text beside the Save button. */
  readonly status: string;
}

export function conflictCopy(conflict: DocConflict): ConflictCopy {
  if (isDeletedOnDisk(conflict)) {
    return {
      label: 'File missing on disk',
      title: 'This file is gone from disk.',
      detail: 'It was deleted, moved, or renamed. Your text is still open here.',
      theirs: 'Close doc',
      mine: 'Recreate file',
      status: 'missing on disk',
    };
  }
  return {
    label: 'File changed on disk',
    title: 'This file changed on disk.',
    detail: 'Your unsaved edits overlap with the change.',
    theirs: 'Reload theirs',
    mine: 'Keep mine',
    status: 'conflict',
  };
}
