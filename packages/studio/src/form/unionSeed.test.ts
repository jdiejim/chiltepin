/**
 * Unions of objects only — `sequence.messages` is a message | frame open |
 * else | end, with no scalar arm. A form must not offer "Simple" for such an
 * item (the conversion loses `from` / `to`), and a new item starts as an
 * object the block accepts.
 */

import { describe, expect, it } from 'vitest';
import { BLOCK_TYPES, describeBlockSchema, parseDocument, validateDocument, type FieldNode } from 'chiltepin-core';
import { setPathInBody } from '../direct/host.js';
import { newItemForList, singularize } from '../direct/paths.js';
import { fixupNewItem } from '../direct/seedItem.js';
import { toSimpleValue, unionArmFor, unionHasSimpleForm, unionObjectArms } from './union.js';

type UnionNode = Extract<FieldNode, { kind: 'union' }>;

function messagesNode(): UnionNode {
  const root = describeBlockSchema('sequence');
  if (root.kind !== 'object') throw new Error('expected object root');
  const field = root.fields.find((f) => f.name === 'messages')?.node;
  if (field === undefined || field.kind !== 'array' || field.element.kind !== 'union') {
    throw new Error('expected messages to be an array of unions');
  }
  return field.element;
}

const SEQUENCE = ['actors:', '  - { id: App, name: App }', '  - { id: Auth, name: Auth }', 'messages:', '  - { from: App, to: Auth, label: POST /token }'].join('\n');

function dataOf(body: string): Record<string, unknown> {
  const seg = parseDocument('```sequence\n' + body + '\n```\n', 't').segments[0];
  if (seg === undefined || seg.kind === 'markdown') throw new Error('expected a typed block');
  return seg.data as Record<string, unknown>;
}

function errorsOf(body: string): string[] {
  return validateDocument(parseDocument('```sequence\n' + body + '\n```\n', 't'), 't.md')
    .filter((d) => d.level === 'error')
    .map((d) => `${d.code}: ${d.message}`);
}

describe('unionHasSimpleForm', () => {
  it('a sequence message union has no simple form', () => {
    expect(unionHasSimpleForm(messagesNode())).toBe(false);
  });

  it('why it matters: "Simple" on a message would keep only its label', () => {
    const node = messagesNode();
    const message = { from: 'App', to: 'Auth', label: 'POST /token' };
    const arm = unionArmFor(node, message);
    if (arm === null) throw new Error('expected an arm');
    expect(toSimpleValue(message, arm)).toBe('POST /token'); // not a message any more
  });

  it('a union with a scalar arm keeps its toggle (a table cell)', () => {
    const root = describeBlockSchema('table');
    if (root.kind !== 'object') throw new Error('expected object root');
    const rows = root.fields.find((f) => f.name === 'rows')?.node;
    if (rows === undefined || rows.kind !== 'array' || rows.element.kind !== 'array' || rows.element.element.kind !== 'union') {
      throw new Error('expected rows of cell unions');
    }
    expect(unionHasSimpleForm(rows.element.element)).toBe(true);
  });

  it('sequence.messages is the only object-only union list (the form rule covers every case)', () => {
    const found: string[] = [];
    const walk = (kind: string, node: FieldNode, path: string): void => {
      if (node.kind === 'object') for (const f of node.fields) walk(kind, f.node, path === '' ? f.name : `${path}.${f.name}`);
      else if (node.kind === 'array') {
        const el = node.element;
        if (el.kind === 'union' && unionObjectArms(el).length > 0 && !unionHasSimpleForm(el)) found.push(`${kind}:${path}`);
        walk(kind, el, `${path}[]`);
      } else if (node.kind === 'union') {
        for (const a of node.arms) if (a.kind === 'object') walk(kind, a, path);
      }
    };
    for (const kind of BLOCK_TYPES) walk(kind, describeBlockSchema(kind), '');
    expect(found).toEqual(['sequence:messages']);
  });
});

describe('the form seeds a new message as an object the block accepts', () => {
  it('+ Add message appends a real message between the first two actors', () => {
    const data = dataOf(SEQUENCE);
    const items = data['messages'] as unknown[];
    const seed = fixupNewItem('sequence', 'messages', newItemForList(messagesNode(), items, singularize('messages')), data);
    expect(seed).toEqual({ from: 'App', to: 'Auth', label: 'message' });
    const out = setPathInBody(SEQUENCE, 'sequence', ['messages', items.length], seed);
    expect(errorsOf(out)).toEqual([]);
    expect((dataOf(out)['messages'] as unknown[])[1]).toEqual(seed);
  });

  it('the empty string the form used to append is NOT a valid message', () => {
    const out = setPathInBody(SEQUENCE, 'sequence', ['messages', 1], '');
    expect(errorsOf(out).length).toBeGreaterThan(0);
  });
});
