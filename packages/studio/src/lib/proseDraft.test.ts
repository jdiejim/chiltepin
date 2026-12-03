/**
 * The prose-commit backstop: an in-place edit is written to the paragraph it
 * started from, wherever that now sits — never to whatever took its index.
 */

import { describe, expect, it } from 'vitest';
import { parseDocument, type Segment } from 'chiltepin-core';
import { proseCommitTarget } from './proseDraft.js';

const COVER = '```meta\ntitle: T\n```\n';
const BLOCK = '```callout\ntitle: B\n```\n';
const segs = (source: string): readonly Segment[] => parseDocument(source, 'd').segments;
/** The text of the prose run at `index`, exactly as the editor received it. */
const textAt = (source: string, index: number): string => {
  const seg = segs(source)[index];
  if (seg === undefined || seg.kind !== 'markdown') throw new Error(`segment ${index} is not prose`);
  return seg.text;
};

// 0 cover · 1 "Para one." · 2 block · 3 "Para two."
const DOC = `${COVER}\nPara one.\n\n${BLOCK}\nPara two.\n`;

describe('proseCommitTarget', () => {
  it('is the same index while the paragraph is untouched', () => {
    expect(proseCommitTarget(segs(DOC), 3, textAt(DOC, 3))).toBe(3);
  });

  it('follows the paragraph when blocks were inserted above it', () => {
    // An agent adds an intro and a block at the top: "Para two." is now at 5,
    // and index 3 holds "Para one." — the edit must not land there.
    const changed = `${COVER}\nIntro.\n\n${BLOCK}\nPara one.\n\n${BLOCK}\nPara two.\n`;
    expect(textAt(changed, 3)).toContain('Para one.');
    expect(proseCommitTarget(segs(changed), 3, textAt(DOC, 3))).toBe(5);
  });

  it('is null when the paragraph was rewritten on disk', () => {
    const changed = `${COVER}\nPara one.\n\n${BLOCK}\nPara two, rewritten.\n`;
    expect(proseCommitTarget(segs(changed), 3, textAt(DOC, 3))).toBeNull();
  });

  it('is null when the paragraph is gone and a block took its index', () => {
    const changed = `${COVER}\nPara one.\n\n${BLOCK}\n${BLOCK}`;
    expect(proseCommitTarget(segs(changed), 3, textAt(DOC, 3))).toBeNull();
  });

  it('is null when two paragraphs match and neither is at the index — no guessing', () => {
    const twin = '\nSame.\n';
    const changed = `${COVER}\nIntro.\n\n${BLOCK}\nSame.\n\n${BLOCK}\nSame.\n\n${BLOCK}`;
    const matching = segs(changed).filter((s) => s.kind === 'markdown' && s.text === twin);
    expect(matching.length).toBe(2);
    expect(proseCommitTarget(segs(changed), 1, twin)).toBeNull();
  });
});
