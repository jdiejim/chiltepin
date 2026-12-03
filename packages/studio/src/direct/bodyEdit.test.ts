/**
 * The body-level writes the Edit Sheet uses.
 *
 * The sheet edits a DRAFT body, not a document, but its form and its preview
 * address the same canonical (sugar-expanded) data the canvas does. These
 * tests commit the paths the form and the preview layer emit against bodies
 * written in terse form, and re-validate the block after every write: the
 * draft that Done writes to disk must stay a valid block, and every line the
 * edit did not touch must stay as written.
 */

import { describe, expect, it } from 'vitest';
import { parseDocument, validateDocument, type BlockType } from 'chiltepin-core';
import { gridMoveSets, kanbanCardMoveSets } from './drag.js';
import { deletePathInBody, setPathInBody, setPathsInBody } from './host.js';

function docOf(kind: BlockType, body: string): ReturnType<typeof parseDocument> {
  return parseDocument('```' + kind + '\n' + body + '\n```\n', 't');
}

function dataOf(kind: BlockType, body: string): Record<string, unknown> {
  const seg = docOf(kind, body).segments[0];
  if (seg === undefined || seg.kind === 'markdown') throw new Error('expected a typed block');
  return seg.data as Record<string, unknown>;
}

function errorsOf(kind: BlockType, body: string): string[] {
  return validateDocument(docOf(kind, body), 't.md')
    .filter((d) => d.level === 'error')
    .map((d) => `${d.code}: ${d.message}`);
}

const SEQUENCE = [
  'actors:',
  '  - { id: App, name: App }',
  '  - { id: Auth, name: Auth }',
  'messages:',
  '  - App -> Auth: POST /token',
  '  - Auth --> App: 200 ok',
  '  - "App -> Auth: retry"',
].join('\n');

describe('Edit Sheet writes on terse items', () => {
  it('a field of a terse message lands in the message, and the line stays terse', () => {
    const out = setPathInBody(SEQUENCE, 'sequence', ['messages', 1, 'label'], '201 created');
    expect(errorsOf('sequence', out)).toEqual([]);
    expect(out).toContain('  - App -> Auth: POST /token\n  - Auth --> App: 201 created\n');
    // The untouched lines keep their exact text.
    expect(out).toContain('  - "App -> Auth: retry"');
    expect(out).toContain('  - { id: App, name: App }');
  });

  it('a field of a QUOTED terse item lands instead of throwing', () => {
    const out = setPathInBody(SEQUENCE, 'sequence', ['messages', 2, 'label'], 'again');
    expect(errorsOf('sequence', out)).toEqual([]);
    expect((dataOf('sequence', out)['messages'] as unknown[])[2]).toEqual({ from: 'App', to: 'Auth', label: 'again' });
    expect(out).toContain('  - Auth --> App: 200 ok\n');
  });

  it('a field the arrow cannot say expands ONLY that item', () => {
    const out = setPathInBody(SEQUENCE, 'sequence', ['messages', 0, 'summary'], 'The app asks for a token.');
    expect(errorsOf('sequence', out)).toEqual([]);
    expect(out).toContain('summary: The app asks for a token.');
    expect(out).toContain('  - Auth --> App: 200 ok\n  - "App -> Auth: retry"');
  });

  it('clearing an optional field of a terse item removes it', () => {
    const out = deletePathInBody(SEQUENCE, 'sequence', ['messages', 1, 'label']);
    expect(errorsOf('sequence', out)).toEqual([]);
    expect((dataOf('sequence', out)['messages'] as unknown[])[1]).toEqual({ from: 'Auth', to: 'App', kind: 'response' });
    expect(out).toContain('  - App -> Auth: POST /token\n');
  });

  it('a terse flow edge takes a label', () => {
    const body = ['nodes: [Receive, Check, Ship]', 'edges:', '  - Receive -> Check', '  - Check -> Ship'].join('\n');
    const out = setPathInBody(body, 'flow', ['edges', 0, 'label'], 'valid');
    expect(errorsOf('flow', out)).toEqual([]);
    expect(out).toContain('  - Receive -> Check: valid\n  - Check -> Ship');
  });

  it('several commits in one tick compose on the draft as it is NOW', () => {
    // The form commits a blur and a click back to back; each write reads the
    // canonical data from the body it is handed, not from the last render.
    let draft = SEQUENCE;
    draft = setPathInBody(draft, 'sequence', ['messages', 0, 'label'], 'POST /login');
    draft = setPathInBody(draft, 'sequence', ['messages', 0, 'summary'], 'Sign in.');
    draft = setPathInBody(draft, 'sequence', ['messages', 1, 'label'], '204');
    expect(errorsOf('sequence', draft)).toEqual([]);
    const messages = dataOf('sequence', draft)['messages'] as Array<Record<string, unknown>>;
    expect(messages[0]).toMatchObject({ from: 'App', to: 'Auth', label: 'POST /login', summary: 'Sign in.' });
    expect(messages[1]).toMatchObject({ from: 'Auth', to: 'App', label: '204' });
  });

  it('a preview drag pins terse nodes without breaking them', () => {
    // An auto-laid-out flow: the first drag in the sheet preview writes the
    // effective cell of EVERY node (`gridMoveSets`, quick mode).
    const body = ['nodes:', '  - rx: Receive', '  - Check', '  - Ship', 'edges:', '  - rx -> Check', '  - Check -> Ship'].join('\n');
    const moved = gridMoveSets({
      placements: [
        { col: 1, row: 1 },
        { col: 2, row: 1 },
        { col: 3, row: 1 },
      ],
      index: 2,
      target: { col: 3, row: 2 },
      quick: true,
    });
    if (moved === null) throw new Error('expected a move');
    const out = setPathsInBody(body, 'flow', moved.sets);
    expect(errorsOf('flow', out)).toEqual([]);
    expect(dataOf('flow', out)['nodes']).toEqual([
      { id: 'rx', label: 'Receive', col: 1, row: 1 },
      { id: 'Check', label: 'Check', col: 2, row: 1 },
      { id: 'Ship', label: 'Ship', col: 3, row: 2 },
    ]);
    // The edges were not on any path: their lines are untouched.
    expect(out).toContain('  - rx -> Check\n  - Check -> Ship');
  });

  it('a bare-text callout body becomes fields when a field is set', () => {
    const out = setPathInBody('Heads up: the limit is 100 requests a minute.', 'callout', ['title'], 'Rate limit');
    expect(errorsOf('callout', out)).toEqual([]);
    expect(dataOf('callout', out)).toMatchObject({
      title: 'Rate limit',
      body: 'Heads up: the limit is 100 requests a minute.',
    });
  });
});

describe('nested terse lists stay terse', () => {
  const KANBAN = [
    'columns:',
    '  - label: Todo',
    '    cards:',
    '      - Write docs',
    '      - Ship it',
    '      - Third card',
    '  - label: Done',
    '    cards:',
    '      - Old thing',
  ].join('\n');

  const ERD = [
    'entities:',
    '  - name: users',
    '    columns:',
    '      - id uuid pk',
    '      - email text unique',
    '      - created_at timestamp',
    'relations: []',
  ].join('\n');

  it('kanban: editing one card title rewrites one line', () => {
    const out = setPathInBody(KANBAN, 'kanban', ['columns', 0, 'cards', 1, 'title'], 'Ship it now');
    expect(errorsOf('kanban', out)).toEqual([]);
    expect(out).toBe(KANBAN.replace('- Ship it', '- Ship it now'));
  });

  it('kanban: deleting one card removes one line', () => {
    const out = deletePathInBody(KANBAN, 'kanban', ['columns', 0, 'cards', 1]);
    expect(out).toBe(KANBAN.replace('      - Ship it\n', ''));
  });

  it('kanban: a card dragged to another column leaves both columns terse', () => {
    const sets = kanbanCardMoveSets(dataOf('kanban', KANBAN), 0, 1, 1, 1);
    if (sets === null) throw new Error('expected a move');
    const out = setPathsInBody(KANBAN, 'kanban', sets);
    expect(errorsOf('kanban', out)).toEqual([]);
    expect(out).toBe(
      [
        'columns:',
        '  - label: Todo',
        '    cards:',
        '      - Write docs',
        '      - Third card',
        '  - label: Done',
        '    cards:',
        '      - Old thing',
        '      - Ship it',
      ].join('\n'),
    );
  });

  it('erd: adding a column keeps the other columns on their terse lines', () => {
    const out = setPathInBody(ERD, 'erd', ['entities', 0, 'columns', 3], { name: 'new_column', type: 'text' });
    expect(errorsOf('erd', out)).toEqual([]);
    expect(out).toBe(ERD.replace('      - created_at timestamp', '      - created_at timestamp\n      - new_column text'));
  });

  it('erd: changing one column type rewrites one line', () => {
    const out = setPathInBody(ERD, 'erd', ['entities', 0, 'columns', 1, 'type'], 'varchar');
    expect(errorsOf('erd', out)).toEqual([]);
    expect(out).toContain('      - id uuid pk\n');
    expect(out).toContain('      - created_at timestamp');
    expect(out).not.toContain('pk: true');
    expect(((dataOf('erd', out)['entities'] as Array<{ columns: unknown[] }>)[0] as { columns: unknown[] }).columns[1]).toMatchObject({
      name: 'email',
      type: 'varchar',
      unique: true,
    });
  });

  it('a mapping whose scalar was coerced is NOT rewritten to reach a deep path', () => {
    // `tech: 16` reads as the string "16" in the canonical data; that is not
    // terse sugar, so the node keeps its line and only `name` changes.
    const body = ['nodes:', '  - { id: a, name: Api, tech: 16 }', '  - { id: b, name: Db }'].join('\n');
    const out = setPathInBody(body, 'block', ['nodes', 0, 'name'], 'Gateway');
    expect(out).toBe(body.replace('name: Api', 'name: Gateway'));
  });
});
