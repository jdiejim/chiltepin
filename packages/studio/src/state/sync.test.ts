import { describe, expect, it } from 'vitest';
import { moveSegment, parseDocument, removeSegment, type Segment } from 'chiltepin-core';
import {
  canMoveSegment,
  decideFsEvent,
  followSegment,
  hasUnsavedWork,
  movedIndex,
  versionChanged,
} from './sync.js';

const base = { currentSlug: 'guide', baseHash: 'aaa', dirty: false };

describe('decideFsEvent', () => {
  it('refetches everything when the event carries no slug', () => {
    expect(decideFsEvent({}, base)).toBe('refetch-all');
    expect(decideFsEvent({ hash: 'zzz' }, { ...base, dirty: true })).toBe('refetch-all');
  });

  it('refreshes only the list for another slug', () => {
    expect(decideFsEvent({ slug: 'other', hash: 'zzz' }, base)).toBe('refresh-list');
    expect(decideFsEvent({ slug: 'other' }, { ...base, dirty: true })).toBe('refresh-list');
  });

  it('refreshes only the list when no doc is open', () => {
    expect(decideFsEvent({ slug: 'guide' }, { ...base, currentSlug: null })).toBe('refresh-list');
  });

  it('ignores its own save echo (hash === baseHash), even when dirty again', () => {
    expect(decideFsEvent({ slug: 'guide', hash: 'aaa' }, base)).toBe('ignore-echo');
    expect(decideFsEvent({ slug: 'guide', hash: 'aaa' }, { ...base, dirty: true })).toBe(
      'ignore-echo',
    );
  });

  it('silently refetches a clean open doc changed by someone else', () => {
    expect(decideFsEvent({ slug: 'guide', hash: 'bbb' }, base)).toBe('silent-refetch');
    // No hash on the event → cannot prove it is an echo → still refetch.
    expect(decideFsEvent({ slug: 'guide' }, base)).toBe('silent-refetch');
  });

  it('flags a conflict when the open doc is dirty and the change is foreign', () => {
    expect(decideFsEvent({ slug: 'guide', hash: 'bbb' }, { ...base, dirty: true })).toBe(
      'conflict',
    );
    expect(decideFsEvent({ slug: 'guide' }, { ...base, dirty: true })).toBe('conflict');
  });
});

describe('canMoveSegment (meta lock)', () => {
  const kinds = ['meta', 'markdown', 'callout', 'sequence'];

  it('the meta cover itself never moves', () => {
    expect(canMoveSegment(kinds, 0, 2)).toBe(false);
    expect(canMoveSegment(kinds, 0, 4)).toBe(false);
  });

  it('nothing moves above the meta cover (gap 0)', () => {
    expect(canMoveSegment(kinds, 2, 0)).toBe(false);
    expect(canMoveSegment(kinds, 3, 0)).toBe(false);
  });

  it('normal moves below the cover are allowed', () => {
    expect(canMoveSegment(kinds, 2, 1)).toBe(true);
    expect(canMoveSegment(kinds, 1, 3)).toBe(true);
    expect(canMoveSegment(kinds, 3, 1)).toBe(true);
  });

  it('gap 0 is a valid target when there is no meta cover', () => {
    expect(canMoveSegment(['markdown', 'callout'], 1, 0)).toBe(true);
  });

  it('rejects no-op moves and out-of-range indices', () => {
    expect(canMoveSegment(kinds, 2, 2)).toBe(false);
    expect(canMoveSegment(kinds, 2, 3)).toBe(false);
    expect(canMoveSegment(kinds, -1, 1)).toBe(false);
    expect(canMoveSegment(kinds, 4, 1)).toBe(false);
    expect(canMoveSegment(kinds, 1, 5)).toBe(false);
  });
});

const COVER = '```meta\ntitle: T\n```\n';
const block = (title: string): string => `\`\`\`callout\ntitle: ${title}\n\`\`\`\n`;
const segs = (source: string): Segment[] => [...parseDocument(source, 'd').segments];
/** What a segment holds, for asserting WHICH segment an index points at. */
const holds = (seg: Segment | undefined): string =>
  seg === undefined ? '(none)' : seg.kind === 'markdown' ? seg.text : seg.raw;

describe('movedIndex — where a moved segment lands', () => {
  /** Moves for real, then checks the reported index holds the moved text. */
  function landed(source: string, from: number, to: number, marker: string): number {
    const before = segs(source);
    const after = segs(moveSegment(source, parseDocument(source, 'd'), from, to));
    const index = movedIndex(before, after, from, to);
    expect(holds(after[index]), `segment ${index} after ${from}→${to}`).toContain(marker);
    return index;
  }

  // 0 cover · 1 "Para one." · 2 Moved · 3 "Para two." · 4 Tail
  const SANDWICH = `${COVER}\nPara one.\n\n${block('Moved')}\nPara two.\n\n${block('Tail')}`;

  it('a block from between two paragraphs, moved down one slot', () => {
    // The two paragraphs merge: [cover, prose, Moved, Tail].
    expect(landed(SANDWICH, 2, 4, 'Moved')).toBe(2);
  });

  it('the same block moved to the end', () => {
    expect(landed(SANDWICH, 2, 5, 'Moved')).toBe(3);
  });

  it('the same block moved up', () => {
    expect(landed(SANDWICH, 2, 1, 'Moved')).toBe(1);
  });

  it('plain blocks keep the to / to - 1 rule', () => {
    const three = `${COVER}\n${block('A')}\n${block('B')}\n${block('C')}`;
    expect(landed(three, 1, 3, 'title: A')).toBe(2);
    expect(landed(three, 1, 4, 'title: A')).toBe(3);
    expect(landed(three, 3, 1, 'title: C')).toBe(1);
  });

  it('a paragraph that lands next to another paragraph joins it', () => {
    // 0 cover · 1 "Para one." · 2 A · 3 "Para two." · 4 Tail
    const doc = `${COVER}\nPara one.\n\n${block('A')}\nPara two.\n\n${block('Tail')}`;
    expect(landed(doc, 1, 3, 'Para one.')).toBe(2); // down, onto the run below
    expect(landed(doc, 1, 4, 'Para one.')).toBe(2); // down, under the run above
    expect(landed(doc, 3, 2, 'Para two.')).toBe(1); // up, under the run above
  });
});

describe('followSegment — the same segment after an edit', () => {
  // 0 cover · 1 A · 2 B · 3 C
  const DOC = `${COVER}\n${block('A')}\n${block('B')}\n${block('C')}`;
  const before = segs(DOC);

  it('stays put when nothing above it changed', () => {
    const after = segs(removeSegment(DOC, parseDocument(DOC, 'd'), 3));
    expect(followSegment(before, after, 2)).toBe(2);
  });

  it('shifts when a segment above it is removed', () => {
    const after = segs(removeSegment(DOC, parseDocument(DOC, 'd'), 1));
    expect(followSegment(before, after, 2)).toBe(1);
  });

  it('follows the segment when it is the one that moved', () => {
    const after = segs(moveSegment(DOC, parseDocument(DOC, 'd'), 2, 4));
    expect(followSegment(before, after, 2)).toBe(3);
  });

  it('is null when the segment itself is gone — the next one is NOT it', () => {
    const after = segs(removeSegment(DOC, parseDocument(DOC, 'd'), 2));
    expect(holds(after[2])).toContain('title: C'); // another callout slid in
    expect(followSegment(before, after, 2)).toBeNull();
  });

  it('picks the nearest of two identical segments', () => {
    const twins = `${COVER}\n${block('Same')}\n${block('Other')}\n${block('Same')}`;
    const b = segs(twins);
    expect(followSegment(b, b, 1)).toBe(1);
    expect(followSegment(b, b, 3)).toBe(3);
  });

  it('is null for an index that never existed', () => {
    expect(followSegment(before, before, 99)).toBeNull();
  });
});

describe('hasUnsavedWork (leave-the-tab guard)', () => {
  const clean = { dirty: false, sheet: null, sheetDirty: false, proseDirty: false };

  it('is false for a saved doc with no draft open', () => {
    expect(hasUnsavedWork(clean)).toBe(false);
    expect(hasUnsavedWork({ ...clean, sheet: 2 })).toBe(false); // open, untouched
  });

  it('is true for unsaved edits', () => {
    expect(hasUnsavedWork({ ...clean, dirty: true })).toBe(true);
  });

  it('is true for a draft in the Edit Sheet or in a paragraph', () => {
    expect(hasUnsavedWork({ ...clean, sheet: 2, sheetDirty: true })).toBe(true);
    expect(hasUnsavedWork({ ...clean, proseDirty: true })).toBe(true);
  });
});

describe('versionChanged (stale-tab guard)', () => {
  it('flags a real version change', () => {
    expect(versionChanged('0.1.0', '0.2.0')).toBe(true);
  });

  it('same version → no prompt', () => {
    expect(versionChanged('0.1.0', '0.1.0')).toBe(false);
  });

  it('unknown on either side → never prompt', () => {
    expect(versionChanged(null, '0.2.0')).toBe(false);
    expect(versionChanged('', '0.2.0')).toBe(false);
    expect(versionChanged('0.1.0', null)).toBe(false);
    expect(versionChanged('0.1.0', '')).toBe(false);
  });
});
