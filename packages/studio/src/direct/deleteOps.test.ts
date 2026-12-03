/**
 * The ONE delete rule (`deleteOpsFor`) and the add rule beside it.
 *
 * Backspace, the hover ×, the micro-editor's remove button, a pen scribble
 * and the context menu all commit the plan this rule returns. Each test
 * applies the plan the way the canvas host does and re-validates the block:
 * a delete takes its dependents with it, is refused below the list's schema
 * minimum, and never leaves a block that fails `chiltepin check`.
 */

import { describe, expect, it } from 'vitest';
import { parseDocument, validateDocument, type Document } from 'chiltepin-core';
import { deletePathInSegment, setPathsInSegment } from './host.js';
import {
  addRefusalFor,
  deleteOpsFor,
  flattenMenu,
  isHomogeneous,
  isRemoveOp,
  listBounds,
  menuFor,
  targetFor,
  type DeletePlan,
  type Op,
} from './menu.js';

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

function errorsOf(source: string): string[] {
  return validateDocument(parseDocument(source, 't'), 't.md')
    .filter((d) => d.level === 'error')
    .map((d) => `${d.code}: ${d.message}`);
}

/** Commits homogeneous ops the way the canvas host does — one step. */
function apply(f: Fixture, ops: readonly Op[]): string {
  expect(isHomogeneous(ops)).toBe(true);
  const first = ops[0] as Op;
  if (ops.length === 1 && isRemoveOp(first)) return deletePathInSegment(f.source, f.doc, 0, first.path);
  return setPathsInSegment(f.source, f.doc, 0, ops.map((o) => ({ path: o.path, value: o.value })));
}

function planned(plan: DeletePlan | null): { ops: Op[]; fades: readonly string[] } {
  if (plan === null || plan.refused !== undefined) throw new Error(`expected a plan, got ${JSON.stringify(plan)}`);
  return plan;
}

describe('deleteOpsFor — a delete takes its dependents', () => {
  it('ERD: an entity goes with the relations that name it', () => {
    const f = fixture('erd', [
      'entities:',
      '  - name: users',
      '    columns:',
      '      - id uuid pk',
      '  - name: orders',
      '    columns:',
      '      - id uuid pk',
      'relations:',
      '  - users ||--o{ orders: places',
    ]);
    const plan = planned(deleteOpsFor('erd', f.data, 'entities.0'));
    expect(plan.fades).toEqual(['entities.0', 'relations.0']);
    const out = apply(f, plan.ops);
    expect(errorsOf(out)).toEqual([]);
    expect(out).not.toContain('users');
    // The surviving entity keeps its terse column line.
    expect(out).toContain('      - id uuid pk');
  });

  it('sequence: an actor goes with its messages; frame markers stay', () => {
    const f = fixture('sequence', [
      'actors:',
      '  - { id: App, name: App }',
      '  - { id: Auth, name: Auth }',
      '  - { id: Db, name: Db }',
      'messages:',
      '  - App -> Auth: POST /token',
      '  - opt: cache miss',
      '  - Auth -> Db: lookup',
      '  - end',
      '  - Auth --> App: 200 ok',
    ]);
    const plan = planned(deleteOpsFor('sequence', f.data, 'actors.2'));
    expect(plan.fades).toEqual(['actors.2', 'messages.2']);
    const out = apply(f, plan.ops);
    expect(errorsOf(out)).toEqual([]);
    expect(out).not.toContain('Db');
    expect(out).toContain('  - App -> Auth: POST /token\n  - opt: cache miss\n  - end\n  - Auth --> App: 200 ok');
  });

  it('flow: a node goes with every edge that touches it', () => {
    const f = fixture('flow', [
      'nodes:',
      '  - { id: a, label: A }',
      '  - { id: b, label: B }',
      '  - { id: c, label: C }',
      'edges:',
      '  - a -> b',
      '  - b -> c',
      '  - a -> c',
    ]);
    const plan = planned(deleteOpsFor('flow', f.data, 'nodes.1'));
    expect(plan.fades).toEqual(['nodes.1', 'edges.0', 'edges.1']);
    const out = apply(f, plan.ops);
    expect(errorsOf(out)).toEqual([]);
    expect(out).toContain('edges:\n  - a -> c');
    expect(out).toContain('  - { id: a, label: A }\n  - { id: c, label: C }');
  });

  it('a node nothing points at is ONE targeted remove', () => {
    const f = fixture('flow', ['nodes:', '  - { id: a, label: A }', '  - { id: b, label: B }', 'edges: []']);
    expect(deleteOpsFor('flow', f.data, 'nodes.1')).toEqual({
      ops: [{ path: ['nodes', 1], remove: true }],
      fades: ['nodes.1'],
    });
  });

  it('usecase: a case goes with its links, its relations and the focus that names it', () => {
    const f = fixture('usecase', [
      'system: Ticketing',
      'focus: buy',
      'actors:',
      '  - { id: cust, name: Customer }',
      'cases:',
      '  - { id: buy, name: Buy ticket }',
      '  - { id: pay, name: Pay by card }',
      'links:',
      '  - cust -> buy',
      '  - cust -> pay',
      'relations:',
      '  - { from: buy, to: pay, kind: include }',
    ]);
    expect(errorsOf(f.source)).toEqual([]);
    const plan = planned(deleteOpsFor('usecase', f.data, 'cases.0'));
    expect(plan.fades).toEqual(['cases.0', 'links.0', 'relations.0']);
    const out = apply(f, plan.ops);
    expect(errorsOf(out)).toEqual([]);
    expect(out).not.toContain('focus');
    expect(out).toContain('  - cust -> pay');
  });

  it('saga: the step `failAt` names goes with the key', () => {
    const f = fixture('saga', [
      'title: Place order',
      'failAt: charge',
      'steps:',
      '  - reserve: Reserve stock · inventory · release stock',
      '  - charge: Charge card · payments · refund card',
    ]);
    const out = apply(f, planned(deleteOpsFor('saga', f.data, 'steps.1')).ops);
    expect(errorsOf(out)).toEqual([]);
    expect(out).not.toContain('failAt');
    expect(out).toContain('  - reserve: Reserve stock · inventory · release stock');
  });

  it('a column header goes with its cell in every row', () => {
    const f = fixture('table', ['columns: [Item, Q1, Q2]', 'rows:', '  - [Laptops, 10, 12]', 'foot: [Total, 10, 12]']);
    const out = apply(f, planned(deleteOpsFor('table', f.data, 'columns.1')).ops);
    expect(errorsOf(out)).toEqual([]);
    const data = (parseDocument(out, 't').segments[0] as { data: Record<string, unknown> }).data;
    expect(data).toMatchObject({ columns: ['Item', 'Q2'], rows: [['Laptops', 12]], foot: ['Total', 12] });
  });
});

describe('deleteOpsFor — what is not deletable', () => {
  it('the last column is refused', () => {
    const f = fixture('table', ['columns: [Item]', 'rows:', '  - [Laptops]']);
    expect(deleteOpsFor('table', f.data, 'columns.0')).toEqual({ refused: 'Keep at least one column' });
  });

  it('one cell of a column-aligned row is never deleted on its own', () => {
    const table = fixture('table', ['columns: [Item, Q1]', 'rows:', '  - [Laptops, 10]', 'foot: [Total, 10]']);
    expect(deleteOpsFor('table', table.data, 'rows.0.1')).toBeNull();
    expect(deleteOpsFor('table', table.data, 'foot.1')).toBeNull();
    const matrix = fixture('matrix', ['cols: [Read, Write]', 'rows:', '  - { label: Admin, cells: [yes, yes] }']);
    expect(deleteOpsFor('matrix', matrix.data, 'rows.0.cells.1')).toBeNull();
    const heat = fixture('heatmap', ['xLabels: [Mon, Tue]', 'rows:', '  - { label: API, values: [1, 2] }']);
    expect(deleteOpsFor('heatmap', heat.data, 'rows.0.values.0')).toBeNull();
  });

  it('a path that names no array item yields nothing', () => {
    const f = fixture('faq', ['items:', '  - q: Why?', '    a: Because.']);
    expect(deleteOpsFor('faq', f.data, 'items')).toBeNull();
    expect(deleteOpsFor('faq', f.data, 'items.0.q')).toBeNull();
    expect(deleteOpsFor('faq', f.data, 'items.7')).toBeNull();
  });

  it('a delete below the schema minimum is refused, with the reason', () => {
    const faq = fixture('faq', ['items:', '  - q: Why?', '    a: Because.']);
    expect(deleteOpsFor('faq', faq.data, 'items.0')).toEqual({ refused: 'Keep at least one question' });
    const tk = fixture('takeaways', ['items:', '  - text: One', '  - text: Two']);
    expect(deleteOpsFor('takeaways', tk.data, 'items.1')).toEqual({ refused: 'Keep at least 2 takeaways' });
    // A nested list has its own minimum: an objective keeps one key result.
    const okr = fixture('okr', ['items:', '  - objective: Grow', '    krs:', '      - { kr: Ship v2, progress: 40 }', '  - objective: Keep', '    krs:', '      - { kr: Uptime, progress: 90 }']);
    expect(errorsOf(okr.source)).toEqual([]);
    expect(deleteOpsFor('okr', okr.data, 'items.0.krs.0')).toEqual({ refused: 'Keep at least one kr' });
  });

  it('one above the minimum deletes, and the block still validates', () => {
    const f = fixture('takeaways', ['items:', '  - text: One', '  - text: Two', '  - text: Three']);
    const out = apply(f, planned(deleteOpsFor('takeaways', f.data, 'items.0')).ops);
    expect(errorsOf(out)).toEqual([]);
  });

  it('the last item of an OPTIONAL list with a minimum removes the list key', () => {
    const f = fixture('gantt', [
      'periods: [Jun, Jul]',
      'legend:',
      '  - { id: core, label: Shared work }',
      'tasks:',
      '  - { label: Design, start: 0, span: 1 }',
    ]);
    expect(errorsOf(f.source)).toEqual([]);
    const plan = planned(deleteOpsFor('gantt', f.data, 'legend.0'));
    expect(plan.ops).toEqual([{ path: ['legend'], remove: true }]);
    const out = apply(f, plan.ops);
    expect(errorsOf(out)).toEqual([]);
    expect(out).not.toContain('legend');
  });
});

describe('listBounds / addRefusalFor', () => {
  it('reads the minimum from the schema and the maximum from the list table', () => {
    expect(listBounds('takeaways', ['items'])).toMatchObject({ min: 2, max: 6, noun: 'takeaway' });
    expect(listBounds('faq', ['items'])).toMatchObject({ min: 1, max: null });
    expect(listBounds('flow', ['nodes'])).toMatchObject({ min: 0, max: null, noun: 'node' });
    expect(listBounds('okr', ['items', 0, 'krs'])).toMatchObject({ min: 1 });
  });

  it('a list at its maximum takes no more', () => {
    const six = fixture('takeaways', ['items:', ...[1, 2, 3, 4, 5, 6].map((n) => `  - text: Point ${n}`)]);
    expect(addRefusalFor('takeaways', six.data, 'items')).toBe('At most 6 takeaways fit here');
    const five = fixture('takeaways', ['items:', ...[1, 2, 3, 4, 5].map((n) => `  - text: Point ${n}`)]);
    expect(addRefusalFor('takeaways', five.data, 'items')).toBeNull();
    expect(addRefusalFor('faq', fixture('faq', ['items:', '  - q: Why?', '    a: Because.']).data, 'items')).toBeNull();
  });
});

describe('the menu commits the same rule', () => {
  it('Delete node carries the plan of deleteOpsFor', () => {
    const f = fixture('flow', ['nodes:', '  - { id: a, label: A }', '  - { id: b, label: B }', 'edges:', '  - a -> b']);
    const ctx = { kind: 'flow', data: f.data, placements: null, grid: null, quick: false, selected: null };
    const item = flattenMenu(menuFor(targetFor('flow', 'nodes.0'), ctx)).find((i) => i.label === 'Delete node');
    const plan = planned(deleteOpsFor('flow', f.data, 'nodes.0'));
    expect(item?.op?.()).toEqual(plan.ops);
    expect(item?.fades).toEqual(plan.fades);
  });

  it('Delete is disabled where the rule refuses', () => {
    const f = fixture('faq', ['items:', '  - q: Why?', '    a: Because.']);
    const ctx = { kind: 'faq', data: f.data, placements: null, grid: null, quick: false, selected: null };
    const item = flattenMenu(menuFor(targetFor('faq', 'items.0'), ctx)).find((i) => i.label === 'Delete');
    expect(item?.disabled).toBe(true);
    expect(item?.op?.()).toEqual([]);
  });
});
