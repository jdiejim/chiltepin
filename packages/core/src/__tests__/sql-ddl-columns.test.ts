/**
 * SQL DDL columns the importer once misread (`import/sqlddl.ts`).
 *
 * - A column whose name is a word that also starts a table constraint
 *   (`key`, `index`, `period`, `like`, `check`): PostgreSQL and SQLite accept
 *   those names bare. The column was dropped, and `key varchar(255)` left a
 *   phantom column named `255`.
 * - A PostgreSQL array type (`text[]`): the brackets were read as a SQL
 *   Server quoted identifier, so the type came out as `text ` or `integer 3`.
 */

import { describe, expect, it } from 'vitest';
import { convertSqlDdl } from '../import/sqlddl.js';

interface Column {
  name: string;
  type?: string;
  pk?: boolean;
  unique?: boolean;
  nullable?: boolean;
  index?: boolean;
  default?: string;
}
interface Entity {
  name: string;
  columns?: Column[];
  indexes?: { columns: string[]; unique?: boolean; name?: string }[];
}

function entity(sql: string, name?: string): Entity {
  const r = convertSqlDdl(sql);
  if (!r.ok) throw new Error(`expected a conversion, got: ${r.message}`);
  const all = (r.data as { entities?: Entity[] }).entities ?? [];
  const e = name === undefined ? all[0] : all.find((x) => x.name === name);
  if (e === undefined) throw new Error('entity not found');
  return e;
}
const cols = (e: Entity) => (e.columns ?? []).map((c) => `${c.name} ${c.type ?? ''}`.trim());

describe('a column named like a constraint keyword', () => {
  it('`key text PRIMARY KEY` is a column, with no empty index beside it', () => {
    const e = entity('CREATE TABLE settings (\n  key text PRIMARY KEY,\n  value jsonb NOT NULL\n);');
    expect(e.columns).toEqual([
      { name: 'key', type: 'text', pk: true },
      { name: 'value', type: 'jsonb', nullable: false },
    ]);
    expect(e.indexes).toBeUndefined();
  });

  it('`key varchar(255)` keeps its length as the type, not as a column', () => {
    const e = entity('CREATE TABLE kv (id int primary key, key varchar(255) NOT NULL, key2 enum(\'a\',\'b\'));');
    expect(cols(e)).toEqual(['id int', 'key varchar(255)', 'key2 enum']);
    expect(e.indexes).toBeUndefined();
  });

  it('`index`, `period`, `like`, `check`, `fulltext` and `spatial` are columns when a type follows', () => {
    const e = entity(
      'CREATE TABLE t (\n  index integer NOT NULL,\n  period text,\n  like boolean NOT NULL,\n  check boolean DEFAULT false,\n  fulltext text,\n  spatial geometry\n);',
    );
    expect(cols(e)).toEqual(['index integer', 'period text', 'like boolean', 'check boolean', 'fulltext text', 'spatial geometry']);
  });

  it('`like text` alone is a column: `text` is a type, not a table to copy', () => {
    expect(cols(entity('CREATE TABLE t (id int, like text);'))).toEqual(['id int', 'like text']);
  });

  it('ALTER TABLE … ADD reads the same names as columns', () => {
    const e = entity('CREATE TABLE t (id int);\nALTER TABLE t ADD key text, ADD COLUMN period int;');
    expect(cols(e)).toEqual(['id int', 'key text', 'period int']);
  });
});

describe('the constraints those words start still parse', () => {
  it('MySQL KEY / INDEX with and without a name', () => {
    const e = entity(
      'CREATE TABLE t (\n  a int,\n  b int,\n  c int,\n  KEY (a),\n  KEY idx_b (b),\n  INDEX idx_bc (b, c),\n  KEY idx_u USING BTREE (c),\n  UNIQUE KEY uq_ab (a, b)\n);',
    );
    expect(cols(e)).toEqual(['a int', 'b int', 'c int']);
    expect(e.columns?.find((c) => c.name === 'a')?.index).toBe(true);
    expect(e.columns?.find((c) => c.name === 'b')?.index).toBe(true);
    expect(e.indexes).toEqual([{ columns: ['b', 'c'] }, { columns: ['a', 'b'], unique: true }]);
  });

  it('an index type before the column list (`USING BTREE`) keeps the columns', () => {
    const e = entity('CREATE TABLE t (\n  a int,\n  b int,\n  KEY idx_ab USING BTREE (a, b),\n  UNIQUE KEY uq_a USING HASH (a)\n);');
    expect(e.indexes).toEqual([{ columns: ['a', 'b'] }]);
    expect(e.columns?.find((c) => c.name === 'a')?.unique).toBe(true);
  });

  it('CHECK, LIKE, PERIOD FOR, EXCLUDE, FULLTEXT and SPATIAL items add no column', () => {
    const e = entity(
      'CREATE TABLE t (\n  a int,\n  body text,\n  CHECK (a > 0),\n  LIKE parent INCLUDING ALL,\n  PERIOD FOR SYSTEM_TIME (a, a),\n  EXCLUDE USING gist (a WITH =),\n  FULLTEXT KEY ft_body (body),\n  SPATIAL INDEX sp (body)\n);',
    );
    expect(cols(e)).toEqual(['a int', 'body text']);
  });

  it('a quoted or bracketed keyword was always a column and still is', () => {
    expect(cols(entity('CREATE TABLE t (`key` varchar(64), "index" int, [check] bit);'))).toEqual([
      'key varchar(64)',
      'index int',
      'check bit',
    ]);
  });
});

describe('PostgreSQL array types', () => {
  it('keeps the brackets on the type', () => {
    const e = entity(
      'CREATE TABLE posts (\n  id uuid PRIMARY KEY,\n  tags text[] NOT NULL,\n  scores integer[3],\n  grid numeric(10,2)[][],\n  loose int []\n);',
    );
    expect(e.columns).toEqual([
      { name: 'id', type: 'uuid', pk: true },
      { name: 'tags', type: 'text[]', nullable: false },
      { name: 'scores', type: 'integer[3]' },
      { name: 'grid', type: 'numeric(10,2)[][]' },
      { name: 'loose', type: 'int[]' },
    ]);
  });

  it('a comma inside an ARRAY[…] default does not split the column', () => {
    const e = entity("CREATE TABLE t (\n  tags text[] DEFAULT ARRAY['a','b']::text[],\n  n int NOT NULL\n);");
    expect(cols(e)).toEqual(['tags text[]', 'n int']);
    expect(e.columns?.[1]).toEqual({ name: 'n', type: 'int', nullable: false });
  });

  it('SQL Server bracket identifiers still read as names', () => {
    const e = entity('CREATE TABLE [dbo].[Order Details] (\n  [Id] [int] NOT NULL,\n  [Unit Price] [decimal](18, 2)\n);');
    expect(e.name).toBe('Order Details');
    expect(cols(e)).toEqual(['Id int', 'Unit Price decimal(18,2)']);
  });
});
