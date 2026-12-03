/**
 * Delete-confirm predicates: destructive content confirms, pristine
 * scaffolding (template blocks, still-seeded array items) does not.
 */

import { describe, expect, it } from 'vitest';
import { describeBlockSchema, parseDocument, templateBody, type Segment } from 'chiltepin-core';
import { newItemForList } from '../direct/paths.js';
import { confirmKeyAction, needsBlockDeleteConfirm, needsPartDeleteConfirm } from './confirmDelete.js';

function seg(src: string): Segment {
  return parseDocument(src, 'd').segments[0] as Segment;
}

describe('confirmKeyAction (delete popover keys)', () => {
  const button = { tagName: 'BUTTON' } as unknown as EventTarget;
  const input = { tagName: 'INPUT' } as unknown as EventTarget;
  const textarea = { tagName: 'TEXTAREA' } as unknown as EventTarget;

  it('Esc cancels, wherever focus is', () => {
    expect(confirmKeyAction({ key: 'Escape', target: button })).toBe('cancel');
    expect(confirmKeyAction({ key: 'Escape', target: input })).toBe('cancel');
  });

  it('a second ⌫ or Delete confirms', () => {
    expect(confirmKeyAction({ key: 'Backspace', target: button })).toBe('confirm');
    expect(confirmKeyAction({ key: 'Delete', target: null })).toBe('confirm');
  });

  it('⌫ typed in a field deletes a character, not the block', () => {
    expect(confirmKeyAction({ key: 'Backspace', target: input })).toBeNull();
    expect(confirmKeyAction({ key: 'Delete', target: textarea })).toBeNull();
  });

  it('leaves every other key alone — ⏎ activates the focused button', () => {
    expect(confirmKeyAction({ key: 'Enter', target: button })).toBeNull();
    expect(confirmKeyAction({ key: 'a', target: button })).toBeNull();
  });
});

describe('needsBlockDeleteConfirm', () => {
  it('empty or whitespace-only prose deletes without a confirm', () => {
    expect(needsBlockDeleteConfirm({ kind: 'markdown', text: '', line: 1 })).toBe(false);
    expect(needsBlockDeleteConfirm({ kind: 'markdown', text: '  \n ', line: 1 })).toBe(false);
  });

  it('prose with content confirms', () => {
    expect(needsBlockDeleteConfirm(seg('Real words.\n'))).toBe(true);
  });

  it('a just-inserted block still equal to its template is pristine', () => {
    const raw = templateBody('callout');
    expect(needsBlockDeleteConfirm(seg('```callout\n' + raw + '\n```\n'))).toBe(false);
  });

  it('an empty-bodied block is pristine', () => {
    expect(needsBlockDeleteConfirm(seg('```callout\n```\n'))).toBe(false);
  });

  it('a touched block confirms', () => {
    expect(needsBlockDeleteConfirm(seg('```callout\ntone: note\ntitle: Mine\n```\n'))).toBe(true);
  });
});

describe('needsPartDeleteConfirm', () => {
  const actorsElement = (): Parameters<typeof newItemForList>[0] => {
    const root = describeBlockSchema('sequence');
    if (root.kind !== 'object') throw new Error('schema drift');
    const actors = root.fields.find((f) => f.name === 'actors');
    if (actors === undefined || actors.node.kind !== 'array') throw new Error('schema drift');
    return actors.node.element;
  };

  it('a still-seeded "+ Add" item deletes without a confirm', () => {
    const first = { id: 'a', name: 'API' };
    const seeded = newItemForList(actorsElement(), [first], 'actor');
    const data = { actors: [first, seeded], messages: [] };
    expect(needsPartDeleteConfirm('sequence', data, 'actors.1')).toBe(false);
  });

  it('the same item, once touched, confirms', () => {
    const first = { id: 'a', name: 'API' };
    const seeded = newItemForList(actorsElement(), [first], 'actor') as Record<string, unknown>;
    const data = { actors: [first, { ...seeded, name: 'Billing' }], messages: [] };
    expect(needsPartDeleteConfirm('sequence', data, 'actors.1')).toBe(true);
  });

  it('an all-empty row is pristine even when it never matched a seed', () => {
    const data = { actors: [{ id: '', name: '' }], messages: [] };
    expect(needsPartDeleteConfirm('sequence', data, 'actors.0')).toBe(false);
  });

  it('a filled item confirms', () => {
    const data = { actors: [{ id: 'a', name: 'API' }], messages: [] };
    expect(needsPartDeleteConfirm('sequence', data, 'actors.0')).toBe(true);
  });

  it('errs on the safe side for non-item or unresolvable paths', () => {
    const data = { actors: [{ id: 'a', name: 'API' }], messages: [] };
    expect(needsPartDeleteConfirm('sequence', data, 'title')).toBe(true);
    expect(needsPartDeleteConfirm('sequence', data, 'nonsense.3')).toBe(true);
    expect(needsPartDeleteConfirm('sequence', data, 'actors.9')).toBe(true);
  });
});
