import { describe, expect, it } from 'vitest';
import { parseDocument, validateDocument } from 'chiltepin-core';
import { deletePathInBody, setPathsInBody } from '../direct/host.js';
import {
  emptyRow,
  gridAddColumnSets,
  gridAppendRowSet,
  gridCellSet,
  gridColCount,
  gridEnterAction,
  gridInsertColumn,
  gridRemoveColumn,
  gridRemoveColumnSets,
  isEmptyGridRow,
  padRow,
} from './grid.js';

const columns = ['Region', { label: 'p50', align: 'r' }, 'p99'];
const rows = [
  ['us-east', 12, { v: 40, tone: 'warn' }],
  ['eu-west', 9], // ragged: one cell short
  ['ap-south', 14, 33, 'extra-tail'], // one cell PAST the columns
];

describe('gridColCount / padRow / emptyRow', () => {
  it('column count follows columns when present, else the widest row', () => {
    expect(gridColCount(columns, rows)).toBe(3);
    expect(gridColCount(undefined, rows)).toBe(4);
    expect(gridColCount([], [])).toBe(0);
  });

  it('padRow fills with empty strings and never truncates', () => {
    expect(padRow(['a'], 3)).toEqual(['a', '', '']);
    expect(padRow(['a', 'b', 'c', 'd'], 2)).toEqual(['a', 'b', 'c', 'd']);
  });

  it('emptyRow yields at least one cell', () => {
    expect(emptyRow(0)).toEqual(['']);
    expect(emptyRow(3)).toEqual(['', '', '']);
  });
});

describe('column ops — compound columns+rows consistency (v8 padding semantics)', () => {
  it('insert pads ragged rows so the new cell lands at the same visual column', () => {
    const { columns: cols, rows: rs } = gridInsertColumn(columns, rows, 2);
    expect(cols).toEqual(['Region', { label: 'p50', align: 'r' }, '', 'p99']);
    expect(rs[0]).toEqual(['us-east', 12, '', { v: 40, tone: 'warn' }]);
    // The short row is padded up to the insertion point first.
    expect(rs[1]).toEqual(['eu-west', 9, '']);
    // Tail cells past the column count keep their positions.
    expect(rs[2]).toEqual(['ap-south', 14, '', 33, 'extra-tail']);
  });

  it('append at the end grows every row', () => {
    const { columns: cols, rows: rs } = gridInsertColumn(columns, rows, 3);
    expect(cols).toHaveLength(4);
    expect(rs[1]).toEqual(['eu-west', 9, '', '']);
  });

  it('remove drops the same index from columns and every row (short rows padded first)', () => {
    const { columns: cols, rows: rs } = gridRemoveColumn(columns, rows, 1);
    expect(cols).toEqual(['Region', 'p99']);
    expect(rs[0]).toEqual(['us-east', { v: 40, tone: 'warn' }]);
    expect(rs[1]).toEqual(['eu-west', '']); // padded, then column 1 removed
    expect(rs[2]).toEqual(['ap-south', 33, 'extra-tail']);
  });

  it('remove out of range is a no-op copy; headerless grids keep columns null', () => {
    expect(gridRemoveColumn(columns, rows, 9).columns).toEqual(columns);
    const res = gridInsertColumn(undefined, rows, 1);
    expect(res.columns).toBeNull();
    expect(res.rows[1]).toEqual(['eu-west', '', 9]);
  });
});

describe('gridEnterAction — the v6 rhythm, cell-wise', () => {
  const grid = [
    ['a', 'b'],
    ['c', ''],
  ];

  it('advances to the next cell, then wraps to the next row', () => {
    expect(gridEnterAction({ rows: grid, row: 0, col: 0, colCount: 2 })).toEqual({
      kind: 'advance',
      row: 0,
      col: 1,
    });
    expect(gridEnterAction({ rows: grid, row: 0, col: 1, colCount: 2 })).toEqual({
      kind: 'advance',
      row: 1,
      col: 0,
    });
  });

  it('appends a row from the last filled cell', () => {
    expect(gridEnterAction({ rows: grid, row: 1, col: 1, colCount: 2 })).toEqual({
      kind: 'append',
    });
  });

  it('exits from the last cell of an all-empty last row', () => {
    const withEmpty = [...grid, ['', '']];
    expect(gridEnterAction({ rows: withEmpty, row: 2, col: 1, colCount: 2 })).toEqual({
      kind: 'exit',
    });
  });

  it('isEmptyGridRow tolerates nullish cells', () => {
    expect(isEmptyGridRow(['', null, undefined])).toBe(true);
    expect(isEmptyGridRow(['', 0])).toBe(false);
  });
});

/* ─── what the grid commits, applied the way the Edit Sheet applies it ─────── */

const TABLE = [
  'columns: [ Item, Q1, Q2 ]',
  'rows:',
  '  - [ { v: Hardware, group: true } ]',
  '  - [ Laptops, 10, 12 ] # best seller',
  '  - [ Phones, 20 ]',
  'foot: [ Total, 30, 12 ]',
].join('\n');

function tableData(body: string): { columns: unknown[]; rows: unknown[][]; foot?: unknown[] } {
  const seg = parseDocument('```table\n' + body + '\n```\n', 't').segments[0];
  if (seg === undefined || seg.kind === 'markdown') throw new Error('expected a table');
  return seg.data as { columns: unknown[]; rows: unknown[][]; foot?: unknown[] };
}

function tableErrors(body: string): string[] {
  return validateDocument(parseDocument('```table\n' + body + '\n```\n', 't'), 't.md')
    .filter((d) => d.level === 'error')
    .map((d) => `${d.code}: ${d.message}`);
}

describe('gridCellSet — one cell, never a hole', () => {
  it('a cell inside the row is one targeted write', () => {
    expect(gridCellSet(['rows'], ['a', 'b', 'c'], 4, 1, 'x')).toEqual({ path: ['rows', 4, 1], value: 'x' });
    // The first cell past the end is a plain append.
    expect(gridCellSet(['rows'], ['a', 'b'], 0, 2, 'x')).toEqual({ path: ['rows', 0, 2], value: 'x' });
  });

  it('a cell PAST a short row pads the row instead of leaving null holes', () => {
    expect(gridCellSet(['rows'], ['a'], 2, 3, 'x')).toEqual({ path: ['rows', 2], value: ['a', '', '', 'x'] });
    const body = ['columns: [ A, B, C, D ]', 'rows:', '  - [ a, b ]', '  - [ 1, 2, 3, 4 ]'].join('\n');
    const data = tableData(body);
    const out = setPathsInBody(body, 'table', [gridCellSet(['rows'], data.rows[0] as unknown[], 0, 3, 'x')]);
    expect(tableErrors(out)).toEqual([]);
    expect(tableData(out).rows[0]).toEqual(['a', 'b', '', 'x']);
    expect(out).toContain('  - [ 1, 2, 3, 4 ]');
  });
});

describe('gridAppendRowSet — the ⏎ rhythm appends, it does not rewrite', () => {
  it('writes ONE new row at the end; the rows already there are not in the write', () => {
    const data = tableData(TABLE);
    const set = gridAppendRowSet(['rows'], data.rows, 3);
    expect(set).toEqual({ path: ['rows', 3], value: ['', '', ''] });
    const out = setPathsInBody(TABLE, 'table', [set]);
    expect(tableErrors(out)).toEqual([]);
    // Every existing row keeps its exact line — comment included.
    expect(out).toContain('  - [ Laptops, 10, 12 ] # best seller\n  - [ Phones, 20 ]\n');
  });

  it('a value typed in the last cell survives the append that follows it', () => {
    // The sheet commits the cell, then (a tick later) the ⏎ rhythm appends —
    // reading the rows AS COMMITTED. The typed value must still be there.
    const body = ['columns: [ A, B, C ]', 'rows:', '  - [ a, b, "" ]'].join('\n');
    const before = tableData(body);
    let draft = setPathsInBody(body, 'table', [gridCellSet(['rows'], before.rows[0] as unknown[], 0, 2, 'c')]);
    const committed = tableData(draft);
    expect(gridEnterAction({ rows: committed.rows, row: 0, col: 2, colCount: 3 })).toEqual({ kind: 'append' });
    draft = setPathsInBody(draft, 'table', [gridAppendRowSet(['rows'], committed.rows, 3)]);
    expect(tableData(draft).rows).toEqual([
      ['a', 'b', 'c'],
      ['', '', ''],
    ]);
  });

  it('a one-column row that was just typed is filled, so ⏎ appends instead of exiting', () => {
    const committed = [['first'], ['second']];
    expect(gridEnterAction({ rows: committed, row: 1, col: 0, colCount: 1 })).toEqual({ kind: 'append' });
    // The same key on the row as it was BEFORE the commit reads as "exit" —
    // which is why the rhythm must never decide from stale rows.
    expect(gridEnterAction({ rows: [['first'], ['']], row: 1, col: 0, colCount: 1 })).toEqual({ kind: 'exit' });
  });

  it('removing a row is one targeted remove', () => {
    const out = deletePathInBody(TABLE, 'table', ['rows', 2]);
    expect(out).toBe(TABLE.replace('  - [ Phones, 20 ]\n', ''));
  });
});

describe('gridRemoveColumnSets / gridAddColumnSets — a table keeps its shape', () => {
  const args = (body: string): { kind: string; data: unknown; path: string[]; columns: unknown; rows: unknown } => {
    const data = tableData(body);
    return { kind: 'table', data, path: ['rows'], columns: data.columns, rows: data.rows };
  };

  it('removing a column takes the same cell out of `foot`', () => {
    const sets = gridRemoveColumnSets({ ...args(TABLE), at: 1 });
    if (sets === null) throw new Error('expected writes');
    const out = setPathsInBody(TABLE, 'table', sets);
    expect(tableErrors(out)).toEqual([]);
    expect(tableData(out)).toMatchObject({
      columns: ['Item', 'Q2'],
      rows: [[{ v: 'Hardware', group: true }], ['Laptops', 12], ['Phones']],
      foot: ['Total', 12],
    });
  });

  it('removing the FIRST column leaves a group row its label', () => {
    const sets = gridRemoveColumnSets({ ...args(TABLE), at: 0 });
    if (sets === null) throw new Error('expected writes');
    const out = setPathsInBody(TABLE, 'table', sets);
    expect(tableErrors(out)).toEqual([]);
    expect(tableData(out).rows[0]).toEqual([{ v: 'Hardware', group: true }]);
    expect(tableData(out).foot).toEqual([30, 12]);
  });

  it('the last column is refused', () => {
    const body = ['columns: [ A ]', 'rows:', '  - [ a ]'].join('\n');
    expect(gridRemoveColumnSets({ ...args(body), at: 0 })).toBeNull();
  });

  it('adding a column gives every data row and `foot` a cell; a group row stays one label', () => {
    const out = setPathsInBody(TABLE, 'table', gridAddColumnSets(args(TABLE)));
    expect(tableErrors(out)).toEqual([]);
    const data = tableData(out);
    expect(data.columns).toHaveLength(4);
    expect(data.rows[0]).toEqual([{ v: 'Hardware', group: true }]);
    expect(data.rows[1]).toEqual(['Laptops', 10, 12, '']);
    expect(data.rows[2]).toEqual(['Phones', 20, '', '']);
    expect(data.foot).toEqual(['Total', 30, 12, '']);
  });

  it('a grid with no column spec falls back to the generic compound ops', () => {
    const rows = [['a', 'b'], [{ v: 'Section', group: true }]];
    const removed = gridRemoveColumnSets({ kind: 'storymap', data: {}, path: ['slices', 0, 'cells'], columns: undefined, rows, at: 0 });
    // The group row keeps its label there too.
    expect(removed).toEqual([{ path: ['slices', 0, 'cells'], value: [['b'], [{ v: 'Section', group: true }]] }]);
    const added = gridAddColumnSets({ kind: 'storymap', data: {}, path: ['slices', 0, 'cells'], columns: undefined, rows });
    expect(added).toEqual([{ path: ['slices', 0, 'cells'], value: [['a', 'b', ''], [{ v: 'Section', group: true }]] }]);
  });
});
