/**
 * `lintDensity` — per-type complexity budgets over a parsed document.
 *
 * Pure analysis, no I/O: takes a {@link Document}, returns {@link Diagnostic}s
 * (always level `warn`, code `W_DENSE_BLOCK`; the CLI never escalates them).
 * A diagram past its budget reads worse than two focused diagrams — the
 * warning names the count, the cap, and a concrete way to split.
 *
 * Deliberately conservative: only array counts, no heuristics. A block at
 * exactly the cap is fine; strictly greater warns. Counting is defensive —
 * a missing or malformed array counts as 0 and never throws. Schema errors
 * belong to `validateDocument`, not here.
 */

import type { Diagnostic } from './diagnostics.js';
import type { BlockType, Document, Segment } from './types.js';
import { locateYamlPath } from './yaml.js';

/** One budget: a field, its cap, and how to split past it. */
export interface DensityBudget {
  /** Top-level field that is counted (e.g. `messages`). */
  readonly field: string;
  /** Highest count that passes. Strictly greater warns. */
  readonly cap: number;
  /** Plural noun for messages (e.g. `messages`, `entities`). */
  readonly unit: string;
  /** One STE sentence: the concrete split move for this block type. */
  readonly split: string;
  /** Which items count. Absent → every item. Sequence frame markers do not count. */
  readonly counts?: (item: unknown) => boolean;
  /** A custom total over the array (e.g. columns across every erd entity). Wins over `counts`. */
  readonly measure?: (items: readonly unknown[]) => number;
  /**
   * Reads a NUMBER field instead of counting an array — for a field whose
   * value is itself the drawing's size (`packet.width` is bits per row). The
   * schema caps what the renderer can draw at all; this warns well below it,
   * where the picture is still drawn but stops being readable.
   */
  readonly scalar?: true;
}

/** Columns across every erd entity. */
function erdColumns(items: readonly unknown[]): number {
  let n = 0;
  for (const e of items) {
    if (typeof e !== 'object' || e === null) continue;
    const cols = (e as { columns?: unknown }).columns;
    if (Array.isArray(cols)) n += cols.length;
  }
  return n;
}

/** The largest `rows` on any element of any wireframe screen. */
function wireframeRows(screens: readonly unknown[]): number {
  let max = 0;
  for (const s of screens) {
    if (typeof s !== 'object' || s === null) continue;
    const elements = (s as { elements?: unknown }).elements;
    if (!Array.isArray(elements)) continue;
    for (const el of elements) {
      if (typeof el !== 'object' || el === null) continue;
      const rows = (el as { rows?: unknown }).rows;
      if (typeof rows === 'number' && Number.isFinite(rows)) max = Math.max(max, rows);
    }
  }
  return max;
}

/** Every panel of an exhibit, nested panels included. */
function exhibitPanels(panels: readonly unknown[]): number {
  let n = 0;
  for (const p of panels) {
    if (typeof p !== 'object' || p === null) continue;
    n += 1;
    const inner = (p as { panels?: unknown }).panels;
    if (Array.isArray(inner)) n += exhibitPanels(inner);
  }
  return n;
}

/** Every card an exhibit draws: cards, matrix cells, and column cards, nested panels included. */
function exhibitCards(panels: readonly unknown[]): number {
  let n = 0;
  const len = (v: unknown): number => (Array.isArray(v) ? v.length : 0);
  for (const p of panels) {
    if (typeof p !== 'object' || p === null) continue;
    const q = p as { cards?: unknown; rows?: unknown; columns?: unknown; panels?: unknown };
    n += len(q.cards);
    if (Array.isArray(q.rows)) for (const r of q.rows) n += len((r as { cells?: unknown } | null)?.cells);
    if (Array.isArray(q.columns)) for (const c of q.columns) n += len((c as { cards?: unknown } | null)?.cards);
    if (Array.isArray(q.panels)) n += exhibitCards(q.panels);
  }
  return n;
}

/** True for a real message; false for a frame marker (`frame` / `else` / `end`). */
function isSequenceMessage(item: unknown): boolean {
  if (typeof item !== 'object' || item === null) return true;
  return !('frame' in item || 'else' in item || 'end' in item);
}

/**
 * The per-type complexity budgets, keyed by block type.
 *
 * Types without an entry have no budget. `sequence` carries two budgets
 * (actors and messages); each is checked on its own.
 */
export const DENSITY_BUDGETS: Partial<Record<BlockType, readonly DensityBudget[]>> = {
  sequence: [
    { field: 'actors', cap: 8, unit: 'actors', split: 'Split the flow into one sequence per scenario.' },
    {
      field: 'messages',
      cap: 24,
      unit: 'messages',
      split: 'Split the flow into one sequence per scenario.',
      counts: isSequenceMessage,
    },
  ],
  flow: [{ field: 'nodes', cap: 24, unit: 'nodes', split: 'Split the flow into one diagram per phase.' }],
  dfd: [{ field: 'nodes', cap: 24, unit: 'nodes', split: 'Split the diagram into one dfd per process.' }],
  state: [{ field: 'states', cap: 16, unit: 'states', split: 'Split the machine into one diagram per lifecycle phase.' }],
  c4: [{ field: 'nodes', cap: 20, unit: 'nodes', split: 'Zoom one level: draw one c4 diagram per container.' }],
  block: [{ field: 'nodes', cap: 20, unit: 'nodes', split: 'Split the diagram by layer or by domain.' }],
  felogic: [{ field: 'nodes', cap: 20, unit: 'nodes', split: 'Split the logic into one diagram per feature.' }],
  frontend: [{ field: 'nodes', cap: 20, unit: 'nodes', split: 'Split the tree into one diagram per page.' }],
  erd: [
    { field: 'entities', cap: 20, unit: 'entities', split: 'Split the model by domain.' },
    { field: 'entities', cap: 60, unit: 'columns', split: 'Split the model by domain, or give wide tables their own erd.', measure: erdColumns },
  ],
  tree: [{ field: 'nodes', cap: 40, unit: 'nodes', split: 'Split the tree into one block per top branch.' }],
  graph: [{ field: 'nodes', cap: 30, unit: 'nodes', split: 'Split the graph into one block per cluster.' }],
  cluster: [{ field: 'services', cap: 16, unit: 'services', split: 'Draw one diagram per cluster.' }],
  archmap: [{ field: 'areas', cap: 8, unit: 'areas', split: 'Split the map into one archmap per domain.' }],
  kanban: [{ field: 'columns', cap: 8, unit: 'columns', split: 'Merge related columns, or split the board by team.' }],
  timeline: [{ field: 'items', cap: 20, unit: 'items', split: 'Split the timeline into one block per phase.' }],
  journey: [{ field: 'stages', cap: 10, unit: 'stages', split: 'Split the journey into one block per persona.' }],
  storymap: [{ field: 'backbone', cap: 10, unit: 'steps', split: 'Split the map into one storymap per journey phase.' }],
  saga: [{ field: 'steps', cap: 12, unit: 'steps', split: 'Split the saga into one diagram per phase.' }],
  slopegraph: [{ field: 'items', cap: 20, unit: 'items', split: 'Keep the items that move, or split the list into one slopegraph per group.' }],
  spans: [{ field: 'spans', cap: 40, unit: 'spans', split: 'Collapse leaf spans into their parent, or draw one spans block per service hop.' }],
  neuralnet: [{ field: 'layers', cap: 12, unit: 'layers', split: 'Group repeated blocks into one layer with a note, or split encoder and decoder.' }],
  mindmap: [{ field: 'nodes', cap: 40, unit: 'nodes', split: 'Split the map into one mindmap per top branch.' }],
  audit: [{ field: 'findings', cap: 30, unit: 'findings', split: 'Split the register by area or severity.' }],
  percentiles: [{ field: 'rows', cap: 16, unit: 'rows', split: 'Keep the endpoints that matter, or draw one block per service.' }],
  usecase: [{ field: 'cases', cap: 16, unit: 'cases', split: 'Split the system into one usecase diagram per subsystem.' }],
  pkg: [{ field: 'packages', cap: 16, unit: 'packages', split: 'Draw one diagram per layer or bounded context.' }],
  timing: [{ field: 'lanes', cap: 8, unit: 'lanes', split: 'Draw one timing diagram per interaction.' }],
  threatmodel: [{ field: 'nodes', cap: 16, unit: 'nodes', split: 'Model one trust boundary per block.' }],
  chevrons: [{ field: 'steps', cap: 10, unit: 'steps', split: 'Group steps into phases, one chevrons block per phase.' }],
  roadmap: [{ field: 'items', cap: 30, unit: 'items', split: 'Split the roadmap by theme or by half-year.' }],
  figure: [{ field: 'callouts', cap: 8, unit: 'callouts', split: 'Keep the parts the text names, or crop the image and use two figures.' }],
  exhibit: [
    { field: 'panels', cap: 12, unit: 'panels', split: 'Split the exhibit into two slides, one claim each.', measure: exhibitPanels },
    { field: 'panels', cap: 36, unit: 'cards', split: 'Keep the cards that prove the title, or split the exhibit into two slides.', measure: exhibitCards },
  ],
  // Not a count of items — the value IS the drawing's size. The schema stops
  // what the renderer cannot draw (128 bits per row); this stops well short of
  // it, where a reader can no longer count the cells.
  packet: [
    {
      field: 'width',
      cap: 64,
      unit: 'bits per row',
      split: 'Use 32 or 64 bits per row — the widths an RFC header diagram reads at.',
      scalar: true,
    },
  ],
  wireframe: [
    {
      field: 'screens',
      cap: 12,
      unit: 'rows in one element',
      split: 'Show the first few rows and describe the rest — a wireframe is a sketch, not the data.',
      measure: wireframeRows,
    },
  ],
};

/** The budgeted amount in `data`: a scalar field's value, or a count over its array. */
function amountOf(data: unknown, budget: DensityBudget): number {
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return 0;
  const value = (data as Record<string, unknown>)[budget.field];
  if (budget.scalar === true) {
    return typeof value === 'number' && Number.isFinite(value) ? value : 0;
  }
  if (!Array.isArray(value)) return 0;
  if (budget.measure !== undefined) return budget.measure(value);
  return budget.counts === undefined ? value.length : value.filter(budget.counts).length;
}

/**
 * Checks every typed block against its type's complexity budget. Returns
 * `W_DENSE_BLOCK` warnings — never errors, never throws on odd data.
 *
 * @param doc - The parsed document (same input as `validateDocument`).
 * @param file - The file path to use in diagnostics.
 */
export function lintDensity(doc: Document, file: string): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];

  for (const seg of doc.segments as readonly Segment[]) {
    if (seg.kind === 'markdown') continue;
    if (seg.parseError !== undefined) continue;
    const budgets = DENSITY_BUDGETS[seg.kind];
    if (budgets === undefined) continue;

    for (const budget of budgets) {
      const count = amountOf(seg.data, budget);
      if (count <= budget.cap) continue;

      const loc = locateYamlPath(seg.raw, [budget.field]);
      const name = seg.id !== undefined ? `'${seg.id}'` : `at line ${seg.line}`;
      diagnostics.push({
        file,
        line: loc !== undefined ? seg.line + loc.line : seg.line,
        ...(loc !== undefined ? { column: loc.column } : {}),
        level: 'warn',
        code: 'W_DENSE_BLOCK',
        message: `Dense ${seg.kind} block ${name}: ${count} ${budget.unit}. The budget is ${budget.cap}.`,
        hint: `${budget.split} Two focused diagrams read better than one dense diagram.`,
        value: `${count} ${budget.unit}`,
      });
    }
  }

  return diagnostics;
}
