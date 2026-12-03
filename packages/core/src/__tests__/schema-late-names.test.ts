/**
 * Relation and `ref` names in the schema importers (`import/schemaModel.ts`).
 *
 * The name a table goes by (`users` or `app.users`) is known only when every
 * table is declared. The SQL importer once wrote a foreign key's names as it
 * read the statement, so two `users` tables in two schemas left the relation
 * pointing at a bare `users` that named neither.
 */

import { describe, expect, it } from 'vitest';
import { convertDbml } from '../import/dbml.js';
import { convertPrisma } from '../import/prisma.js';
import { convertSqlDdl } from '../import/sqlddl.js';

interface ErdData {
  entities?: { name: string; columns?: { name: string; ref?: string }[] }[];
  relations?: { from: string; to: string; card?: string; fromCol?: string; toCol?: string }[];
  groups?: { name: string; entities: string[] }[];
}

function data(r: ReturnType<typeof convertSqlDdl>): ErdData {
  if (!r.ok) throw new Error(`expected a conversion, got: ${r.message}`);
  return r.data as ErdData;
}
const names = (d: ErdData) => (d.entities ?? []).map((e) => e.name);
const refOf = (d: ErdData, entity: string, column: string) =>
  (d.entities ?? []).find((e) => e.name === entity)?.columns?.find((c) => c.name === column)?.ref;

/** Every relation end and every `ref` names an entity of the same data. */
function expectNamesResolve(d: ErdData): void {
  const known = new Set(names(d));
  for (const r of d.relations ?? []) {
    expect(known.has(r.from)).toBe(true);
    expect(known.has(r.to)).toBe(true);
  }
  for (const e of d.entities ?? []) {
    for (const c of e.columns ?? []) {
      if (c.ref !== undefined) expect(known.has(c.ref.slice(0, c.ref.lastIndexOf('.')))).toBe(true);
    }
  }
}

describe('sql: a foreign key names its tables as the erd names them', () => {
  it('an inline REFERENCES to one of two same-named tables', () => {
    const d = data(
      convertSqlDdl(
        'CREATE TABLE auth.users (id int primary key);\n' +
          'CREATE TABLE app.users (id int primary key);\n' +
          'CREATE TABLE app.orders (id int primary key, user_id int REFERENCES app.users(id));\n',
      ),
    );
    expect(names(d)).toEqual(['auth.users', 'app.users', 'orders']);
    expect(d.relations).toEqual([{ from: 'orders', to: 'app.users', card: 'N:1', fromCol: 'user_id', toCol: 'id' }]);
    expect(refOf(d, 'orders', 'user_id')).toBe('app.users.id');
    expectNamesResolve(d);
  });

  it('a second table of the same name declared AFTER the foreign key', () => {
    const d = data(
      convertSqlDdl(
        'CREATE TABLE app.users (id int primary key);\n' +
          'CREATE TABLE app.orders (id int primary key, user_id int REFERENCES app.users(id));\n' +
          'CREATE TABLE auth.users (id int primary key);\n',
      ),
    );
    expect(d.relations?.[0]).toMatchObject({ from: 'orders', to: 'app.users' });
    expect(refOf(d, 'orders', 'user_id')).toBe('app.users.id');
    expectNamesResolve(d);
  });

  it('a table-level FOREIGN KEY and an ALTER TABLE … ADD FOREIGN KEY', () => {
    const d = data(
      convertSqlDdl(
        'CREATE TABLE auth.users (id int primary key);\n' +
          'CREATE TABLE app.users (id int primary key);\n' +
          'CREATE TABLE app.orders (id int primary key, user_id int, FOREIGN KEY (user_id) REFERENCES app.users (id));\n' +
          'CREATE TABLE app.audits (id int primary key, actor_id int);\n' +
          'ALTER TABLE ONLY app.audits ADD CONSTRAINT fk_actor FOREIGN KEY (actor_id) REFERENCES auth.users (id);\n',
      ),
    );
    expect(d.relations?.map((r) => `${r.from}>${r.to}`)).toEqual(['orders>app.users', 'audits>auth.users']);
    expect(refOf(d, 'audits', 'actor_id')).toBe('auth.users.id');
    expectNamesResolve(d);
  });

  it('a both-sides qualified pair: the child is one of the same-named tables too', () => {
    const d = data(
      convertSqlDdl(
        'CREATE TABLE a.items (id int primary key);\n' +
          'CREATE TABLE b.items (id int primary key, parent_id int REFERENCES a.items(id));\n',
      ),
    );
    expect(d.relations).toEqual([{ from: 'b.items', to: 'a.items', card: 'N:1', fromCol: 'parent_id', toCol: 'id' }]);
    expectNamesResolve(d);
  });

  it('a unique table name stays bare, as before', () => {
    const d = data(convertSqlDdl('CREATE TABLE users (id int primary key);\nCREATE TABLE orders (user_id int REFERENCES users(id));\n'));
    expect(d.relations).toEqual([{ from: 'orders', to: 'users', card: 'N:1', fromCol: 'user_id', toCol: 'id' }]);
    expect(refOf(d, 'orders', 'user_id')).toBe('users.id');
  });
});

describe('dbml and prisma name relations the same way', () => {
  it('dbml: a Ref to a table no Table block declares, when another schema has that name', () => {
    const d = data(
      convertDbml(
        'Table auth.users {\n  id uuid [pk]\n}\n' +
          'Table orders {\n  id uuid [pk]\n  user_id uuid\n}\n' +
          'TableGroup core {\n  auth.users\n  orders\n}\n' +
          'Ref: orders.user_id > billing.users.id\n',
      ),
    );
    expect(names(d)).toEqual(['auth.users', 'orders', 'billing.users']);
    expect(d.relations?.[0]).toMatchObject({ from: 'orders', to: 'billing.users' });
    expect(refOf(d, 'orders', 'user_id')).toBe('billing.users.id');
    expect(d.groups).toEqual([{ name: 'core', entities: ['auth.users', 'orders'] }]);
    expectNamesResolve(d);
  });

  it('dbml: a many-to-many Ref between same-named tables', () => {
    const d = data(
      convertDbml(
        'Table a.tags {\n  id int [pk]\n}\nTable b.tags {\n  id int [pk]\n}\nRef: a.tags.id <> b.tags.id\n',
      ),
    );
    expect(d.relations).toEqual([{ from: 'a.tags', to: 'b.tags', card: 'N:M' }]);
  });

  it('prisma: an implicit many-to-many keeps its names', () => {
    const d = data(
      convertPrisma('model Post {\n  id Int @id\n  tags Tag[]\n}\nmodel Tag {\n  id Int @id\n  posts Post[]\n}\n'),
    );
    expect(d.relations).toEqual([{ from: 'Post', to: 'Tag', card: 'N:M' }]);
    expectNamesResolve(d);
  });
});
