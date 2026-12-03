/**
 * Pure sync/guard decision logic — extracted from the store so the rules are
 * unit-testable without a network or a zustand instance: SSE `fs` event
 * handling, the meta-block move guard, the stale-tab version compare, where a
 * segment sits after an edit, and what counts as unsaved work.
 */

import type { Segment } from 'chiltepin-core';

/**
 * What stands between the editor's text and the disk for the open doc:
 *
 * - the file CHANGED under unsaved edits — the disk's hash and source ride
 *   along so the banner can offer them; or
 * - the file is GONE (deleted, moved, or renamed) — there is nothing on disk
 *   to offer, only the choice to write the editor's text back or let go.
 */
export type DocConflict =
  | { readonly currentHash: string; readonly currentSource: string }
  | { readonly deleted: true };

/** True for the "file is gone from disk" conflict. */
export function isDeletedOnDisk(
  conflict: DocConflict | null,
): conflict is { readonly deleted: true } {
  return conflict !== null && 'deleted' in conflict;
}

/** What the store should do about the open doc when an `fs` event arrives. */
type FsDecision =
  /** Event has no slug — refetch the current doc AND the doc list. */
  | 'refetch-all'
  /** A different doc changed — just refresh the doc list. */
  | 'refresh-list'
  /** Our own save echoed back — nothing to do for the open doc. */
  | 'ignore-echo'
  /** The open doc changed on disk and we have no local edits — refetch quietly. */
  | 'silent-refetch'
  /** The open doc changed on disk under our unsaved edits — surface a conflict. */
  | 'conflict';

/** The slice of store state the decision depends on. */
interface FsDecisionState {
  readonly currentSlug: string | null;
  readonly baseHash: string | null;
  readonly dirty: boolean;
}

/**
 * Decides how to react to an `fs` event.
 *
 * Order matters: the own-echo check (event hash === our base hash) wins even
 * when `dirty` — our save landing on disk while we kept typing is not a
 * conflict, the base is still ours.
 */
export function decideFsEvent(
  ev: { readonly slug?: string; readonly hash?: string },
  state: FsDecisionState,
): FsDecision {
  if (ev.slug === undefined) return 'refetch-all';
  if (state.currentSlug === null || ev.slug !== state.currentSlug) return 'refresh-list';
  if (ev.hash !== undefined && state.baseHash !== null && ev.hash === state.baseHash) {
    return 'ignore-echo';
  }
  if (!state.dirty) return 'silent-refetch';
  return 'conflict';
}

/**
 * Whether moving segment `from` to gap `to` is allowed. The meta block is the
 * document cover — it stays the first segment: it never moves, and nothing
 * moves above it. No-op moves (`to` at or right after `from`) are rejected too.
 *
 * @param kinds - Segment kinds in document order.
 * @param from - Index of the segment being moved.
 * @param to - Target GAP index (0 … kinds.length).
 */
export function canMoveSegment(kinds: readonly string[], from: number, to: number): boolean {
  if (from < 0 || from >= kinds.length || to < 0 || to > kinds.length) return false;
  if (to === from || to === from + 1) return false;
  if (kinds[from] === 'meta') return false;
  if (to === 0 && kinds[0] === 'meta') return false;
  return true;
}

/**
 * The index the segment moved by `moveSegment(…, from, to)` ends up at.
 *
 * It is counted from the side of the gap the move leaves alone: everything
 * above gap `to` on a move up, everything below it on a move down. Plain
 * `to` / `to - 1` arithmetic is wrong whenever prose runs merge — a block
 * taken from between two runs leaves one segment where there were two, and a
 * moved run joins a run it lands next to.
 *
 * @param before - Segments before the move.
 * @param after - Segments of the moved document.
 */
export function movedIndex(
  before: readonly Segment[],
  after: readonly Segment[],
  from: number,
  to: number,
): number {
  const prose = before[from]?.kind === 'markdown';
  if (to < from) {
    // A run moved up against the run above it becomes part of that run.
    return prose && before[to - 1]?.kind === 'markdown' ? to - 1 : to;
  }
  const below = before.length - to;
  // A run moved down against the run below it becomes part of that run.
  const joinsBelow = prose && before[to]?.kind === 'markdown';
  return after.length - below - (joinsBelow ? 0 : 1);
}

/** What makes a segment the same segment across an edit: its kind and its text. */
function sameContent(a: Segment, b: Segment): boolean {
  if (a.kind === 'markdown') return b.kind === 'markdown' && a.text === b.text;
  return b.kind === a.kind && b.raw === a.raw;
}

/**
 * Where the segment at `index` of `before` sits in `after`, or `null` when it
 * is gone. An edit that moves, inserts, or removes OTHER segments shifts the
 * index; this follows the segment by content. Two identical segments are
 * told apart by distance: the one nearest the old index wins.
 */
export function followSegment(
  before: readonly Segment[],
  after: readonly Segment[],
  index: number,
): number | null {
  const seg = before[index];
  if (seg === undefined) return null;
  let best: number | null = null;
  after.forEach((candidate, i) => {
    if (!sameContent(seg, candidate)) return;
    if (best === null || Math.abs(i - index) < Math.abs(best - index)) best = i;
  });
  return best;
}

/**
 * Whether closing or reloading the tab now would lose work: edits not yet
 * written, or a draft still open in the Edit Sheet or a paragraph.
 */
export function hasUnsavedWork(state: {
  readonly dirty: boolean;
  readonly sheet: number | null;
  readonly sheetDirty: boolean;
  readonly proseDirty: boolean;
}): boolean {
  return state.dirty || (state.sheet !== null && state.sheetDirty) || state.proseDirty;
}

/**
 * Whether a freshly fetched server version means this tab is running a stale
 * SPA build (→ offer a reload). Null/empty on either side means "unknown" —
 * never prompt on incomplete information.
 */
export function versionChanged(baseline: string | null, latest: string | null): boolean {
  return (
    baseline !== null && baseline !== '' && latest !== null && latest !== '' && baseline !== latest
  );
}
