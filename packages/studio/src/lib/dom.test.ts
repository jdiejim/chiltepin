/**
 * The slash-vs-input guard: `/` opens the insert palette only outside
 * editable controls and only without modifiers.
 */

import { describe, expect, it } from 'vitest';
import {
  isEditableTarget,
  isToolbarTarget,
  overlayOwnsKeys,
  shouldEditOnEnter,
  shouldOpenSlash,
} from './dom.js';

/**
 * A stand-in element whose `closest()` answers for the selectors listed in
 * `matches` — itself or an ancestor would match them in a real DOM.
 */
function el(...matches: string[]): EventTarget {
  return {
    tagName: 'DIV',
    isContentEditable: false,
    closest: (selector: string) =>
      selector
        .split(',')
        .map((s) => s.trim())
        .some((s) => matches.includes(s))
        ? {}
        : null,
  } as unknown as EventTarget;
}

const input = { tagName: 'INPUT' } as unknown as EventTarget;
const textarea = { tagName: 'TEXTAREA' } as unknown as EventTarget;
const select = { tagName: 'SELECT' } as unknown as EventTarget;
const editable = { tagName: 'DIV', isContentEditable: true } as unknown as EventTarget;
const div = { tagName: 'DIV', isContentEditable: false } as unknown as EventTarget;

describe('isEditableTarget', () => {
  it('flags inputs, textareas, selects, and contenteditable hosts', () => {
    expect(isEditableTarget(input)).toBe(true);
    expect(isEditableTarget(textarea)).toBe(true);
    expect(isEditableTarget(select)).toBe(true);
    expect(isEditableTarget(editable)).toBe(true);
  });

  it('passes plain elements and null through', () => {
    expect(isEditableTarget(div)).toBe(false);
    expect(isEditableTarget(null)).toBe(false);
  });
});

describe('overlayOwnsKeys', () => {
  const none = { pendingDelete: null, review: null, picker: null, pendingImport: null };

  it('is false with no overlay up', () => {
    expect(overlayOwnsKeys(none)).toBe(false);
  });

  it('is true for each of the four overlays', () => {
    expect(overlayOwnsKeys({ ...none, pendingDelete: { label: 'x' } })).toBe(true);
    expect(overlayOwnsKeys({ ...none, review: 'save' })).toBe(true);
    expect(overlayOwnsKeys({ ...none, picker: { view: 'browse' } })).toBe(true);
    expect(overlayOwnsKeys({ ...none, pendingImport: { title: 'x' } })).toBe(true);
  });
});

describe('shouldEditOnEnter', () => {
  const enter = { key: 'Enter', metaKey: false, ctrlKey: false, altKey: false, shiftKey: false };

  it('opens the editor on a bare ⏎ over the canvas', () => {
    expect(shouldEditOnEnter({ ...enter, target: div }, false)).toBe(true);
    expect(shouldEditOnEnter({ ...enter, target: el() }, false)).toBe(true);
    expect(shouldEditOnEnter({ ...enter, target: null }, false)).toBe(true);
  });

  it('leaves ⏎ to a focused button — the delete popover’s Cancel, a library card', () => {
    expect(shouldEditOnEnter({ ...enter, target: el('button') }, false)).toBe(false);
    expect(shouldEditOnEnter({ ...enter, target: el('a[href]') }, false)).toBe(false);
    expect(shouldEditOnEnter({ ...enter, target: el('[role="menuitem"]') }, false)).toBe(false);
  });

  it('leaves ⏎ to whatever is inside a dialog or popover', () => {
    expect(shouldEditOnEnter({ ...enter, target: el('[role="dialog"]') }, false)).toBe(false);
    expect(shouldEditOnEnter({ ...enter, target: el('[role="alertdialog"]') }, false)).toBe(false);
  });

  it('stands down while an overlay owns the keyboard, wherever focus is', () => {
    expect(shouldEditOnEnter({ ...enter, target: div }, true)).toBe(false);
  });

  it('never fires while typing in a field', () => {
    expect(shouldEditOnEnter({ ...enter, target: input }, false)).toBe(false);
    expect(shouldEditOnEnter({ ...enter, target: textarea }, false)).toBe(false);
  });

  it('ignores other keys and modified ⏎', () => {
    expect(shouldEditOnEnter({ ...enter, key: 'a', target: div }, false)).toBe(false);
    expect(shouldEditOnEnter({ ...enter, metaKey: true, target: div }, false)).toBe(false);
    expect(shouldEditOnEnter({ ...enter, shiftKey: true, target: div }, false)).toBe(false);
  });
});

describe('isToolbarTarget', () => {
  it('is true for a click on the block toolbar or anything inside it', () => {
    expect(isToolbarTarget(el('.stu-blocktools'))).toBe(true);
  });

  it('is false for a click on the block itself', () => {
    expect(isToolbarTarget(el())).toBe(false);
    expect(isToolbarTarget(div)).toBe(false);
    expect(isToolbarTarget(null)).toBe(false);
  });
});

describe('shouldOpenSlash', () => {
  const base = { key: '/', metaKey: false, ctrlKey: false, altKey: false };

  it('opens on a bare / over the canvas', () => {
    expect(shouldOpenSlash({ ...base, target: div })).toBe(true);
    expect(shouldOpenSlash({ ...base, target: null })).toBe(true);
  });

  it('never fires while typing in a field', () => {
    expect(shouldOpenSlash({ ...base, target: input })).toBe(false);
    expect(shouldOpenSlash({ ...base, target: textarea })).toBe(false);
    expect(shouldOpenSlash({ ...base, target: editable })).toBe(false);
  });

  it('ignores other keys and modified slashes', () => {
    expect(shouldOpenSlash({ ...base, key: 'a', target: div })).toBe(false);
    expect(shouldOpenSlash({ ...base, metaKey: true, target: div })).toBe(false);
    expect(shouldOpenSlash({ ...base, ctrlKey: true, target: div })).toBe(false);
    expect(shouldOpenSlash({ ...base, altKey: true, target: div })).toBe(false);
  });
});
