/**
 * Lookups by a word an author typed (`own.ts`). `table[word]` on a plain
 * object also finds `constructor`, `toString` and `__proto__`, so a doc that
 * said `block: { type: constructor }` once made `validateDocument` throw a
 * `TypeError`. Core returns diagnostics for a typo; it never throws.
 */

import { describe, expect, it } from 'vitest';
import { contractTerseValue, hasTerseGrammar } from '../blocks/normalize.js';
import { setYamlPath } from '../edit.js';
import { csvToStatustable, suggestCsvImport } from '../import/csv.js';
import { openapiToMarkdown } from '../import/openapi/generate.js';
import { parseOpenApi } from '../import/openapi/parse.js';
import { lintInline } from '../inlineLint.js';
import { lintDocument } from '../lintDocument.js';
import { own } from '../own.js';
import { parseDocument } from '../parser.js';
import { BLOCK_TYPE_SET } from '../types.js';

const INHERITED = ['constructor', 'toString', 'valueOf', 'hasOwnProperty', '__proto__'];
const fence = (type: string, body: string) => '```' + type + '\n' + body + '\n```\n';
const lint = (md: string) => lintDocument(parseDocument(md, 't'), 't.md');

describe('own', () => {
  it('finds an own key and nothing the object inherits', () => {
    const table: Record<string, number> = { a: 1 };
    expect(own(table, 'a')).toBe(1);
    for (const word of INHERITED) expect(own(table, word)).toBeUndefined();
  });
});

describe('a nested block type that is an inherited name', () => {
  it.each(INHERITED)('gallery `type: %s` is an unknown block type, not a crash', (word) => {
    const diags = lint(fence('gallery', `items:\n  - block: { type: ${word} }`));
    expect(diags.filter((d) => d.level === 'error').map((d) => `${d.code} ${d.message}`)).toEqual([
      `E_SCHEMA gallery: items.0.block.type: Unknown block type "${word}"`,
    ]);
  });

  it.each(INHERITED)('exhibit `type: %s` is an unknown block type, not a crash', (word) => {
    const diags = lint(fence('exhibit', `panels:\n  - block: { type: ${word} }`));
    expect(diags.filter((d) => d.level === 'error').map((d) => `${d.code} ${d.message}`)).toEqual([
      `E_SCHEMA exhibit: panels.0.block.type: Unknown block type "${word}"`,
    ]);
  });

  it('a field named like an inherited member is one unknown-field error', () => {
    const diags = lint(fence('table', 'constructor: 1\ncolumns: [a]\nrows: [[1]]'));
    expect(diags.map((d) => d.message)).toEqual(["table: unknown field 'constructor'"]);
  });
});

describe('a Mermaid body that starts with an inherited name', () => {
  it.each(INHERITED)('`%s` is no diagram keyword: the fence stays prose', (word) => {
    const doc = parseDocument(fence('mermaid', `${word}\n  A --> B`), 't');
    expect(doc.segments.map((s) => s.kind)).toEqual(['markdown']);
    for (const seg of doc.segments) expect(seg.kind === 'markdown' || BLOCK_TYPE_SET.has(seg.kind)).toBe(true);
    expect(lintDocument(doc, 't.md')).toEqual([]);
  });
});

describe('an icon-shaped inherited name', () => {
  it('gets the plain unknown-icon hint, with no function text in it', () => {
    const [d] = lintInline(parseDocument('Hello :constructor: world\n', 't'), 't.md');
    expect(d?.code).toBe('W_INLINE_UNKNOWN');
    expect(d?.hint).toBe('Use an icon that `chiltepin block list` lists, or remove the colons.');
    expect(d?.suggestions).toBeUndefined();
  });
});

describe('a CSV status column of inherited names', () => {
  const csv = 'task,phase\nShip,constructor\nTest,constructor\n';

  it('is not taken for a column of known status words', () => {
    expect(suggestCsvImport(csv).kind).toBe('table');
  });

  it('gets a fallback colour when the caller names the column', () => {
    const res = csvToStatustable(csv, { statusColumn: 'phase' });
    expect(res.data?.statuses).toEqual([{ label: 'constructor', color: 'blue' }]);
  });
});

describe('terse grammars', () => {
  it('a field path that is an inherited name has no grammar', () => {
    for (const word of INHERITED) expect(hasTerseGrammar('sequence', [word])).toBe(false);
    expect(hasTerseGrammar('sequence', ['messages'])).toBe(true);
  });

  it('a whole-list write under such a key is a plain write', () => {
    const raw = 'constructor:\n  - a -> b';
    expect(setYamlPath(raw, ['constructor'], ['a -> b', 'b -> c'], 'sequence')).toBe('constructor:\n  - a -> b\n  - b -> c');
  });

  it('a `kind` or `card` that is an inherited name has no terse spelling', () => {
    expect(contractTerseValue('flow', ['edges'], { from: 'a', to: 'b', kind: 'constructor' })).toBeUndefined();
    expect(contractTerseValue('sequence', ['messages'], { from: 'a', to: 'b', kind: 'toString' })).toBeUndefined();
    expect(
      contractTerseValue('erd', ['relations'], { from: 'a', to: 'b', card: 'constructor', identifying: false }),
    ).toBeUndefined();
  });
});

describe('an OpenAPI type that is an inherited name', () => {
  it('prints as written', () => {
    const spec = parseOpenApi(
      'openapi: 3.0.0\ninfo: { title: T, version: "1" }\ncomponents:\n  schemas:\n    Thing:\n      type: object\n      required: [x]\n      properties:\n        x: { type: constructor }\n',
    );
    expect(openapiToMarkdown(spec)).toContain('- { name: x, type: "constructor" }');
  });
});
