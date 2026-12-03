/**
 * Where an in-place prose edit may be written — the backstop behind the
 * store's `proseDirty` hold.
 *
 * A paragraph editor remembers the segment INDEX it opened on. While its
 * draft differs, the store holds external changes back, so that index stays
 * true. This is the second line of defence for anything that still replaces
 * the document under an open editor: the edit goes to the paragraph the
 * author was editing, found by its original text, or nowhere.
 */

import type { Segment } from 'chiltepin-core';

/**
 * The segment an edit that started from `initial` at `index` should replace.
 *
 * @returns `index` when that paragraph is unchanged; the paragraph's new
 *   index when it only moved (exactly one prose run still holds `initial`);
 *   `null` when it was rewritten or removed — writing by index then would put
 *   the author's text over a different paragraph.
 */
export function proseCommitTarget(
  segments: readonly Segment[],
  index: number,
  initial: string,
): number | null {
  const holdsInitial = (seg: Segment | undefined): boolean =>
    seg !== undefined && seg.kind === 'markdown' && seg.text === initial;
  if (holdsInitial(segments[index])) return index;
  const matches = segments.flatMap((seg, i) => (holdsInitial(seg) ? [i] : []));
  return matches.length === 1 ? (matches[0] ?? null) : null;
}
