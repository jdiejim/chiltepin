/**
 * `rescueInlineCommas` and block scalars. The rescue reads source lines, and
 * a line of a `|` or `>` scalar is the author's text, not YAML: a
 * `{ id: order.id, items, total }` line in a code sample was once rewritten
 * to `{ id: "order.id, items, total" }` before the parser saw it.
 */

import { describe, expect, it } from 'vitest';
import { rescueInlineCommas } from '../blocks/rescue.js';
import { parseDocument } from '../parser.js';
import { validateDocument } from '../validate.js';

const dataOf = (md: string): Record<string, unknown> => {
  const seg = parseDocument(md, 't').segments.find((s) => s.kind !== 'markdown');
  return (seg?.data ?? {}) as Record<string, unknown>;
};

describe('a block scalar is left as written', () => {
  it('keeps an object literal inside `code: |`', () => {
    const md = '```code\nlang: js\ncode: |\n  await api.post(\n    { id: order.id, items, total }\n  );\n```\n';
    expect(dataOf(md)['code']).toBe('await api.post(\n  { id: order.id, items, total }\n);\n');
    expect(validateDocument(parseDocument(md, 't'), 't.md')).toEqual([]);
  });

  it('keeps one inside a folded `body: >-`', () => {
    const raw = 'tone: note\nbody: >-\n  The handler returns\n  { status: 200, body }\n  to the caller.';
    expect(rescueInlineCommas(raw)).toBe(raw);
    expect(dataOf('```callout\n' + raw + '\n```\n')['body']).toBe('The handler returns { status: 200, body } to the caller.');
  });

  it.each(['|', '>', '|-', '|+', '>-', '|2', '|2-', '>+1', '|  # the sample'])('reads the header `%s`', (head) => {
    const raw = `code: ${head}\n    { a: 1, b c, d }\ntitle: x`;
    expect(rescueInlineCommas(raw)).toBe(raw);
  });

  it('reads a scalar that is a sequence item, with and without a key', () => {
    const keyed = 'blocks:\n  - code: |\n      { a: 1, b c, d }\n    title: x';
    expect(rescueInlineCommas(keyed)).toBe(keyed);
    const bare = 'items:\n  - |\n    { a: 1, b c, d }\n  - plain';
    expect(rescueInlineCommas(bare)).toBe(bare);
  });

  it('keeps blank lines and deeper lines inside the scalar', () => {
    const raw = 'code: |\n  first\n\n    { a: 1, b c, d }\n\n  { e: 2, f g, h }';
    expect(rescueInlineCommas(raw)).toBe(raw);
  });
});

describe('the rescue still runs outside the scalar', () => {
  it('repairs an inline map on the first line after a scalar ends', () => {
    const raw = 'blocks:\n  - code: |\n      { a: 1, b c, d }\n    meta: { label: Hold as BACKORDERED, email ETA }';
    expect(rescueInlineCommas(raw)).toBe(
      'blocks:\n  - code: |\n      { a: 1, b c, d }\n    meta: { label: "Hold as BACKORDERED, email ETA" }',
    );
  });

  it('repairs a list item that follows a scalar item', () => {
    const raw = 'nodes:\n  - note: |\n      { x: 1, y z }\n  - { id: hold, label: Hold as BACKORDERED, email ETA }';
    expect(rescueInlineCommas(raw)).toBe(
      'nodes:\n  - note: |\n      { x: 1, y z }\n  - { id: hold, label: "Hold as BACKORDERED, email ETA" }',
    );
  });

  it('does not take a value that only ends in `|` or `>` for a scalar header', () => {
    const raw = 'title: a > b |\nitem: { label: Hold as BACKORDERED, email ETA }';
    expect(rescueInlineCommas(raw)).toBe('title: a > b |\nitem: { label: "Hold as BACKORDERED, email ETA" }');
  });

  it('a body with no scalar is repaired as before', () => {
    expect(rescueInlineCommas('- { id: hold, label: Hold as BACKORDERED, email ETA }')).toBe(
      '- { id: hold, label: "Hold as BACKORDERED, email ETA" }',
    );
  });
});
