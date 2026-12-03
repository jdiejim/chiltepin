/**
 * Block-level actions shared by the canvas toolbar, the Insert Menu, the
 * slash command, the in-place paragraph editor, and the check popover — thin
 * wrappers over store.applyOp with core edit ops.
 */

import {
  insertBlock,
  insertProse,
  removeSegment,
  replaceProse,
  templateBody,
  type BlockType,
} from 'chiltepin-core';
import { derive } from '../state/derive.js';
import { useStudio } from '../state/store.js';
import { emitTourAction } from '../tour/bus.js';
import type { CheckRow } from './checkView.js';
import { proseCommitTarget } from './proseDraft.js';

/**
 * Inserts `type`'s starter template at gap `index`, selects it, and opens the
 * Edit Sheet so the user lands in "fill it out" mode. `body` overrides the
 * default starter template (alias hits pass a patched body, e.g. `chart`
 * with `kind: waterfall`). `opts.openSheet: false` skips the sheet — file
 * imports insert an already-filled block, so there is nothing to fill in.
 */
export function insertBlockAt(
  index: number,
  type: BlockType,
  body?: string,
  opts: { readonly openSheet?: boolean } = {},
): void {
  const s = useStudio.getState();
  const raw = body ?? templateBody(type);
  const ok = s.applyOp((src, doc) => insertBlock(src, doc, index, type, raw), index);
  if (ok) {
    if (opts.openSheet !== false) s.openSheet(index, true); // fresh: keyboard-first fill-in mode
    emitTourAction('insert');
  }
}

/**
 * Duplicates the segment at `index` right below itself and selects the copy.
 *
 * A duplicated paragraph has no index of its own: nothing separates two prose
 * runs, so the copy joins the original in ONE segment. The selection stays on
 * that segment — `index + 1` would be the next block, and a follow-up ⌫ would
 * delete the wrong thing.
 */
export function duplicateSegment(index: number): void {
  const s = useStudio.getState();
  const slug = s.currentSlug;
  const seg = slug === null ? undefined : derive(s.source, slug).doc.segments[index];
  const prose = seg?.kind === 'markdown';
  s.applyOp(
    (src, doc) => {
      const target = doc.segments[index];
      if (target === undefined) throw new RangeError(`no segment ${index}`);
      return target.kind === 'markdown'
        ? insertProse(src, doc, index + 1, target.text)
        : insertBlock(src, doc, index + 1, target.kind, target.raw);
    },
    prose ? index : index + 1,
  );
}

/**
 * Commits an in-place paragraph edit: `initial` is the paragraph's text when
 * the editor opened on segment `index`, `value` what the author left in it.
 *
 * @returns `true` when the editor can close (written, or nothing to write);
 *   `false` when the text was NOT written and the editor must stay open so
 *   the author still has it — the paragraph is no longer there to replace
 *   (`proseCommitTarget`), or the edit op failed. A toast says which.
 */
export function commitProseEdit(index: number, initial: string, value: string): boolean {
  if (value === initial) return true;
  const s = useStudio.getState();
  if (s.currentSlug === null) return true;
  const { doc } = derive(s.source, s.currentSlug);
  const target = proseCommitTarget(doc.segments, index, initial);
  if (target === null) {
    s.toast('This paragraph changed while you edited it. Copy your text, then press Esc.', 'error');
    return false;
  }
  // An emptied paragraph leaves no segment behind: drop the selection rather
  // than let it rest on whichever block slides into the index.
  const select = value.trim() === '' ? null : target;
  return s.applyOp((src, d) => replaceProse(src, d, target, value), select);
}

/**
 * The check popover's "Open field →" / "Open block →": brings the canvas
 * forward first (the row can be clicked while presenting — the sheet must
 * not open over the deck, and a paragraph can only be selected on the
 * canvas), then opens the block's sheet on the field, or selects the
 * paragraph.
 *
 * @returns The segment to scroll into view, or `null` when the row has none.
 */
export function openCheckRow(row: Pick<CheckRow, 'segIndex' | 'segKind' | 'field'>): number | null {
  if (row.segIndex === null) return null;
  const s = useStudio.getState();
  if (s.mode !== 'edit') s.setMode('edit');
  if (row.segKind === 'markdown') s.select(row.segIndex);
  else s.openSheet(row.segIndex, false, row.field ?? undefined);
  return row.segIndex;
}

/** Moves the segment one slot up (guarded — nothing moves above the meta cover). */
export function moveSegmentUp(index: number): void {
  useStudio.getState().moveBlock(index, index - 1);
}

/** Moves the segment one slot down (guarded). */
export function moveSegmentDown(index: number): void {
  useStudio.getState().moveBlock(index, index + 2);
}

/** Deletes the segment. */
export function deleteSegment(index: number): void {
  useStudio.getState().applyOp((src, doc) => removeSegment(src, doc, index), null);
}
