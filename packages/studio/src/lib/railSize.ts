/**
 * The left rail's size: how wide the reader drags it, whether it is hidden
 * to the icon strip, and the localStorage that remembers both (safe in
 * private mode). Pure apart from the two storage calls, so the drag rules
 * are tested without a DOM.
 */

/** The rail's width before anyone drags it, in px. */
export const RAIL_DEFAULT = 232;
/** The narrowest open rail: a doc title still fits a line. */
export const RAIL_MIN = 180;
/** The widest open rail: the canvas keeps most of the window. */
export const RAIL_MAX = 420;
/** The hidden rail: the icon strip. */
export const RAIL_MINI = 52;
/** A drag that ends left of this hides the rail (snaps to the strip). */
export const RAIL_SNAP = 120;
/** One arrow-key step on the resize handle, in px. */
export const RAIL_STEP = 16;

export interface RailSize {
  /** The open width, in px (kept while the rail is hidden). */
  readonly width: number;
  /** True when the rail shows only its icon strip. */
  readonly collapsed: boolean;
}

/** `w` kept inside the open range. */
export function clampRail(w: number): number {
  if (!Number.isFinite(w)) return RAIL_DEFAULT;
  return Math.round(Math.min(RAIL_MAX, Math.max(RAIL_MIN, w)));
}

/**
 * Where a drag lands: `x` is the pointer's distance from the rail's left
 * edge. Left of the snap point the rail hides and keeps its last open width;
 * anywhere else it opens at `x`, clamped.
 */
export function dragRail(x: number, prev: RailSize): RailSize {
  if (x < RAIL_SNAP) return { width: prev.width, collapsed: true };
  return { width: clampRail(x), collapsed: false };
}

/** The width the layout gives the rail: the strip when hidden, else the open width. */
export function railWidth(s: RailSize): number {
  return s.collapsed ? RAIL_MINI : clampRail(s.width);
}

const KEY = 'chiltepin-studio-rail';

/** The remembered size, or the default when there is none (or storage is off). */
export function loadRail(): RailSize {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw === null) return { width: RAIL_DEFAULT, collapsed: false };
    const v = JSON.parse(raw) as { width?: unknown; collapsed?: unknown };
    return {
      width: typeof v.width === 'number' ? clampRail(v.width) : RAIL_DEFAULT,
      collapsed: v.collapsed === true,
    };
  } catch {
    return { width: RAIL_DEFAULT, collapsed: false };
  }
}

/** Remembers the size for the next visit. */
export function saveRail(s: RailSize): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify({ width: clampRail(s.width), collapsed: s.collapsed }));
  } catch {
    /* private mode */
  }
}
