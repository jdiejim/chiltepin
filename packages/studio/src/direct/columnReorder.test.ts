/**
 * Column-aligned lists: a header moves with the cell of every row, and one
 * cell is never moved or removed on its own.
 *
 * Each reorder is applied the way the canvas host commits it and the block is
 * re-validated; the alignment itself is asserted on the data (the value that
 * sat under a header before the move still sits under it after).
 */

import { describe, expect, it } from 'vitest';
import { parseDocument, validateDocument } from 'chiltepin-core';
import { alignedCellFor, columnHeaderIndex, columnSpecFor, reorderColumnSets } from './columnOps.js';
import type { PathSet } from './drag.js';
import { setPathsInSegment } from './host.js';
import { classifyPart, deletablePathFor, planAlignedCellNav } from './partSelect.js';
import { valueAt, parseBlockPath } from './paths.js';

function must<T>(v: T | null | undefined): T {
  if (v === null || v === undefined) throw new Error('expected a value');
  return v;
}

function fixture(kind: string, body: readonly string[]): { data: unknown; apply: (sets: readonly PathSet[]) => string } {
  const source = ['```' + kind, ...body, '```', ''].join('\n');
  const doc = parseDocument(source, 't');
  const seg = doc.segments[0];
  if (seg === undefined || seg.kind === 'markdown') throw new Error('fixture segment missing');
  return { data: seg.data, apply: (sets) => setPathsInSegment(source, doc, 0, sets) };
}

function dataOf(source: string): unknown {
  const seg = parseDocument(source, 't').segments[0];
  if (seg === undefined || seg.kind === 'markdown') throw new Error('expected a typed block');
  return seg.data;
}

function errorsOf(source: string): string[] {
  return validateDocument(parseDocument(source, 't'), 't.md')
    .filter((d) => d.level === 'error')
    .map((d) => `${d.code}: ${d.message}`);
}

const BODIES: Readonly<Record<string, readonly string[]>> = {
  table: [
    'columns: [Item, Q1, Q2]',
    'rows:',
    '  - [{ v: Hardware, group: true }]',
    '  - [Laptops, 10, 12]',
    '  - [Phones, 20]',
    'foot: [Total, 30, 12]',
  ],
  statustable: [
    'columns: [Task, Owner, Note]',
    'rows:',
    '  - { cells: [Ship it, ada, soon], status: in progress, subtasks: [{ cells: [Docs, ada, draft], status: todo }] }',
    '  - { cells: [Review, grace, later], status: todo }',
  ],
  matrix: ['cols: [Read, Write, Admin]', 'rows:', '  - { label: Viewer, cells: [yes, no, no] }', '  - { label: Editor, cells: [yes, yes, no] }'],
  journey: [
    'stages:',
    '  - { label: Discover }',
    '  - { label: Buy }',
    '  - { label: Use }',
    'rows:',
    '  - { label: Actions, cells: [Search, Checkout, Onboard] }',
    'emotion: [3, 4, 5]',
  ],
  heatmap: ['xLabels: [Mon, Tue, Wed]', 'rows:', '  - { label: API, values: [1, 2, 3] }', '  - { label: Web, values: [4, 5, 6] }'],
  storymap: [
    'backbone:',
    '  - { label: Browse }',
    '  - { label: Pay }',
    '  - { label: Track }',
    'slices:',
    '  - { label: MVP, cells: [[Search box], [Card payment], []] }',
    '  - { label: Later, cells: [[Filters], [], [Email updates]] }',
  ],
};

describe('reorderColumnSets — the header and every aligned cell move together', () => {
  for (const kind of Object.keys(BODIES)) {
    it(`${kind}: moving column 0 to the end keeps every value under its header`, () => {
      const f = fixture(kind, must(BODIES[kind]));
      const spec = must(columnSpecFor(kind));
      const before = spec.cellArrays(f.data).map((a) => ({ path: a.path, cells: a.cells.slice(), pad: a.pad }));
      const headers = (valueAt(f.data, [spec.colsPath]) as unknown[]).slice();
      const out = f.apply(must(reorderColumnSets(kind, f.data, 0, 3)));
      expect(errorsOf(out), kind).toEqual([]);
      const after = dataOf(out);
      expect(valueAt(after, [spec.colsPath])).toEqual([headers[1], headers[2], headers[0]]);
      for (const arr of before) {
        const cells = valueAt(after, arr.path) as unknown[];
        // A short row is padded to the column count before it is permuted.
        const padded = arr.cells.slice();
        while (padded.length < 3) padded.push(arr.pad);
        expect(cells, `${kind} ${arr.path.join('.')}`).toEqual([padded[1], padded[2], padded[0]]);
      }
    });
  }

  it('a table group row is one label across the table: it does not move', () => {
    const f = fixture('table', must(BODIES['table']));
    const out = f.apply(must(reorderColumnSets('table', f.data, 0, 3)));
    expect((valueAt(dataOf(out), ['rows', 0]) as unknown[])[0]).toEqual({ v: 'Hardware', group: true });
  });

  it('a no-op move and an unknown kind yield nothing', () => {
    const f = fixture('matrix', must(BODIES['matrix']));
    expect(reorderColumnSets('matrix', f.data, 1, 1)).toBeNull();
    expect(reorderColumnSets('matrix', f.data, 1, 2)).toBeNull();
    expect(reorderColumnSets('matrix', f.data, 5, 0)).toBeNull();
    expect(reorderColumnSets('kanban', f.data, 0, 2)).toBeNull();
  });

  it('untouched lines keep their source text', () => {
    const f = fixture('matrix', must(BODIES['matrix']));
    const out = f.apply(must(reorderColumnSets('matrix', f.data, 0, 2)));
    expect(out).toContain('cols: [ Write, Read, Admin ]');
    expect(out).toContain('  - { label: Viewer, cells: [ no, yes, no ] }');
  });
});

describe('columnHeaderIndex / alignedCellFor', () => {
  it('finds the column a header path (or a leaf inside it) sits under', () => {
    expect(columnHeaderIndex('matrix', 'cols.2')).toBe(2);
    expect(columnHeaderIndex('storymap', 'backbone.1.label')).toBe(1);
    expect(columnHeaderIndex('journey', 'stages.0')).toBe(0);
    expect(columnHeaderIndex('matrix', 'rows.0.cells.1')).toBeNull();
    expect(columnHeaderIndex('kanban', 'columns.0')).toBeNull();
  });

  it('recognises one cell of every aligned list, per kind', () => {
    expect(alignedCellFor('table', 'rows.2.1')).toEqual({ listPath: 'rows.2', index: 1 });
    expect(alignedCellFor('table', 'foot.1')).toEqual({ listPath: 'foot', index: 1 });
    expect(alignedCellFor('statustable', 'rows.0.cells.1')).toEqual({ listPath: 'rows.0.cells', index: 1 });
    expect(alignedCellFor('statustable', 'rows.0.subtasks.1.cells.0')).toEqual({ listPath: 'rows.0.subtasks.1.cells', index: 0 });
    expect(alignedCellFor('matrix', 'rows.1.cells.2')).toEqual({ listPath: 'rows.1.cells', index: 2 });
    expect(alignedCellFor('journey', 'emotion.2')).toEqual({ listPath: 'emotion', index: 2 });
    expect(alignedCellFor('heatmap', 'rows.0.values.3')).toEqual({ listPath: 'rows.0.values', index: 3 });
    expect(alignedCellFor('storymap', 'slices.0.cells.1')).toEqual({ listPath: 'slices.0.cells', index: 1 });
  });

  it('a row, a header, a card inside a cell and other kinds are not cells', () => {
    expect(alignedCellFor('table', 'rows.2')).toBeNull();
    expect(alignedCellFor('table', 'columns.1')).toBeNull();
    expect(alignedCellFor('matrix', 'rows.1.label')).toBeNull();
    expect(alignedCellFor('storymap', 'slices.0.cells.1.0')).toBeNull();
    expect(alignedCellFor('sequence', 'foot.1')).toBeNull();
    expect(alignedCellFor('kanban', 'columns.0.cards.1')).toBeNull();
  });
});

describe('a cell is never deleted or moved on its own', () => {
  const CELLS: ReadonlyArray<readonly [string, string]> = [
    ['table', 'rows.0.1'],
    ['table', 'foot.1'],
    ['statustable', 'rows.0.cells.1'],
    ['statustable', 'rows.0.subtasks.0.cells.1'],
    ['matrix', 'rows.1.cells.2'],
    ['journey', 'rows.0.cells.1'],
    ['journey', 'emotion.1'],
    ['heatmap', 'rows.0.values.2'],
  ];

  it('classifies every aligned cell as a cell (arrows navigate)', () => {
    for (const [kind, path] of CELLS) {
      const cls = classifyPart(kind, path);
      expect(cls.kind === 'cell' || cls.kind === 'table-cell', `${kind} ${path}`).toBe(true);
    }
    expect(classifyPart('table', 'foot.1')).toEqual({ kind: 'cell', listPath: 'foot', index: 1 });
    expect(classifyPart('matrix', 'rows.1.cells.2')).toEqual({ kind: 'cell', listPath: 'rows.1.cells', index: 2 });
  });

  it('Backspace / hover × / the micro-editor tools have nothing to delete on a cell', () => {
    for (const [kind, path] of CELLS) expect(deletablePathFor(kind, path), `${kind} ${path}`).toBeNull();
  });

  it('the ROW a cell sits in, and a card inside a storymap cell, stay deletable', () => {
    expect(deletablePathFor('matrix', 'rows.1.label')).toBe('rows.1');
    expect(deletablePathFor('table', 'rows.1')).toBe('rows.1');
    expect(deletablePathFor('storymap', 'slices.0.cells.1.0')).toBe('slices.0.cells.1.0');
    expect(deletablePathFor('matrix', 'cols.1')).toBe('cols.1');
  });
});

describe('planAlignedCellNav — the cursor moves, the YAML does not', () => {
  const data = dataOf(['```matrix', ...must(BODIES['matrix']), '```', ''].join('\n'));
  const lengthOf = (lp: string): number | null => {
    const v = valueAt(data, parseBlockPath(lp));
    return Array.isArray(v) ? v.length : null;
  };

  it('←→ stay within the row and stop at its edges', () => {
    expect(planAlignedCellNav({ listPath: 'rows.0.cells', index: 1, key: 'ArrowRight', lengthOf })).toBe('rows.0.cells.2');
    expect(planAlignedCellNav({ listPath: 'rows.0.cells', index: 1, key: 'ArrowLeft', lengthOf })).toBe('rows.0.cells.0');
    expect(planAlignedCellNav({ listPath: 'rows.0.cells', index: 2, key: 'ArrowRight', lengthOf })).toBeNull();
    expect(planAlignedCellNav({ listPath: 'rows.0.cells', index: 0, key: 'ArrowLeft', lengthOf })).toBeNull();
  });

  it('↑↓ step to the same list of the neighbouring row', () => {
    expect(planAlignedCellNav({ listPath: 'rows.0.cells', index: 2, key: 'ArrowDown', lengthOf })).toBe('rows.1.cells.2');
    expect(planAlignedCellNav({ listPath: 'rows.1.cells', index: 0, key: 'ArrowUp', lengthOf })).toBe('rows.0.cells.0');
    expect(planAlignedCellNav({ listPath: 'rows.1.cells', index: 0, key: 'ArrowDown', lengthOf })).toBeNull();
    expect(planAlignedCellNav({ listPath: 'rows.0.cells', index: 0, key: 'ArrowUp', lengthOf })).toBeNull();
  });

  it('a list with no row index only moves sideways', () => {
    const foot = (lp: string): number | null => (lp === 'foot' ? 3 : null);
    expect(planAlignedCellNav({ listPath: 'foot', index: 0, key: 'ArrowRight', lengthOf: foot })).toBe('foot.1');
    expect(planAlignedCellNav({ listPath: 'foot', index: 0, key: 'ArrowDown', lengthOf: foot })).toBeNull();
  });
});
