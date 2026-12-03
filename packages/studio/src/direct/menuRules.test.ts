/**
 * Occupied cells and two edge-menu rules.
 *
 * - a NEW node never lands on a cell a node already holds (`cellTaken`,
 *   `nearestFreeCell`; the menu's "Insert node here" is disabled there);
 * - an edge `Kind ▸` with no named default offers `Default` (the way back to
 *   a plain edge);
 * - `Reverse` on an ERD relation turns the cardinality with the ends.
 *
 * Menu ops are applied the way the canvas host commits them and the block is
 * re-validated.
 */

import { describe, expect, it } from 'vitest';
import { parseDocument, validateDocument, type Document } from 'chiltepin-core';
import { cellTaken, nearestFreeCell, type OccupiedCell } from './drag.js';
import { setPathsInSegment } from './host.js';
import { flattenMenu, menuFor, targetFor, type MenuCtx, type MenuItem } from './menu.js';

interface Fixture {
  readonly source: string;
  readonly doc: Document;
  readonly data: unknown;
}

function fixture(kind: string, body: readonly string[]): Fixture {
  const source = ['```' + kind, ...body, '```', ''].join('\n');
  const doc = parseDocument(source, 't');
  const seg = doc.segments[0];
  if (seg === undefined || seg.kind === 'markdown') throw new Error('fixture segment missing');
  return { source, doc, data: seg.data };
}

function dataOf(source: string): Record<string, unknown> {
  const seg = parseDocument(source, 't').segments[0];
  if (seg === undefined || seg.kind === 'markdown') throw new Error('expected a typed block');
  return seg.data as Record<string, unknown>;
}

function errorsOf(source: string): string[] {
  return validateDocument(parseDocument(source, 't'), 't.md')
    .filter((d) => d.level === 'error')
    .map((d) => `${d.code}: ${d.message}`);
}

function run(f: Fixture, item: MenuItem | undefined): string {
  if (item?.op === undefined) throw new Error('expected an op item');
  return setPathsInSegment(f.source, f.doc, 0, item.op().map((o) => ({ path: o.path, value: o.value })));
}

const ctxOf = (kind: string, f: Fixture, extra: Partial<MenuCtx> = {}): MenuCtx => ({
  kind,
  data: f.data,
  placements: null,
  grid: null,
  quick: false,
  selected: null,
  ...extra,
});

describe('cellTaken / nearestFreeCell', () => {
  const cells: OccupiedCell[] = [
    { col: 1, row: 1 },
    { col: 2, row: 1, w: 2 }, // holds 2,1 and 3,1
    { col: 1, row: 2 },
  ];

  it('a wide node holds every cell it spans', () => {
    expect(cellTaken(cells, 2, 1)).toBe(true);
    expect(cellTaken(cells, 3, 1)).toBe(true);
    expect(cellTaken(cells, 4, 1)).toBe(false);
    expect(cellTaken(cells, 2, 2)).toBe(false);
  });

  it('a free cell is its own nearest free cell', () => {
    expect(nearestFreeCell(cells, { col: 2, row: 2 }, 4, 3)).toEqual({ col: 2, row: 2 });
  });

  it('an occupied cell yields the closest empty one: same row first, right before left', () => {
    // 3,1 is taken; 4,1 (same row, one step right) beats 3,2 (one step down).
    expect(nearestFreeCell(cells, { col: 3, row: 1 }, 4, 3)).toEqual({ col: 4, row: 1 });
    // 1,1 is taken, the row is full to its right → down before further away.
    expect(nearestFreeCell(cells, { col: 1, row: 1 }, 3, 3)).toEqual({ col: 2, row: 2 });
  });

  it('never leaves the allowed range, and says when the grid is full', () => {
    expect(nearestFreeCell([{ col: 1, row: 1 }], { col: 1, row: 1 }, 1, 1)).toBeNull();
    expect(nearestFreeCell([{ col: 1, row: 1 }], { col: 1, row: 1 }, 2, 1)).toEqual({ col: 2, row: 1 });
  });
});

describe('Insert node here', () => {
  const f = fixture('flow', ['nodes:', '  - { id: a, label: A, col: 1, row: 1 }', '  - { id: b, label: B, col: 2, row: 1 }', 'edges:', '  - a -> b']);
  const grid = {
    placements: [
      { col: 1, row: 1 },
      { col: 2, row: 1 },
    ],
    grid: { cols: 2, rows: 1 },
  };

  it('is disabled on a cell a node already holds', () => {
    const items = menuFor(targetFor('flow', null, { col: 2, row: 1 }), ctxOf('flow', f, grid));
    const insert = items.find((i) => i.label === 'Insert node here');
    expect(insert?.disabled).toBe(true);
    expect(insert?.children).toBeUndefined();
  });

  it('inserts on a free cell, and the block still validates', () => {
    const items = menuFor(targetFor('flow', null, { col: 3, row: 1 }), ctxOf('flow', f, grid));
    const insert = items.find((i) => i.label === 'Insert node here');
    expect(insert?.disabled).toBeUndefined();
    const out = run(f, insert?.children?.[0]);
    expect(errorsOf(out)).toEqual([]);
    expect((dataOf(out)['nodes'] as unknown[])[2]).toMatchObject({ col: 3, row: 1 });
  });
});

describe('edge Kind ▸ Default', () => {
  it('flow: a dashed edge goes back to plain', () => {
    const f = fixture('flow', ['nodes:', '  - { id: a, label: A }', '  - { id: b, label: B }', 'edges:', '  - { from: a, to: b, kind: dashed }']);
    const kinds = menuFor(targetFor('flow', 'edges.0'), ctxOf('flow', f)).find((i) => i.label === 'Kind')?.children ?? [];
    expect(kinds.map((k) => k.label)).toEqual(['Default', 'Error', 'Dashed']);
    expect(kinds.map((k) => k.checked)).toEqual([false, false, true]);
    const out = run(f, kinds[0]);
    expect(errorsOf(out)).toEqual([]);
    expect((dataOf(out)['edges'] as unknown[])[0]).toEqual({ from: 'a', to: 'b' });
  });

  it('a plain edge shows Default as the current kind', () => {
    const f = fixture('flow', ['nodes:', '  - { id: a, label: A }', '  - { id: b, label: B }', 'edges:', '  - a -> b']);
    const kinds = menuFor(targetFor('flow', 'edges.0'), ctxOf('flow', f)).find((i) => i.label === 'Kind')?.children ?? [];
    expect(kinds[0]).toMatchObject({ label: 'Default', checked: true });
  });

  it('a kind whose enum names its default (block: solid) needs no extra item', () => {
    const f = fixture('block', ['nodes:', '  - { id: a, name: A }', '  - { id: b, name: B }', 'edges:', '  - a -> b']);
    const kinds = menuFor(targetFor('block', 'edges.0'), ctxOf('block', f)).find((i) => i.label === 'Kind')?.children ?? [];
    expect(kinds.map((k) => k.label)).not.toContain('Default');
    expect(kinds[0]).toMatchObject({ label: 'Solid', checked: true });
  });
});

describe('Reverse on an ERD relation', () => {
  const erd = (card: string): Fixture =>
    fixture('erd', [
      'entities:',
      '  - name: users',
      '    columns:',
      '      - id uuid pk',
      '  - name: orders',
      '    columns:',
      '      - id uuid pk',
      'relations:',
      `  - { from: users, to: orders, card: "${card}", label: places }`,
    ]);

  const reversed = (card: string): Record<string, unknown> => {
    const f = erd(card);
    const item = flattenMenu(menuFor(targetFor('erd', 'relations.0'), ctxOf('erd', f))).find((i) => i.label === 'Reverse');
    const out = run(f, item);
    expect(errorsOf(out)).toEqual([]);
    return (dataOf(out)['relations'] as Array<Record<string, unknown>>)[0] as Record<string, unknown>;
  };

  it('one-to-many read from the other end is many-to-one — the same fact', () => {
    expect(reversed('1:N')).toMatchObject({ from: 'orders', to: 'users', card: 'N:1', label: 'places' });
    expect(reversed('N:1')).toMatchObject({ from: 'orders', to: 'users', card: '1:N' });
  });

  it('a symmetric cardinality stays as written', () => {
    expect(reversed('1:1')).toMatchObject({ from: 'orders', to: 'users', card: '1:1' });
    expect(reversed('N:M')).toMatchObject({ from: 'orders', to: 'users', card: 'N:M' });
  });

  it('a flow edge has no cardinality: only the ends swap', () => {
    const f = fixture('flow', ['nodes:', '  - { id: a, label: A }', '  - { id: b, label: B }', 'edges:', '  - a -> b: go']);
    const item = flattenMenu(menuFor(targetFor('flow', 'edges.0'), ctxOf('flow', f))).find((i) => i.label === 'Reverse');
    const out = run(f, item);
    expect((dataOf(out)['edges'] as unknown[])[0]).toEqual({ from: 'b', to: 'a', label: 'go' });
  });
});
