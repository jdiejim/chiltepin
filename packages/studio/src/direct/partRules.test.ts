/**
 * Small rules the layer's keyboard and editor glue lean on: when ⌥ + arrow
 * is a nudge, where the selection goes after a delete, which field a part's
 * editor opens on, and what a node's popover leads with.
 */

import { describe, expect, it } from 'vitest';
import { describeBlockSchema, type FieldNode } from 'chiltepin-core';
import { microVisibleFields } from '../form/fieldKind.js';
import { partTextField, specFor } from './connect.js';
import { nudgeKeyApplies, pathAfterDelete } from './partSelect.js';

function must<T>(v: T | null | undefined): T {
  if (v === null || v === undefined) throw new Error('expected a value');
  return v;
}

describe('nudgeKeyApplies — ⌥ + arrow belongs to a focused text field', () => {
  const key = (k: string, mods: Partial<{ altKey: boolean; metaKey: boolean; ctrlKey: boolean }> = {}) => ({
    key: k,
    altKey: false,
    metaKey: false,
    ctrlKey: false,
    ...mods,
  });

  it('nudges on ⌥ + any arrow when no field has the focus', () => {
    for (const k of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']) {
      expect(nudgeKeyApplies(key(k, { altKey: true }), false)).toBe(true);
    }
  });

  it('never nudges while a text field has the focus (the chord moves the caret a word)', () => {
    for (const k of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']) {
      expect(nudgeKeyApplies(key(k, { altKey: true }), true)).toBe(false);
    }
  });

  it('is not a nudge without ⌥, with ⌘/Ctrl, or on another key', () => {
    expect(nudgeKeyApplies(key('ArrowLeft'), false)).toBe(false);
    expect(nudgeKeyApplies(key('ArrowLeft', { altKey: true, metaKey: true }), false)).toBe(false);
    expect(nudgeKeyApplies(key('ArrowLeft', { altKey: true, ctrlKey: true }), false)).toBe(false);
    expect(nudgeKeyApplies(key('a', { altKey: true }), false)).toBe(false);
  });
});

describe('pathAfterDelete — the selection follows a delete', () => {
  it('the victim, and any part inside it, has nothing left to select', () => {
    expect(pathAfterDelete('messages.2', 'messages.2')).toBeNull();
    expect(pathAfterDelete('terms.2.term', 'terms.2')).toBeNull();
    expect(pathAfterDelete('columns.0.cards.1', 'columns.0')).toBeNull();
  });

  it('a later item of the same list moves up one index, keeping its leaf', () => {
    expect(pathAfterDelete('messages.3', 'messages.1')).toBe('messages.2');
    expect(pathAfterDelete('terms.4.def', 'terms.0')).toBe('terms.3.def');
    expect(pathAfterDelete('columns.1.cards.2', 'columns.1.cards.0')).toBe('columns.1.cards.1');
  });

  it('an earlier item, another list and a non-item part are untouched', () => {
    expect(pathAfterDelete('messages.0', 'messages.1')).toBe('messages.0');
    expect(pathAfterDelete('actors.3', 'messages.1')).toBe('actors.3');
    expect(pathAfterDelete('columns.2.cards.1', 'columns.1.cards.0')).toBe('columns.2.cards.1');
    expect(pathAfterDelete('title', 'messages.1')).toBe('title');
  });

  it('a compound delete (other lists were rewritten too) clears the selection', () => {
    expect(pathAfterDelete('nodes.3', 'nodes.1', true)).toBeNull();
    expect(pathAfterDelete('edges.0', 'nodes.1', true)).toBeNull();
  });
});

describe('partTextField — what ⏎ on a part edits', () => {
  it('a node opens on its name, an edge on its text', () => {
    expect(partTextField(must(specFor('flow')), 'nodes.2')).toBe('label');
    expect(partTextField(must(specFor('block')), 'nodes.0')).toBe('name');
    expect(partTextField(must(specFor('state')), 'states.1')).toBe('name');
    expect(partTextField(must(specFor('state')), 'transitions.0')).toBe('event');
    expect(partTextField(must(specFor('sequence')), 'messages.3')).toBe('label');
    expect(partTextField(must(specFor('sequence')), 'actors.0')).toBe('name');
    expect(partTextField(must(specFor('erd')), 'entities.1')).toBe('name');
  });

  it('any other part has no preferred field', () => {
    expect(partTextField(must(specFor('flow')), 'groups.0')).toBeNull();
    expect(partTextField(must(specFor('flow')), 'nodes.2.label')).toBeNull();
    expect(partTextField(must(specFor('flow')), 'title')).toBeNull();
  });
});

describe('a PINNED node editor leads with what the node is, not where it sits', () => {
  function nodeFields(kind: Parameters<typeof describeBlockSchema>[0], list: string): Extract<FieldNode, { kind: 'object' }> {
    const root = describeBlockSchema(kind);
    if (root.kind !== 'object') throw new Error('expected object root');
    const field = must(root.fields.find((f) => f.name === list)).node;
    const el = field.kind === 'array' ? field.element : field;
    const obj = el.kind === 'union' ? el.arms.find((a) => a.kind === 'object') : el;
    if (obj === undefined || obj.kind !== 'object') throw new Error('expected object item');
    return obj;
  }

  it('flow: label and kind come before col and row', () => {
    const node = nodeFields('flow', 'nodes');
    const pinned = { id: 'b', label: 'Beta', kind: 'process', col: 2, row: 1 };
    expect(microVisibleFields(node.fields, pinned).visible.map((f) => f.name)).toEqual(['label', 'kind', 'col', 'row']);
  });

  it('c4 / block with a width: the name is still among the four', () => {
    for (const kind of ['c4', 'block', 'felogic'] as const) {
      const node = nodeFields(kind, 'nodes');
      const pinned = { id: 'a', name: 'Api', kind: 'service', col: 2, row: 1, w: 2 };
      const names = microVisibleFields(node.fields, pinned).visible.map((f) => f.name);
      expect(names.slice(0, 2), kind).toEqual(['kind', 'name']);
      expect(names).toHaveLength(4);
    }
  });

  it('swimlane: lane is layout too', () => {
    const step = nodeFields('swimlane', 'steps');
    const pinned = { id: 's', label: 'Check', kind: 'decision', col: 2, lane: 1 };
    expect(microVisibleFields(step.fields, pinned).visible.map((f) => f.name).slice(0, 2)).toEqual(['label', 'kind']);
  });

  it('a group leads with its label, then its range', () => {
    const root = describeBlockSchema('flow');
    if (root.kind !== 'object') throw new Error('expected object root');
    const groups = must(root.fields.find((f) => f.name === 'groups')).node;
    if (groups.kind !== 'array' || groups.element.kind !== 'object') throw new Error('expected object array');
    const names = microVisibleFields(groups.element.fields, { col: 1, row: 1, cols: 2, rows: 1, label: 'Zone' }).visible.map((f) => f.name);
    expect(names[0]).toBe('label');
  });
});
