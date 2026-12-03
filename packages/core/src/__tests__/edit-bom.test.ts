/**
 * A file that starts with a UTF-8 byte order mark. The splitter reads past
 * the mark, so the edit ops must drop it too: an insert or a move to the top
 * would otherwise push the mark into the file, in front of a fence it hides.
 */

import { describe, expect, it } from 'vitest';
import { insertBlock, moveSegment, removeSegment } from '../edit.js';
import { parseDocument } from '../parser.js';

const BOM = '﻿';
const SRC = `${BOM}\`\`\`meta\ntitle: Doc\n\`\`\`\n\nHello.\n\n\`\`\`callout\nbody: last\n\`\`\`\n`;

describe('edit ops on a file with a byte order mark', () => {
  it('the parser sees the first fence', () => {
    const doc = parseDocument(SRC, 'd');
    expect(doc.segments.map((s) => s.kind)).toEqual(['meta', 'markdown', 'callout']);
  });

  it('an insert at the top leaves no mark in the file, and every block still parses', () => {
    const doc = parseDocument(SRC, 'd');
    const next = insertBlock(SRC, doc, 0, 'callout', 'body: first');
    expect(next.includes(BOM)).toBe(false);
    expect(
      parseDocument(next, 'd')
        .segments.filter((s) => s.kind !== 'markdown')
        .map((s) => s.kind),
    ).toEqual(['callout', 'meta', 'callout']);
  });

  it('a move to the top and a remove keep the file free of the mark', () => {
    const doc = parseDocument(SRC, 'd');
    const moved = moveSegment(SRC, doc, 2, 0);
    expect(moved.includes(BOM)).toBe(false);
    expect(parseDocument(moved, 'd').segments[0]?.kind).toBe('callout');
    expect(removeSegment(SRC, doc, 2).includes(BOM)).toBe(false);
  });
});
