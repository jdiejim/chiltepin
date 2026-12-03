/**
 * Pure ops for the table GRID editor (array-of-rows-of-cells shapes —
 * `table.rows` plus its sibling `columns`). Column ops are COMPOUND: they
 * touch `columns` AND every row with the same padding semantics as the v8
 * drag reorder (`tableColumnReorderSets`): short rows are padded with `''`
 * up to the column count before a positional edit, and cells beyond the
 * column count keep their tail positions.
 *
 * All functions return NEW arrays (no mutation) so callers can commit them
 * directly as YAML path writes. Kept free of React/DOM.
 *
 * The `…Set(s)` builders at the end are what the grid COMMITS: the smallest
 * path writes that do the job (one cell, one appended row), and — for a grid
 * whose block has an aligned-column spec (`table`) — the same compound column
 * writes the canvas uses (`columnOps.ts`), so the `foot` row and the group
 * rows are handled once, in one place.
 */

import { addColumnSets, columnSpecFor, deleteColumnSets } from '../direct/columnOps.js';

/** A cell value: string | number | detailed object — whatever the union allows. */
type GridCell = unknown;
/** One row of cells. */
type GridRow = readonly GridCell[];

function asRows(v: unknown): readonly GridRow[] {
  return Array.isArray(v) ? v.map((r) => (Array.isArray(r) ? (r as GridRow) : [])) : [];
}

function asCols(v: unknown): readonly unknown[] | null {
  return Array.isArray(v) ? v : null;
}

/** A table section label: a row whose cell carries `group: true`. */
function isGroupRow(row: GridRow): boolean {
  return row.some((c) => c !== null && typeof c === 'object' && (c as { group?: unknown }).group === true);
}

/**
 * The grid's column count: the `columns` length when present, else the
 * widest row (a headerless grid still has a rectangular editing surface).
 */
export function gridColCount(columns: unknown, rows: unknown): number {
  const cols = asCols(columns);
  if (cols !== null && cols.length > 0) return cols.length;
  return asRows(rows).reduce((m, r) => Math.max(m, r.length), 0);
}

/** A row padded with `''` up to `width` (never truncates). */
export function padRow(row: GridRow, width: number): GridCell[] {
  const out = row.slice();
  while (out.length < width) out.push('');
  return out;
}

/** A fresh all-empty row of `width` cells. */
export function emptyRow(width: number): GridCell[] {
  return Array.from({ length: Math.max(1, width) }, () => '');
}

/** True when every cell of the row is empty (`''`/null/undefined). */
export function isEmptyGridRow(row: GridRow): boolean {
  return row.every((c) => c === '' || c === null || c === undefined);
}

/** The compound result of a column op: the new `columns` + the new `rows`. */
interface GridColumnsResult {
  /** New `columns` value, or null when the block has no columns field/value. */
  readonly columns: unknown[] | null;
  readonly rows: GridCell[][];
}

/**
 * Inserts an empty column at `at` (clamped 0…width): `columns` gains `''`
 * there (when present) and EVERY row gains an empty cell at the same
 * position — rows shorter than the insertion point are padded first, so the
 * new cell lands at the same visual column everywhere.
 */
export function gridInsertColumn(columns: unknown, rows: unknown, at: number): GridColumnsResult {
  const width = gridColCount(columns, rows);
  const i = Math.max(0, Math.min(at, width));
  const cols = asCols(columns);
  const nextCols = cols !== null ? [...cols.slice(0, i), '', ...cols.slice(i)] : null;
  const nextRows = asRows(rows).map((row) => {
    // A group row is one label across the grid: it never gains a column.
    if (isGroupRow(row)) return row.slice();
    const padded = padRow(row, Math.min(i, width));
    return [...padded.slice(0, i), '', ...padded.slice(i)];
  });
  return { columns: nextCols, rows: nextRows };
}

/**
 * Removes the column at `at`: drops `columns[at]` (when present) and cell
 * `at` from every row — rows are padded to the column count first (v8
 * semantics), so ragged rows stay aligned; tail cells beyond the column
 * count keep their positions.
 */
export function gridRemoveColumn(columns: unknown, rows: unknown, at: number): GridColumnsResult {
  const width = gridColCount(columns, rows);
  if (at < 0 || at >= width) {
    return { columns: asCols(columns)?.slice() ?? null, rows: asRows(rows).map((r) => r.slice()) };
  }
  const cols = asCols(columns);
  const nextCols = cols !== null ? cols.filter((_, i) => i !== at) : null;
  const nextRows = asRows(rows).map((row) => {
    // A group row is one label across the grid: it never loses a column.
    if (isGroupRow(row)) return row.slice();
    const padded = padRow(row, width);
    return [...padded.slice(0, at), ...padded.slice(at + 1)];
  });
  return { columns: nextCols, rows: nextRows };
}

/**
 * Plans the Enter rhythm inside the grid (the v6 rules, cell-wise):
 * - anywhere but the row's last cell → advance to the next cell;
 * - last cell of a filled row → advance to the next row's first cell, or
 *   APPEND a fresh row from the last row;
 * - last cell of an all-empty LAST row → exit (drop the empty row, leave
 *   the grid toward the next field).
 */
type GridEnterAction =
  | { readonly kind: 'advance'; readonly row: number; readonly col: number }
  | { readonly kind: 'append' }
  | { readonly kind: 'exit' };

export function gridEnterAction(args: {
  readonly rows: unknown;
  readonly row: number;
  readonly col: number;
  readonly colCount: number;
}): GridEnterAction {
  const rs = asRows(args.rows);
  const isLastCell = args.col >= args.colCount - 1;
  const isLastRow = args.row >= rs.length - 1;
  const current = rs[args.row] ?? [];
  if (!isLastCell) return { kind: 'advance', row: args.row, col: args.col + 1 };
  if (isLastRow && isEmptyGridRow(current)) return { kind: 'exit' };
  if (isLastRow) return { kind: 'append' };
  return { kind: 'advance', row: args.row + 1, col: 0 };
}

/* ─── what the grid commits ───────────────────────────────────────────────── */

/** One YAML path write. */
export interface GridWrite {
  readonly path: ReadonlyArray<string | number>;
  readonly value: unknown;
}

/**
 * The write for ONE cell. A cell inside the row is addressed directly. A cell
 * PAST the row's end (the grid draws every row at the full width, a short row
 * included) rewrites the row padded with `''` up to it — a write at a far
 * index alone would leave `null` holes the cell schema rejects.
 */
export function gridCellSet(
  path: ReadonlyArray<string | number>,
  row: GridRow,
  r: number,
  c: number,
  value: GridCell,
): GridWrite {
  if (c <= row.length) return { path: [...path, r, c], value };
  return { path: [...path, r], value: [...padRow(row, c), value] };
}

/** The write that APPENDS one empty row — the rows already there are not rewritten. */
export function gridAppendRowSet(
  path: ReadonlyArray<string | number>,
  rows: unknown,
  colCount: number,
): GridWrite {
  return { path: [...path, asRows(rows).length], value: emptyRow(colCount) };
}

/**
 * True when the grid at `path` is the row list of a block with an
 * aligned-column spec AND that block has its header list: the column writes
 * then come from `columnOps.ts`.
 */
function usesColumnSpec(kind: string, data: unknown, path: ReadonlyArray<string | number>): boolean {
  const spec = columnSpecFor(kind);
  if (spec === null || path.length !== 1) return false;
  const rec = data !== null && typeof data === 'object' ? (data as Record<string, unknown>) : {};
  return Array.isArray(rec[spec.colsPath]) && spec.cellArrays(data).some((a) => a.path[0] === path[0]);
}

/**
 * The writes that add a column at the END of the grid. With a column spec
 * (`table`): the header, one cell per data row and one in `foot` — a group
 * row keeps its one label. Otherwise the generic compound insert.
 */
export function gridAddColumnSets(args: {
  readonly kind: string;
  readonly data: unknown;
  readonly path: ReadonlyArray<string | number>;
  readonly columns: unknown;
  readonly rows: unknown;
}): GridWrite[] {
  if (usesColumnSpec(args.kind, args.data, args.path)) {
    const r = addColumnSets(args.kind, args.data);
    if (r !== null) return r.sets;
  }
  const res = gridInsertColumn(args.columns, args.rows, gridColCount(args.columns, args.rows));
  return [
    ...(res.columns !== null ? [{ path: ['columns'], value: res.columns }] : []),
    { path: args.path, value: res.rows },
  ];
}

/**
 * The writes that remove column `at` — or null when the removal is refused
 * (the last column of a block that needs one). With a column spec (`table`)
 * the `foot` row loses the same cell and a group row keeps its label;
 * without one, the generic compound removal.
 */
export function gridRemoveColumnSets(args: {
  readonly kind: string;
  readonly data: unknown;
  readonly path: ReadonlyArray<string | number>;
  readonly columns: unknown;
  readonly rows: unknown;
  readonly at: number;
}): GridWrite[] | null {
  if (usesColumnSpec(args.kind, args.data, args.path)) return deleteColumnSets(args.kind, args.data, args.at);
  const res = gridRemoveColumn(args.columns, args.rows, args.at);
  return [
    ...(res.columns !== null ? [{ path: ['columns'], value: res.columns }] : []),
    { path: args.path, value: res.rows },
  ];
}
