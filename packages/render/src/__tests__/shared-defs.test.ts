/**
 * Every def with a fixed id lives in the shared defs (`svg/defs.ts`), never
 * inside a diagram. An id resolves to its first element in the document, and
 * a deck hides every slide but one: a marker defined inside the first
 * sequence diagram stops painting for the second, on another slide, and its
 * messages lose their heads (their direction).
 */

import { parse } from 'node-html-parser';
import { describe, expect, it } from 'vitest';
import { BLOCK_TEMPLATES, parseDocument } from 'chiltepin-core';
import { toSlides } from '../deck.js';
import { renderDocument } from '../document.js';
import { renderDocumentSegments } from '../parts.js';
import { globalDefsSvg } from '../svg/defs.js';

/** The ids every `url(#id)` in `html` names. */
function refs(html: string): string[] {
  return [...new Set([...html.matchAll(/url\(#([^)]+)\)/g)].map((m) => m[1] ?? ''))];
}

const SEQ = (a: string, b: string): string =>
  ['```sequence', 'actors:', `  - { id: a, name: ${a} }`, `  - { id: b, name: ${b} }`, 'messages:', '  - a -> b: ask', '  - b --> a: answer', '```'].join('\n');

describe('shared defs', () => {
  it('a deck with two sequence diagrams on two slides resolves every head outside the slides', () => {
    const md = ['```meta', 'title: Deck', '```', '', '## One', '', SEQ('Alpha', 'Beta'), '', '## Two', '', SEQ('Gamma', 'Delta')].join('\n');
    const root = parse(toSlides(parseDocument(md, 'deck')));
    const slides = root.querySelectorAll('.docskin.slide').filter((s) => s.querySelector('line[marker-end]') !== null);
    expect(slides).toHaveLength(2);
    for (const slide of slides) {
      // A slide is hidden (display:none) unless it is the active one, so a
      // def inside ANY slide is a def some other slide cannot rely on.
      expect(slide.querySelectorAll('marker, pattern, filter, linearGradient')).toHaveLength(0);
      const used = refs(slide.outerHTML);
      expect(used).toEqual(expect.arrayContaining(['sqArrow', 'sqAccent']));
      for (const id of used) {
        const def = root.querySelectorAll(`[id="${id}"]`);
        expect(def, id).toHaveLength(1);
        expect(def[0]?.closest('.slide'), id).toBeNull();
      }
    }
  });

  it('no block draws a head, a pattern or a filter of its own, and every reference resolves', () => {
    const shared = parse(globalDefsSvg());
    for (const [type, md] of Object.entries(BLOCK_TEMPLATES)) {
      if (type === 'meta') continue;
      const doc = parseDocument(md, 'defs');
      const html = renderDocumentSegments(doc).segments.map((s) => s.html).join('');
      expect(html, type).not.toMatch(/<(marker|pattern|filter|linearGradient|radialGradient)\b/);
      const own = parse(html);
      for (const id of refs(html)) {
        // A clip path is cut for one drawing and carries that drawing's own id.
        const local = /^wfclip/.test(id) ? own.querySelector(`[id="${id}"]`) : null;
        expect(local ?? shared.querySelector(`[id="${id}"]`), `${type} → #${id}`).not.toBeNull();
      }
    }
  });

  it('the kinds that had their own heads still name them', () => {
    const F = '```';
    const uml = `${F}uml\nclasses:\n  - { id: o, name: Order }\n  - { id: i, name: Item }\n  - { id: s, name: Sub }\nrels:\n  - { from: o, to: i, kind: composition }\n  - { from: s, to: o, kind: inheritance }\n${F}\n`;
    const ctx = `${F}context\nwindow: 100\nsegments:\n  - { label: system, tokens: 80 }\n  - { label: history, tokens: 90 }\n${F}\n`;
    const html = renderDocument(parseDocument(`${uml}\n${ctx}`, 'defs'));
    const body = html.slice(html.indexOf('</svg>'));
    expect(refs(body)).toEqual(expect.arrayContaining(['umlDiaF', 'umlTri', 'ctxOver']));
    const root = parse(html);
    for (const id of refs(body)) expect(root.querySelectorAll(`[id="${id}"]`), id).toHaveLength(1);
  });

  it('carries every head once', () => {
    const ids = parse(globalDefsSvg()).querySelectorAll('[id]').map((el) => el.getAttribute('id'));
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual(
      expect.arrayContaining(['sqArrow', 'sqOpen', 'sqErr', 'sqAccent', 'umlTri', 'umlDiaF', 'umlDiaH', 'umlOpen', 'feLink', 'feTri', 'ucTri', 'skPath-blue', 'skPathOpen-rose', 'ctxOver']),
    );
  });
});
