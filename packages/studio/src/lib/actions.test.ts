/**
 * Block actions against the real store: duplicating a paragraph, committing
 * an in-place paragraph edit, and the check popover's "open" row.
 */

import { beforeEach, describe, expect, it } from 'vitest';
import { parseDocument } from 'chiltepin-core';
import { useStudio } from '../state/store.js';
import { commitProseEdit, duplicateSegment, openCheckRow } from './actions.js';

const COVER = '```meta\ntitle: T\n```\n';
const callout = (title: string): string => `\`\`\`callout\ntone: note\ntitle: ${title}\n\`\`\`\n`;
// 0 cover · 1 "Para one." · 2 callout A · 3 "Para two." · 4 callout B
const DOC = `${COVER}\nPara one.\n\n${callout('A')}\nPara two.\n\n${callout('B')}`;

const segments = (): ReturnType<typeof parseDocument>['segments'] =>
  parseDocument(useStudio.getState().source, 'guide').segments;
const proseAt = (index: number): string => {
  const seg = segments()[index];
  if (seg === undefined || seg.kind !== 'markdown') throw new Error(`segment ${index} is not prose`);
  return seg.text;
};

function resetStore(): void {
  useStudio.setState({
    currentSlug: 'guide',
    source: DOC,
    savedSource: DOC,
    baseHash: 'h1',
    dirty: false,
    mode: 'edit',
    selection: null,
    partSel: null,
    sheet: null,
    sheetDirty: false,
    sheetFresh: false,
    sheetReveal: null,
    proseDirty: false,
    refetchOwed: false,
    review: null,
    pendingDelete: null,
    pendingImport: null,
    undoStack: [],
    redoStack: [],
    toasts: [],
    conflict: null,
    autosave: false, // keep the autosave timer from firing fetches
    loaded: true,
  });
}

beforeEach(resetStore);

describe('duplicateSegment', () => {
  it('a block: the copy sits right below and is selected', () => {
    duplicateSegment(2);
    expect(segments().map((s) => s.kind)).toEqual([
      'meta',
      'markdown',
      'callout',
      'callout',
      'markdown',
      'callout',
    ]);
    expect(useStudio.getState().selection).toBe(3);
  });

  it('a paragraph: the copy joins it, and the selection stays on that paragraph', () => {
    duplicateSegment(1);
    // Nothing separates two prose runs: they are one segment.
    expect(segments().map((s) => s.kind)).toEqual(['meta', 'markdown', 'callout', 'markdown', 'callout']);
    expect(proseAt(1).match(/Para one\./g)).toHaveLength(2);
    // NOT index 2 — that is callout A, and the next ⌫ would delete it.
    expect(useStudio.getState().selection).toBe(1);
  });
});

describe('commitProseEdit', () => {
  it('writes the new text to the paragraph and reports the editor may close', () => {
    const initial = proseAt(3);
    expect(commitProseEdit(3, initial, '\nPara two, edited.\n')).toBe(true);
    expect(proseAt(3)).toContain('Para two, edited.');
    expect(useStudio.getState().dirty).toBe(true);
    expect(useStudio.getState().undoStack).toEqual([DOC]);
  });

  it('an untouched editor closes without writing or dirtying the doc', () => {
    expect(commitProseEdit(3, proseAt(3), proseAt(3))).toBe(true);
    expect(useStudio.getState().dirty).toBe(false);
    expect(useStudio.getState().undoStack).toEqual([]);
  });

  it('follows the paragraph when the doc changed under the editor', () => {
    const initial = proseAt(3); // the editor opened on "Para two." at index 3
    // Then the doc gained an intro and a block at the top.
    const moved = `${COVER}\nIntro.\n\n${callout('New')}\nPara one.\n\n${callout('A')}\nPara two.\n\n${callout('B')}`;
    useStudio.setState({ source: moved });
    expect(proseAt(3)).toContain('Para one.'); // what index 3 holds now
    expect(commitProseEdit(3, initial, '\nPara two, MINE.\n')).toBe(true);
    expect(proseAt(3)).toContain('Para one.'); // untouched
    expect(proseAt(5)).toContain('Para two, MINE.');
  });

  it('refuses — and keeps the editor open — when the paragraph is no longer there', () => {
    const initial = proseAt(3);
    const rewritten = DOC.replace('Para two.', 'Para two, rewritten on disk.');
    useStudio.setState({ source: rewritten });
    expect(commitProseEdit(3, initial, '\nPara two, MINE.\n')).toBe(false);
    const s = useStudio.getState();
    expect(s.source).toBe(rewritten); // nothing was overwritten
    expect(s.dirty).toBe(false);
    expect(s.toasts.map((t) => t.message)).toEqual([
      'This paragraph changed while you edited it. Copy your text, then press Esc.',
    ]);
  });

  it('an emptied paragraph leaves no selection on the block that takes its index', () => {
    useStudio.getState().select(1);
    expect(commitProseEdit(1, proseAt(1), '')).toBe(true);
    expect(segments()[1]?.kind).toBe('callout'); // callout A slid into index 1
    expect(useStudio.getState().selection).toBeNull();
  });
});

describe('openCheckRow', () => {
  it('a block row opens its sheet on the field', () => {
    expect(openCheckRow({ segIndex: 2, segKind: 'callout', field: 'tone' })).toBe(2);
    const s = useStudio.getState();
    expect(s.sheet).toBe(2);
    expect(s.sheetReveal).toBe('tone');
  });

  it('a paragraph row selects the paragraph', () => {
    expect(openCheckRow({ segIndex: 3, segKind: 'markdown', field: null })).toBe(3);
    expect(useStudio.getState().selection).toBe(3);
    expect(useStudio.getState().sheet).toBeNull();
  });

  it('while presenting, it goes back to the canvas first — no sheet over the deck', () => {
    useStudio.setState({ mode: 'present' });
    openCheckRow({ segIndex: 2, segKind: 'callout', field: null });
    expect(useStudio.getState().mode).toBe('edit');
    expect(useStudio.getState().sheet).toBe(2); // opened AFTER the switch, so it survives it

    useStudio.setState({ mode: 'present', sheet: null });
    openCheckRow({ segIndex: 3, segKind: 'markdown', field: null });
    expect(useStudio.getState().mode).toBe('edit');
    expect(useStudio.getState().selection).toBe(3);
  });

  it('a row with no segment does nothing', () => {
    useStudio.setState({ mode: 'present' });
    expect(openCheckRow({ segIndex: null, segKind: null, field: null })).toBeNull();
    expect(useStudio.getState().mode).toBe('present');
  });
});
