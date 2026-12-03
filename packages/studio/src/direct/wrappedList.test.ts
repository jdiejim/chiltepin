/**
 * Reorder drags over lists that WRAP into lines (a team's card grid, a stat
 * row that breaks): the insertion gap is found on the line under the pointer.
 *
 * The boxes below are the measured layout of a six-member `team` block at
 * the canvas width (three columns, two rows) — the layout the single-axis
 * rule got wrong for every cross-row drag.
 */

import { describe, expect, it } from 'vitest';
import {
  applyReorder,
  dominantAxis,
  listAxis,
  wrappedInsertion,
  wrappedLayout,
  type Box,
  type WrappedLayout,
} from './drag.js';

const W = 250;
const H = 100;
const card = (left: number, top: number): Box => ({ left, top, width: W, height: H });
/** A B C / D E F */
const GRID: readonly Box[] = [card(0, 0), card(263, 0), card(527, 0), card(0, 113), card(263, 113), card(527, 113)];
const NAMES = ['A', 'B', 'C', 'D', 'E', 'F'];

function must<T>(v: T | null): T {
  if (v === null) throw new Error('expected a value');
  return v;
}

function drop(from: number, px: number, py: number): string {
  const layout: WrappedLayout = must(wrappedLayout(GRID));
  const { gap } = wrappedInsertion(GRID, layout, px, py);
  return (applyReorder(NAMES, from, gap) ?? NAMES).join(' ');
}

describe('wrappedLayout', () => {
  it('reads a card grid as rows, in reading order', () => {
    const layout = must(wrappedLayout(GRID));
    expect(layout.axis).toBe('x');
    expect(layout.lines.map((l) => [l.start, l.end])).toEqual([
      [0, 3],
      [3, 6],
    ]);
  });

  it('a short last row is still a row', () => {
    const layout = must(wrappedLayout(GRID.slice(0, 4)));
    expect(layout.lines.map((l) => [l.start, l.end])).toEqual([
      [0, 3],
      [3, 4],
    ]);
  });

  it('a two-column grid that is taller than wide is still rows', () => {
    const tall = [0, 113, 226, 339].flatMap((top) => [card(0, top), card(263, top)]);
    // The spread of the centres says "y"; the reading order says rows.
    expect(dominantAxis(tall)).toBe('y');
    expect(must(wrappedLayout(tall)).axis).toBe('x');
    expect(listAxis(tall)).toBe('x');
  });

  it('a list that fills columns top to bottom is read as columns', () => {
    const cols = [card(0, 0), card(0, 113), card(0, 226), card(263, 0), card(263, 113)];
    const layout = must(wrappedLayout(cols));
    expect(layout.axis).toBe('y');
    expect(layout.lines.map((l) => [l.start, l.end])).toEqual([
      [0, 3],
      [3, 5],
    ]);
  });

  it('a plain row and a plain column are not wrapped: the single-axis rules apply', () => {
    expect(wrappedLayout(GRID.slice(0, 3))).toBeNull();
    expect(wrappedLayout([card(0, 0), card(0, 113), card(0, 226)])).toBeNull();
    expect(wrappedLayout([])).toBeNull();
    expect(listAxis(GRID.slice(0, 3))).toBe('x');
    expect(listAxis([card(0, 0), card(0, 113), card(0, 226)])).toBe('y');
  });

  it('a box that CONTAINS the next ones (a sequence frame) is not a line of them', () => {
    const frame: Box = { left: 40, top: 100, width: 500, height: 160 };
    const row = (top: number): Box => ({ left: 80, top, width: 300, height: 30 });
    expect(wrappedLayout([row(40), frame, row(130), row(190), row(280)])).toBeNull();
  });
});

describe('wrappedInsertion — the drop lands where the pointer is', () => {
  it('F dropped just left of D goes before D, not to the front of the list', () => {
    expect(drop(5, 6, 163)).toBe('A B C F D E');
  });

  it('D dropped between A and B goes between them', () => {
    expect(drop(3, 256, 50)).toBe('A D B C E F');
  });

  it('B dropped between D and E moves down a row', () => {
    expect(drop(1, 256, 163)).toBe('A C D B E F');
  });

  it('a drop past the end of a row goes after its last item', () => {
    expect(drop(0, 900, 50)).toBe('B C A D E F');
    expect(drop(0, 900, 163)).toBe('B C D E F A');
  });

  it('a pointer between or outside the rows takes the nearest row', () => {
    expect(drop(5, 6, -40)).toBe('F A B C D E'); // above the grid → first row
    expect(drop(0, 900, 400)).toBe('B C D E F A'); // below the grid → last row
    expect(drop(5, 6, 104)).toBe('F A B C D E'); // in the gutter, nearer the first row
    expect(drop(5, 6, 110)).toBe('A B C F D E'); // in the gutter, nearer the second
  });

  it('the indicator spans the pointer row only', () => {
    const layout = must(wrappedLayout(GRID));
    const { indicator } = wrappedInsertion(GRID, layout, 256, 163);
    expect(indicator.top).toBe(113 - 4);
    expect(indicator.height).toBe(H + 8);
    expect(indicator.width).toBe(3);
    // Midway between D's right edge and E's left edge.
    expect(indicator.left).toBeCloseTo((W + 263) / 2 - 1.5);
  });
});
