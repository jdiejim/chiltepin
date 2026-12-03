/**
 * The diff gate for lists WITHOUT a terse grammar.
 *
 * `terse-preservation.test.ts` proves that a whole-list write keeps terse
 * lines intact. A list with no terse grammar (table rows, sequence actors,
 * kanban columns) used to be rebuilt from plain data on the same kind of
 * write: one dragged row turned every `[ a, b, c ]` row into a three-line
 * block list and dropped the comments beside them.
 *
 * These tests run the whole-list writes a UI emits — reorder, remove, change
 * one item, insert — and assert that every item the operation did not touch
 * comes out BYTE-IDENTICAL to the line that went in.
 */

import { describe, expect, it } from 'vitest';
import { parseDocument, setYamlPath, validateDocument, type BlockType } from '../index.js';

/** The canonical data of a one-block body. */
function dataOf(kind: BlockType, body: string): Record<string, unknown> {
  const doc = parseDocument(`\`\`\`${kind}\n${body}\n\`\`\`\n`, 't');
  const seg = doc.segments[0];
  if (seg === undefined || seg.kind === 'markdown') throw new Error('expected a typed block');
  return seg.data as Record<string, unknown>;
}

function errorsOf(kind: BlockType, body: string): string[] {
  const doc = parseDocument(`\`\`\`${kind}\n${body}\n\`\`\`\n`, 't');
  return validateDocument(doc, 't.md')
    .filter((d) => d.level === 'error')
    .map((d) => `${d.code}: ${d.message}`);
}

const TABLE = [
  'columns: [ Item, Q1, Q2 ]',
  'rows:',
  '  - [ Laptops, 10, 12 ] # best seller',
  '  - [ Phones, 20, 24 ]',
  '  # tablets are new this year',
  '  - [ Tablets, 5, 6 ]',
].join('\n');

const SEQUENCE = [
  'actors:',
  '  - { id: App, name: Mobile app } # the client',
  '  - { id: Auth, name: Auth service }',
  '  - { id: Db, name: Accounts }',
  'messages:',
  '  - App -> Auth: POST /token',
].join('\n');

describe('a whole-list write keeps the untouched items as written', () => {
  it('reorder: every row keeps its exact line and its comment', () => {
    const rows = dataOf('table', TABLE)['rows'] as unknown[];
    const out = setYamlPath(TABLE, ['rows'], [rows[1], rows[0], rows[2]], 'table');
    expect(out).toBe(
      [
        'columns: [ Item, Q1, Q2 ]',
        'rows:',
        '  - [ Phones, 20, 24 ]',
        '  - [ Laptops, 10, 12 ] # best seller',
        '  # tablets are new this year',
        '  - [ Tablets, 5, 6 ]',
      ].join('\n'),
    );
    expect(errorsOf('table', out)).toEqual([]);
  });

  it('remove: the other rows are untouched', () => {
    const rows = dataOf('table', TABLE)['rows'] as unknown[];
    const out = setYamlPath(TABLE, ['rows'], [rows[0], rows[2]], 'table');
    expect(out).toContain('  - [ Laptops, 10, 12 ] # best seller\n');
    expect(out).toContain('  # tablets are new this year\n  - [ Tablets, 5, 6 ]');
    expect(out).not.toContain('Phones');
  });

  it('change one row: only that row is rewritten', () => {
    const rows = dataOf('table', TABLE)['rows'] as unknown[];
    const out = setYamlPath(TABLE, ['rows'], [rows[0], ['Phones', 21, 25], rows[2]], 'table');
    expect(out).toContain('  - [ Laptops, 10, 12 ] # best seller\n');
    expect(out).toContain('  - [ Tablets, 5, 6 ]');
    expect((dataOf('table', out)['rows'] as unknown[])[1]).toEqual(['Phones', 21, 25]);
    expect(errorsOf('table', out)).toEqual([]);
  });

  it('insert: the new row lands between two untouched lines', () => {
    const rows = dataOf('table', TABLE)['rows'] as unknown[];
    const out = setYamlPath(TABLE, ['rows'], [rows[0], ['Watches', 1, 2], rows[1], rows[2]], 'table');
    const lines = out.split('\n');
    expect(lines[2]).toBe('  - [ Laptops, 10, 12 ] # best seller');
    expect(lines).toContain('  - [ Phones, 20, 24 ]');
    expect(lines).toContain('  - [ Tablets, 5, 6 ]');
    expect(dataOf('table', out)['rows']).toEqual([
      ['Laptops', 10, 12],
      ['Watches', 1, 2],
      ['Phones', 20, 24],
      ['Tablets', 5, 6],
    ]);
  });

  it('a flow list stays a flow list: reordered column headers keep one line', () => {
    const out = setYamlPath(TABLE, ['columns'], ['Q1', 'Item', 'Q2'], 'table');
    expect(out.split('\n')[0]).toBe('columns: [ Q1, Item, Q2 ]');
  });

  it('flow-map items keep their line and comment through a reorder', () => {
    const actors = dataOf('sequence', SEQUENCE)['actors'] as unknown[];
    const out = setYamlPath(SEQUENCE, ['actors'], [actors[1], actors[0], actors[2]], 'sequence');
    expect(out).toBe(
      [
        'actors:',
        '  - { id: Auth, name: Auth service }',
        '  - { id: App, name: Mobile app } # the client',
        '  - { id: Db, name: Accounts }',
        'messages:',
        '  - App -> Auth: POST /token',
      ].join('\n'),
    );
    expect(errorsOf('sequence', out)).toEqual([]);
  });

  it('a row written with a number where the schema wants text still counts as untouched', () => {
    // `tech: 16` is coerced to "16" in the canonical data; the write must
    // recognise the row by its canonical value and keep the author's `16`.
    const body = ['nodes:', '  - { id: a, name: Api, tech: 16 }', '  - { id: b, name: Db }'].join('\n');
    const nodes = dataOf('block', body)['nodes'] as unknown[];
    const out = setYamlPath(body, ['nodes'], [nodes[1], nodes[0]], 'block');
    expect(out).toBe(['nodes:', '  - { id: b, name: Db }', '  - { id: a, name: Api, tech: 16 }'].join('\n'));
  });

  it('nested terse lists inside an untouched item keep their terse lines', () => {
    const body = [
      'columns:',
      '  - label: Todo',
      '    cards:',
      '      - Write docs',
      '      - Ship it',
      '  - label: Done',
      '    cards:',
      '      - Old thing',
    ].join('\n');
    const columns = dataOf('kanban', body)['columns'] as unknown[];
    const out = setYamlPath(body, ['columns'], [columns[1], columns[0]], 'kanban');
    expect(out).toBe(
      [
        'columns:',
        '  - label: Done',
        '    cards:',
        '      - Old thing',
        '  - label: Todo',
        '    cards:',
        '      - Write docs',
        '      - Ship it',
      ].join('\n'),
    );
  });

  it('a list with no item kept is written fresh, not as one flow line', () => {
    const body = ['columns: [ A, B ]', 'rows: []'].join('\n');
    const out = setYamlPath(body, ['rows'], [['a', 'b'], ['c', 'd']], 'table');
    expect(out.split('\n')[1]).toBe('rows:');
    expect(dataOf('table', out)['rows']).toEqual([
      ['a', 'b'],
      ['c', 'd'],
    ]);
  });

  it('equal items are told apart by position, then by first free match', () => {
    const body = ['columns: [ A ]', 'rows:', '  - [ x ] # first', '  - [ x ] # second', '  - [ y ]'].join('\n');
    const out = setYamlPath(body, ['rows'], [['y'], ['x'], ['x']], 'table');
    // Index 1 keeps the node that sat there; the other `[ x ]` fills the gap.
    expect(out).toBe(['columns: [ A ]', 'rows:', '  - [ y ]', '  - [ x ] # second', '  - [ x ] # first'].join('\n'));
  });
});
