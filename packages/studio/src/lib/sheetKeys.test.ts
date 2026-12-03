/**
 * The Edit Sheet's key decision: Esc cancels only in the bubble phase (after
 * every popover had its chance to claim it), ⌘⏎ commits in the capture phase.
 */

import { describe, expect, it } from 'vitest';
import { sheetKeyAction } from './sheetKeys.js';

const idle = { reviewOpen: false, comboOpen: false, floatingOpen: false, rowTextarea: false };
const esc = { key: 'Escape', metaKey: false, ctrlKey: false };
const cmdEnter = { key: 'Enter', metaKey: true, ctrlKey: false };

describe('sheetKeyAction', () => {
  it('Esc cancels the sheet when it reaches the bubble phase', () => {
    expect(sheetKeyAction(esc, 'bubble', idle)).toBe('cancel');
  });

  it('Esc is NOT handled in the capture phase — a popover that owns it goes first', () => {
    // The check popover, Share, Settings, the delete confirm, and the
    // shortcuts card stop Esc in the capture phase. Acting here too would
    // close the sheet with them and discard the draft.
    expect(sheetKeyAction(esc, 'capture', idle)).toBeNull();
  });

  it('Esc stays with an open combobox or a floating micro-editor', () => {
    expect(sheetKeyAction(esc, 'bubble', { ...idle, comboOpen: true })).toBeNull();
    expect(sheetKeyAction(esc, 'bubble', { ...idle, floatingOpen: true })).toBeNull();
  });

  it('⌘⏎ and Ctrl+⏎ commit, in the capture phase only', () => {
    expect(sheetKeyAction(cmdEnter, 'capture', idle)).toBe('done');
    expect(sheetKeyAction({ key: 'Enter', metaKey: false, ctrlKey: true }, 'capture', idle)).toBe('done');
    expect(sheetKeyAction(cmdEnter, 'bubble', idle)).toBeNull(); // never twice
  });

  it('⌘⏎ in an array row’s textarea advances the row instead', () => {
    expect(sheetKeyAction(cmdEnter, 'capture', { ...idle, rowTextarea: true })).toBeNull();
  });

  it('the review dialog owns both keys while it is open', () => {
    expect(sheetKeyAction(esc, 'bubble', { ...idle, reviewOpen: true })).toBeNull();
    expect(sheetKeyAction(cmdEnter, 'capture', { ...idle, reviewOpen: true })).toBeNull();
  });

  it('ignores a bare ⏎ and every other key', () => {
    expect(sheetKeyAction({ key: 'Enter', metaKey: false, ctrlKey: false }, 'capture', idle)).toBeNull();
    expect(sheetKeyAction({ key: 'a', metaKey: true, ctrlKey: false }, 'bubble', idle)).toBeNull();
  });
});
