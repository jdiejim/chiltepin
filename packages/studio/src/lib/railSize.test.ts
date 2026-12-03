import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  clampRail,
  dragRail,
  loadRail,
  RAIL_DEFAULT,
  RAIL_MAX,
  RAIL_MIN,
  RAIL_MINI,
  railWidth,
  saveRail,
} from './railSize.js';

describe('rail size', () => {
  it('a drag opens the rail at the pointer, inside the open range', () => {
    const prev = { width: RAIL_DEFAULT, collapsed: false };
    expect(dragRail(300, prev)).toEqual({ width: 300, collapsed: false });
    expect(dragRail(150, prev)).toEqual({ width: RAIL_MIN, collapsed: false });
    expect(dragRail(900, prev)).toEqual({ width: RAIL_MAX, collapsed: false });
  });

  it('a drag past the snap hides the rail and keeps its last open width', () => {
    expect(dragRail(80, { width: 300, collapsed: false })).toEqual({ width: 300, collapsed: true });
    // Dragging back out of the strip opens it again.
    expect(dragRail(260, { width: 300, collapsed: true })).toEqual({ width: 260, collapsed: false });
  });

  it('a hidden rail lays out as the icon strip', () => {
    expect(railWidth({ width: 300, collapsed: true })).toBe(RAIL_MINI);
    expect(railWidth({ width: 300, collapsed: false })).toBe(300);
    expect(clampRail(Number.NaN)).toBe(RAIL_DEFAULT);
  });
});

describe('rail size storage', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('round-trips the width and the hidden flag, and clamps what it reads', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => void store.set(k, v),
      },
    });
    expect(loadRail()).toEqual({ width: RAIL_DEFAULT, collapsed: false });
    saveRail({ width: 333, collapsed: true });
    expect(loadRail()).toEqual({ width: 333, collapsed: true });
    store.set('chiltepin-studio-rail', JSON.stringify({ width: 9999 }));
    expect(loadRail()).toEqual({ width: RAIL_MAX, collapsed: false });
  });

  it('falls back to the default when storage throws (private mode)', () => {
    vi.stubGlobal('window', {
      localStorage: {
        getItem: () => {
          throw new Error('blocked');
        },
        setItem: () => {
          throw new Error('blocked');
        },
      },
    });
    expect(loadRail()).toEqual({ width: RAIL_DEFAULT, collapsed: false });
    expect(() => saveRail({ width: 300, collapsed: false })).not.toThrow();
  });
});
