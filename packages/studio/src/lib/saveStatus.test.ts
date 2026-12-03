/**
 * The save status's state word — what `data-state` on the status text holds,
 * and so what a narrow window keeps visible.
 */

import { describe, expect, it } from 'vitest';
import { saveState } from './saveStatus.js';

const idle = { conflict: null, saving: false, dirty: false };

describe('saveState', () => {
  it('a doc with nothing pending is saved', () => {
    expect(saveState(idle)).toBe('saved');
  });

  it('unsaved edits are dirty', () => {
    expect(saveState({ ...idle, dirty: true })).toBe('dirty');
  });

  it('a write on the wire outranks the edits it is writing', () => {
    expect(saveState({ ...idle, dirty: true, saving: true })).toBe('saving');
  });

  it('a conflict outranks everything — changed on disk or gone from it', () => {
    const changed = { currentHash: 'h', currentSource: 's' };
    expect(saveState({ conflict: changed, dirty: true, saving: true })).toBe('conflict');
    expect(saveState({ conflict: { deleted: true }, dirty: true, saving: false })).toBe('conflict');
  });
});
