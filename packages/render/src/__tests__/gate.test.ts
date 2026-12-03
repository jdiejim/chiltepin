/**
 * The render gate (`gate.ts`): a block whose data holds a present value of
 * the wrong type is not drawn, so an enum or a number never reaches a class
 * name, a `style` or a coordinate as the author typed it. A draft that
 * `chiltepin check` flags for anything else still renders as before.
 */

import { parse } from 'node-html-parser';
import { describe, expect, it } from 'vitest';
import { BLOCK_TEMPLATES, parseDocument, type BlockType, type Document, type TypedSegment } from 'chiltepin-core';
import { renderDocument } from '../document.js';
import { typeFault } from '../gate.js';
import { renderDocumentSegments, renderSlides } from '../parts.js';
import { htmlRenderers } from '../registry.js';
import { toSlides } from '../deck.js';

const PAYLOAD = 'x" onmouseover="alert(1)';
const TAG = '"><img src=x onerror=alert(1)>';

/** A one-block document from data, as the parser would hand it to the renderer. */
function docOf(kind: BlockType, data: unknown): Document {
  const seg = { kind, raw: '', line: 1, data } as TypedSegment;
  return { slug: 'gate', segments: [seg] };
}

/** The block's HTML on a page and on a slide. */
function drawn(kind: BlockType, data: unknown): string {
  const doc = docOf(kind, data);
  return (renderDocumentSegments(doc).segments[0]?.html ?? '') + renderSlides(doc).slides.map((s) => s.html).join('');
}

/** Every event-handler attribute an HTML parser finds in `html`. */
function handlers(html: string): string[] {
  return parse(html)
    .querySelectorAll('*')
    .flatMap((el) => Object.keys(el.attributes))
    .filter((n) => /^on/i.test(n));
}

const direct = (kind: BlockType, data: unknown): string => (htmlRenderers[kind] as (d: unknown) => string)(data);

describe('gate: a value of the wrong type is not drawn', () => {
  it('an enum that is not one of its words stops at the gate, on the page and in the deck', () => {
    const md = ['```callout', `tone: '${PAYLOAD}'`, 'body: hello', '```'].join('\n');
    const doc = parseDocument(md, 'gate');
    for (const html of [renderDocument(doc), toSlides(doc)]) {
      expect(handlers(html)).toEqual([]);
      expect(html).toContain('<div class="err">callout block — not drawn: the value at `tone` has the wrong type. Run `chiltepin check` to see the fix.</div>');
    }
  });

  const CASES: ReadonlyArray<readonly [BlockType, unknown, string]> = [
    ['timeline', { items: [{ label: 'a', status: PAYLOAD }] }, 'items.0.status'],
    ['options', { items: [{ title: 'a', tone: TAG }] }, 'items.0.tone'],
    ['table', { columns: ['a'], rows: [[{ v: 'x', tone: PAYLOAD }]] }, 'rows.0.0'],
    ['gantt', { periods: ['Q1'], legend: [{ label: 'L', hue: TAG }], tasks: [{ label: 'a', cat: 'L' }] }, 'legend.0.hue'],
    ['exhibit', { panels: [{ cards: [{ title: 'a', tone: PAYLOAD }] }] }, 'panels.0.cards.0.tone'],
    ['exhibit', { panels: [{ cards: [{ title: 'a', badge: TAG }] }] }, 'panels.0.cards.0.badge'],
    ['exhibit', { cols: [TAG], panels: [{ text: 'a' }] }, 'cols'],
    ['flow', { nodes: [{ id: 'a', label: 'A', col: PAYLOAD, row: 1 }] }, 'nodes.0.col'],
    ['statustable', { rows: [{ cells: ['a'], status: 'done' }], statuses: [{ label: 'done', color: TAG }] }, 'statuses.0.color'],
  ];

  it.each(CASES)('%s: a hostile value at a typed field is refused', (kind, data, path) => {
    expect(typeFault(kind, data)).toBe(path);
    const html = drawn(kind, data);
    expect(handlers(html)).toEqual([]);
    expect(html).not.toContain('<img src=x');
    expect(html).toContain(`not drawn: the value at \`${path}\` has the wrong type`);
  });

  it('a nested block passes the same gate, inside an exhibit and inside a gallery', () => {
    const bad = { type: 'callout', tone: PAYLOAD, body: 'hi' };
    for (const html of [
      direct('exhibit', { panels: [{ block: bad }] }),
      direct('gallery', { items: [{ block: bad }] }),
      drawn('exhibit', { panels: [{ block: bad }] }),
      drawn('gallery', { items: [{ block: bad }] }),
    ]) {
      expect(handlers(html)).toEqual([]);
      expect(html).toContain('not drawn: the value at');
    }
  });

  it('a nested block named after an Object key draws nothing, and does not throw', () => {
    for (const type of ['constructor', 'toString', '__proto__']) {
      expect(direct('exhibit', { panels: [{ block: { type } }] })).not.toContain('ex-embed');
      expect(direct('gallery', { items: [{ block: { type } }] })).not.toContain('[object');
    }
  });
});

describe('gate: a draft still renders', () => {
  const DRAFTS: ReadonlyArray<readonly [string, BlockType, unknown]> = [
    ['an unknown key', 'callout', { tone: 'warn', body: 'hello', colour: 'red' }],
    ['an unknown key in a list item', 'timeline', { items: [{ label: 'a', status: 'done', owner: 'me' }] }],
    ['a list under its minimum', 'exhibit', { panels: [] }],
    ['a number out of range', 'flow', { nodes: [{ id: 'a', label: 'A', col: 500, row: 1 }] }],
    ['a number that is not whole', 'flow', { nodes: [{ id: 'a', label: 'A', col: 1.5, row: 1 }] }],
    ['a missing field', 'timeline', { items: [{ status: 'done' }] }],
    ['an empty field', 'callout', { tone: 'warn', title: null, body: 'hello' }],
    ['a cross-field rule', 'gantt', { periods: ['Q1'], tasks: [{ label: 'Stream', group: true, start: 0 }] }],
    ['a category the legend does not declare', 'gantt', { periods: ['Q1'], tasks: [{ label: 'a', cat: 'nope' }] }],
  ];

  it.each(DRAFTS)('%s is not a type fault: the block draws as its renderer draws it', (_name, kind, data) => {
    expect(typeFault(kind, data)).toBeUndefined();
    const html = renderDocumentSegments(docOf(kind, data)).segments[0]?.html ?? '';
    expect(html).not.toContain('not drawn');
    expect(html).toContain(direct(kind, data));
  });

  it('every catalog template draws', () => {
    for (const [type, md] of Object.entries(BLOCK_TEMPLATES)) {
      if (type === 'meta') continue;
      const html = renderDocument(parseDocument(md, 'gate'));
      expect(html, type).not.toContain('not drawn');
    }
  });
});
