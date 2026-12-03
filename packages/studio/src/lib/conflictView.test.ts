/**
 * Conflict banner copy: a changed file and a missing file read differently,
 * and the missing one never offers "theirs" — there is nothing on disk.
 */

import { describe, expect, it } from 'vitest';
import { isDeletedOnDisk } from '../state/sync.js';
import { conflictCopy } from './conflictView.js';

describe('conflictCopy', () => {
  it('a changed file offers the disk version or the editor version', () => {
    const copy = conflictCopy({ currentHash: 'h2', currentSource: 'theirs' });
    expect(copy.title).toBe('This file changed on disk.');
    expect(copy.theirs).toBe('Reload theirs');
    expect(copy.mine).toBe('Keep mine');
    expect(copy.status).toBe('conflict');
  });

  it('a missing file offers to recreate it or to close the doc', () => {
    const copy = conflictCopy({ deleted: true });
    expect(copy.title).toBe('This file is gone from disk.');
    expect(copy.theirs).toBe('Close doc');
    expect(copy.mine).toBe('Recreate file');
    expect(copy.status).toBe('missing on disk');
    expect(`${copy.title} ${copy.detail} ${copy.theirs}`).not.toMatch(/theirs/i);
  });
});

describe('isDeletedOnDisk', () => {
  it('tells the two conflicts apart, and null from both', () => {
    expect(isDeletedOnDisk({ deleted: true })).toBe(true);
    expect(isDeletedOnDisk({ currentHash: 'h', currentSource: 's' })).toBe(false);
    expect(isDeletedOnDisk(null)).toBe(false);
  });
});
