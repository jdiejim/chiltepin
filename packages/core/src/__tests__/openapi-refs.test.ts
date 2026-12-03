/**
 * OpenAPI specs the importer once refused or broke (`import/openapi/`).
 *
 * - A `$ref` parameter has no `name` / `in` of its own, and the schema made
 *   both required, so one shared parameter failed the whole import. The
 *   generator never reads parameters.
 * - OpenAPI 3.1 writes a nullable type as a list (`[string, 'null']`).
 * - A property named `@type` went into the erd bare, which is not YAML.
 */

import { describe, expect, it } from 'vitest';
import { openapiToMarkdown, parseDocument, parseOpenApi, resolveRefs, validateDocument } from '../index.js';

const HEAD = 'openapi: 3.1.0\ninfo: { title: Shop, version: "1" }\n';

function errorsOf(md: string): string[] {
  const doc = parseDocument(md, 'api');
  return [...validateDocument(doc, 'api.md'), ...resolveRefs([{ doc, file: 'api.md' }]).diagnostics]
    .filter((d) => d.level === 'error')
    .map((d) => `${d.code} ${d.message}`);
}

describe('$ref parameters', () => {
  const SPEC =
    HEAD +
    `paths:
  /users:
    parameters:
      - $ref: '#/components/parameters/Tenant'
    get:
      summary: List users
      parameters:
        - $ref: '#/components/parameters/Limit'
        - { name: q, in: query, schema: { type: string } }
      responses:
        '200': { description: OK }
components:
  parameters:
    Limit: { name: limit, in: query, schema: { type: integer } }
    Tenant: { name: tenant, in: header, schema: { type: string } }
`;

  it('parse, on an operation and on a path item', () => {
    const spec = parseOpenApi(SPEC);
    expect(spec.paths?.['/users']?.get?.parameters).toHaveLength(2);
    expect(spec.paths?.['/users']?.parameters).toEqual([{ $ref: '#/components/parameters/Tenant' }]);
  });

  it('give a document that validates', () => {
    const md = openapiToMarkdown(parseOpenApi(SPEC));
    expect(md).toContain('## GET /users');
    expect(errorsOf(md)).toEqual([]);
  });

  it('an inline parameter still needs its name', () => {
    const bad = HEAD + 'paths:\n  /users:\n    get:\n      parameters:\n        - { in: query }\n';
    expect(() => parseOpenApi(bad)).toThrow(/parameters/);
  });
});

describe('OpenAPI 3.1 type lists', () => {
  const SPEC =
    HEAD +
    `components:
  schemas:
    User:
      type: [object, 'null']
      required: [id, nick, tags]
      properties:
        id: { type: string, format: uuid }
        nick: { type: [string, 'null'] }
        age: { type: ['null', integer] }
        tags: { type: array, items: { type: [string, 'null'] } }
`;

  it('parse', () => {
    expect(() => parseOpenApi(SPEC)).not.toThrow();
  });

  it('name the first type that is not null', () => {
    const md = openapiToMarkdown(parseOpenApi(SPEC));
    expect(md).toContain('  - name: User\n');
    expect(md).toContain('- { name: id, type: "uuid", pk: true }');
    expect(md).toContain('- { name: nick, type: "string" }');
    expect(md).toContain('- { name: age, type: "int?" }');
    expect(md).toContain('- { name: tags, type: "string[]" }');
    expect(errorsOf(md)).toEqual([]);
  });
});

describe('names in the generated erd', () => {
  const SPEC =
    HEAD +
    `components:
  schemas:
    Thing:
      type: object
      properties:
        '@type': { type: string }
        'first name': { type: string }
        'x:y': { type: string }
        'null': { type: string }
        '404': { type: string }
        $id: { type: string }
        order_id: { type: string }
        größe: { type: number }
    'Page<User>':
      type: object
      properties:
        id: { type: string }
`;

  it('are quoted when YAML would read them as something else', () => {
    const md = openapiToMarkdown(parseOpenApi(SPEC));
    expect(md).toContain('- { name: "@type", type: "string?" }');
    expect(md).toContain('- { name: "first name", type: "string?" }');
    expect(md).toContain('- { name: "x:y", type: "string?" }');
    expect(md).toContain('- { name: "null", type: "string?" }');
    expect(md).toContain('- { name: "404", type: "string?" }');
    expect(md).toContain('  - name: "Page<User>"\n');
  });

  it('stay bare when they are plain, so an unchanged spec gives the same text', () => {
    const md = openapiToMarkdown(parseOpenApi(SPEC));
    expect(md).toContain('  - name: Thing\n');
    expect(md).toContain('- { name: $id, type: "string?" }');
    expect(md).toContain('- { name: order_id, type: "string?", fk: true }');
    expect(md).toContain('- { name: größe, type: "number?" }');
  });

  it('give an erd that parses back to the same names', () => {
    const md = openapiToMarkdown(parseOpenApi(SPEC));
    expect(errorsOf(md)).toEqual([]);
    const erd = parseDocument(md, 'api').segments.find((s) => s.kind === 'erd');
    const data = (erd !== undefined && erd.kind === 'erd' ? erd.data : {}) as {
      entities?: { name: string; columns?: { name: string }[] }[];
    };
    expect(data.entities?.map((e) => e.name)).toEqual(['Page<User>', 'Thing']);
    // JavaScript lists an integer-like key (`404`) first.
    expect(data.entities?.[1]?.columns?.map((c) => c.name)).toEqual([
      '404', '@type', 'first name', 'x:y', 'null', '$id', 'order_id', 'größe',
    ]);
  });
});
