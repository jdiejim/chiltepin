/**
 * Three terse lines the sugar once misread (`blocks/normalize.ts`).
 *
 * - okr: `· 1%` came out as `progress: 1` (100%): the `%` was dropped
 *   before the "above 1 is a percentage" rule ran.
 * - edges and messages: a label that starts and ends with a quote lost both,
 *   also when they belonged to two words: `"A" or "B"` became `A" or "B`.
 * - eventcontract fields: the first colon anywhere in the line was read as
 *   the `name:` separator, so the type `string (HH:MM)` became
 *   `string (HH MM)`.
 */

import { describe, expect, it } from 'vitest';
import { contractTerseValue } from '../blocks/normalize.js';
import { parseDocument } from '../parser.js';
import { validateDocument } from '../validate.js';

const fence = (type: string, body: string) => '```' + type + '\n' + body + '\n```\n';
function block(type: string, body: string): { data: Record<string, unknown>; errors: string[] } {
  const doc = parseDocument(fence(type, body), 't');
  const seg = doc.segments[0];
  const data = (seg !== undefined && seg.kind !== 'markdown' ? seg.data : {}) as Record<string, unknown>;
  return { data, errors: validateDocument(doc, 't.md').filter((d) => d.level === 'error').map((d) => d.message) };
}

describe('okr key result progress', () => {
  const krs = (lines: readonly string[]) => {
    const { data, errors } = block('okr', 'items:\n  - objective: Grow\n    krs:\n' + lines.map((l) => `      - "${l}"`).join('\n'));
    expect(errors).toEqual([]);
    const items = data['items'] as { krs: { kr: string; progress: number }[] }[];
    return (items[0]?.krs ?? []).map((k) => k.progress);
  };

  it('a value with `%` is a percentage whatever its size', () => {
    expect(krs(['Churn · 1%', 'Ship · 0.5%', 'Hire · 100%', 'Sell · 60%', 'Wait · 0%'])).toEqual([0.01, 0.005, 1, 0.6, 0]);
  });

  it('a bare value keeps its reading: a fraction up to 1, a percentage above it', () => {
    expect(krs(['Done · 1', 'Half · 0.5', 'Most · 60', 'None · 0'])).toEqual([1, 0.5, 0.6, 0]);
  });

  it('a small fraction has no bare terse spelling, so an edit keeps the object form', () => {
    expect(contractTerseValue('okr', ['items', 0, 'krs'], { kr: 'Churn', progress: 0.01 })).toBeUndefined();
    expect(contractTerseValue('okr', ['items', 0, 'krs'], { kr: 'Sell', progress: 0.6 })).toBe('Sell · 60');
  });
});

describe('quotes in a terse label', () => {
  const label = (type: string, list: string, line: string) => {
    const { data } = block(type, `${list}:\n  - ${line}`);
    return (data[list] as { label?: string }[])[0]?.label;
  };

  it('keeps a label whose first and last quote belong to different words', () => {
    expect(label('flow', 'edges', `a -> b: '"A" or "B"'`)).toBe('"A" or "B"');
    expect(label('sequence', 'messages', `App -> Auth: '"yes" then "no"'`)).toBe('"yes" then "no"');
    expect(label('flow', 'edges', `'a -> b: ''x'' and ''y'''`)).toBe("'x' and 'y'");
  });

  it('still drops one pair that wraps the whole label', () => {
    expect(label('flow', 'edges', `'a -> b: "yes"'`)).toBe('yes');
    expect(label('flow', 'edges', `"a -> b: 'no'"`)).toBe('no');
    expect(label('sequence', 'messages', `'App -> Auth: "POST /token"'`)).toBe('POST /token');
  });
});

describe('eventcontract field lines', () => {
  const field = (line: string) => {
    const { data, errors } = block('eventcontract', `name: order.created\nschema:\n  - ${line}`);
    expect(errors).toEqual([]);
    return (data['schema'] as Record<string, unknown>[])[0];
  };

  it('keeps a colon that belongs to the type', () => {
    expect(field('"at string (HH:MM) required — when the order closed"')).toEqual({
      name: 'at',
      type: 'string (HH:MM)',
      required: true,
      desc: 'when the order closed',
    });
    expect(field('"ratio string (1:N)"')).toEqual({ name: 'ratio', type: 'string (1:N)' });
  });

  it('still reads the unquoted `name: type` line YAML turns into a map', () => {
    expect(field('order_id: uuid required')).toEqual({ name: 'order_id', type: 'uuid', required: true });
    expect(field('total: number — sum of the lines')).toEqual({ name: 'total', type: 'number', desc: 'sum of the lines' });
  });

  it('reads both colons when the name has one and the type has one', () => {
    expect(field('"at: string (HH:MM)"')).toEqual({ name: 'at', type: 'string (HH:MM)' });
    expect(field('"id:uuid required"')).toEqual({ name: 'id', type: 'uuid', required: true });
  });
});
