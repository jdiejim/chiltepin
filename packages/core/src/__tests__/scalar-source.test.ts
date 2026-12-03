/**
 * A plain YAML scalar that reads as a number or a boolean keeps its SPELLING
 * at a string field. YAML keeps the value and drops the spelling: `id: 01`
 * is the number 1, `tech: 3.10` is 3.1, `version: 1.0` is 1. Where the
 * schema says "string", the spelling is the value, so the parser asks the
 * YAML node how it was written.
 *
 * Number fields and union fields (a table cell, a `stats` value) read the
 * number exactly as before.
 */

import { describe, expect, it } from 'vitest';
import { contractTerseAt, setYamlPath } from '../edit.js';
import { lintDocument } from '../lintDocument.js';
import { parseDocument } from '../parser.js';
import { validateDocument } from '../validate.js';
import { parseBlockBody } from '../yaml.js';
import type { TypedSegment } from '../types.js';

function block(type: string, body: string): { data: Record<string, unknown>; codes: string[] } {
  const doc = parseDocument('```' + type + '\n' + body + '\n```\n', 'x');
  const seg = doc.segments.find((s) => s.kind !== 'markdown') as TypedSegment;
  return {
    data: seg.data as Record<string, unknown>,
    codes: lintDocument(doc, 'x.md').map((d) => d.code),
  };
}

describe('a string field keeps the spelling of a number-like scalar', () => {
  it('node ids `01` and `02` match the terse edge that names them', () => {
    const { data, codes } = block(
      'flow',
      'nodes:\n  - { id: 01, label: Receive order }\n  - { id: 02, label: Ship order }\nedges:\n  - 01 -> 02',
    );
    const nodes = data['nodes'] as Array<{ id: string }>;
    expect(nodes.map((n) => n.id)).toEqual(['01', '02']);
    expect(data['edges']).toEqual([{ from: '01', to: '02' }]);
    // Before: the ids read "1" and "2", the edge named "01" and "02", and
    // both nodes warned as orphans.
    expect(codes).not.toContain('W_ORPHAN_NODE');
    expect(codes.filter((c) => c.startsWith('E_'))).toEqual([]);
  });

  it('keeps trailing zeros, a leading zero, a sign, an exponent, and a hex spelling', () => {
    const { data } = block(
      'block',
      'nodes:\n' +
        '  - { id: a, name: api, tech: 3.10 }\n' +
        '  - { id: b, name: db, tech: 1.0 }\n' +
        '  - { id: c, name: cache, tech: 007 }\n' +
        '  - { id: d, name: queue, tech: 1e3 }\n' +
        '  - { id: e, name: port, tech: 0x1F }\n' +
        '  - { id: f, name: plain, tech: 16 }',
    );
    const tech = (data['nodes'] as Array<{ tech: string }>).map((n) => n.tech);
    expect(tech).toEqual(['3.10', '1.0', '007', '1e3', '0x1F', '16']);
  });

  it('keeps the case of a boolean-like word', () => {
    const { data } = block('flow', 'nodes:\n  - { id: a, label: True }\n  - { id: b, label: false }\nedges:\n  - a -> b');
    expect((data['nodes'] as Array<{ label: string }>).map((n) => n.label)).toEqual(['True', 'false']);
  });

  it('keeps the spelling of a terse label that YAML split at its colon', () => {
    // `- a -> b: 2.0` is the one-pair map { 'a -> b': 2.0 }; the label is "2.0".
    const { data } = block('flow', 'nodes:\n  - { id: a, label: A }\n  - { id: b, label: B }\nedges:\n  - a -> b: 2.0\n  - b -> a: 010');
    expect(data['edges']).toEqual([
      { from: 'a', to: 'b', label: '2.0' },
      { from: 'b', to: 'a', label: '010' },
    ]);
  });

  it('keeps the spelling inside a block nested in an exhibit panel', () => {
    const { data } = block(
      'exhibit',
      'panels:\n  - block:\n      type: flow\n      nodes:\n        - { id: 01, label: In }\n        - { id: 02, label: Out }\n      edges:\n        - 01 -> 02',
    );
    const nested = (data['panels'] as Array<{ block: { nodes: Array<{ id: string }> } }>)[0]?.block;
    expect(nested?.nodes.map((n) => n.id)).toEqual(['01', '02']);
  });

  it('a quoted scalar is unchanged, and `meta.version: 1.0` no longer needs its quotes', () => {
    const quoted = block('flow', 'nodes:\n  - { id: "01", label: "1.0" }\n  - { id: b, label: B }\nedges:\n  - "01 -> b"');
    expect((quoted.data['nodes'] as Array<{ id: string; label: string }>)[0]).toEqual({ id: '01', label: '1.0' });
    expect(block('meta', 'title: Doc\nversion: 1.0').data['version']).toBe('1.0');
    expect(block('meta', 'title: Doc\nversion: "1.0"').data['version']).toBe('1.0');
  });
});

describe('number fields and union fields read the number, as before', () => {
  it('a grid coordinate and a chart value stay numbers', () => {
    const flow = block('flow', 'nodes:\n  - { id: a, label: A, col: 01, row: 1.0 }\n  - { id: b, label: B, col: 2, row: 1 }\nedges:\n  - a -> b');
    expect((flow.data['nodes'] as Array<{ col: number; row: number }>)[0]).toMatchObject({ col: 1, row: 1 });
    const chart = block('chart', 'kind: bar\nlabels: [a, b]\nseries:\n  - { label: Load, values: [1.0, 2.50] }');
    expect((chart.data['series'] as Array<{ values: number[] }>)[0]?.values).toEqual([1, 2.5]);
    expect(chart.codes.filter((c) => c.startsWith('E_'))).toEqual([]);
  });

  it('a table cell (string or number) keeps the number: quote it to keep the text', () => {
    const { data } = block('table', 'columns: [Name, Version]\nrows:\n  - [api, 1.10]\n  - [web, "1.10"]');
    expect(data['rows']).toEqual([
      ['api', 1.1],
      ['web', '1.10'],
    ]);
  });
});

describe('parseBlockBody', () => {
  it('returns the data `yaml.parse` returned, plus the spelling lookup', () => {
    const parsed = parseBlockBody('id: 01\ntech: 3.10\nlist: [1, 02]\nname: api\nquoted: "07"');
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.data).toEqual({ id: 1, tech: 3.1, list: [1, 2], name: 'api', quoted: '07' });
    expect(parsed.sourceAt?.(['id'])).toBe('01');
    expect(parsed.sourceAt?.(['tech'])).toBe('3.10');
    expect(parsed.sourceAt?.(['list', 1])).toBe('02');
    // Not a number or boolean scalar: no spelling to report.
    expect(parsed.sourceAt?.(['name'])).toBeUndefined();
    expect(parsed.sourceAt?.(['quoted'])).toBeUndefined();
    expect(parsed.sourceAt?.(['list'])).toBeUndefined();
    expect(parsed.sourceAt?.(['missing', 0])).toBeUndefined();
  });

  it('reports a parse error with its line and column, and an empty body as null', () => {
    const bad = parseBlockBody('a: [1, 2\nb: 3');
    expect(bad.ok).toBe(false);
    if (!bad.ok) {
      expect(bad.message.length).toBeGreaterThan(0);
      expect(bad.line).toBeGreaterThanOrEqual(1);
    }
    expect(parseBlockBody('')).toMatchObject({ ok: true, data: null });
  });
});

describe('an edit keeps the spelling, and rewrites only the item it changes', () => {
  const BODY =
    'nodes:\n' +
    '  - { id: 01, label: Receive order }   # intake\n' +
    '  - { id: 02, label: Ship order }\n' +
    'edges:\n' +
    '  - 01 -> 02';

  it('setting one field of one node leaves the other node line as written', () => {
    const next = setYamlPath(BODY, ['nodes', 1, 'label'], 'Ship the order', 'flow');
    expect(next).toContain('{ id: 01, label: Receive order } # intake');
    expect(next).toContain('label: Ship the order');
    const doc = parseDocument('```flow\n' + next + '\n```\n', 'x');
    const seg = doc.segments[0] as TypedSegment;
    expect(((seg.data as { nodes: Array<{ id: string }> }).nodes).map((n) => n.id)).toEqual(['01', '02']);
    expect(validateDocument(doc, 'x.md').filter((d) => d.level === 'error')).toEqual([]);
  });

  it('an edit to one line keeps the spelling of every untouched number', () => {
    const body = 'title: Budget\nitems:\n  - { label: A, value: 010 }\n  - { label: B, value: 1e3 }\n  - { label: C, value: 0x1F }\n  - { label: D, value: 2.50 }';
    const next = setYamlPath(body, ['title'], 'Latency budget');
    expect(next).toContain('value: 010');
    expect(next).toContain('value: 1e3');
    expect(next).toContain('value: 0x1F');
    expect(next).toContain('value: 2.50');
    // A number the edit replaces takes the new value, not the old spelling.
    const changed = setYamlPath(body, ['items', 0, 'value'], 12);
    expect(changed).toContain('{ label: A, value: 12 }');
    expect(changed).not.toContain('010');
  });

  it('a whole-list write with unchanged values reuses every node', () => {
    const doc = parseDocument('```flow\n' + BODY + '\n```\n', 'x');
    const nodes = ((doc.segments[0] as TypedSegment).data as { nodes: unknown[] }).nodes;
    // The values Studio holds are the parser's ("01"); the edit must see the
    // same value in the YAML node, or it rewrites the line.
    const next = setYamlPath(BODY, ['nodes'], [nodes[1], nodes[0]], 'flow');
    expect(next).toContain('{ id: 01, label: Receive order } # intake');
    expect(next.indexOf('id: 02')).toBeLessThan(next.indexOf('id: 01'));
  });

  it('contracting an item to its terse line keeps the spelling', () => {
    const body = 'nodes:\n  - { id: a, label: A }\n  - { id: b, label: B }\nedges:\n  - { from: a, to: b, label: 2.0 }';
    const next = contractTerseAt(body, ['edges', 0], 'flow');
    // The label is a string now, so the terse line quotes it: bare `2.0`
    // would read back as a number.
    expect(next).toContain('- a -> b: "2.0"');
    const seg = parseDocument('```flow\n' + next + '\n```\n', 'x').segments[0] as TypedSegment;
    expect((seg.data as { edges: unknown[] }).edges).toEqual([{ from: 'a', to: 'b', label: '2.0' }]);
  });
});
