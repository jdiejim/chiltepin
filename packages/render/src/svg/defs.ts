/**
 * Global SVG `<defs>` shared by the block renderers: every arrow head, the
 * over-budget hatch, and a drop-shadow filter for boxed nodes.
 *
 * Emitted once near the top of the rendered body so subsequent SVGs can
 * reference them by id. Ported from `resources/doc-studio.jsx` `GlobalDefs`.
 *
 * Every def with a fixed id lives HERE, never inside a diagram. An id
 * resolves to its first element in the document, and a deck hides every
 * slide but one (`display:none`): a head defined inside the first sequence
 * diagram stops painting for the second one, on another slide. This element
 * sits outside the slides and is never hidden.
 */

import { HUES, hueInk } from './hues.js';

/** A 6px filled head (`M0,0 L10,5 L0,10 z`) or an open one, ending `refX` along the line. */
function head(id: string, refX: number, paint: string, open: boolean): string {
  const shape = open
    ? `<path d="M1,1 L9,5 L1,9" fill="none" stroke="${paint}" stroke-width="1.6"/>`
    : `<path d="M0,0 L10,5 L0,10 z" fill="${paint}"/>`;
  return `<marker id="${id}" viewBox="0 0 10 10" refX="${refX}" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">${shape}</marker>`;
}

/** The hollow UML triangle (generalisation, `implements`), `size` px in user space. */
function triangle(id: string, size: number, join: string): string {
  return (
    `<marker id="${id}" viewBox="0 0 14 14" refX="13" refY="7" markerWidth="${size}" markerHeight="${size}" markerUnits="userSpaceOnUse" orient="auto-start-reverse">` +
    `<path d="M1,1 L13,7 L1,13 z" fill="var(--paper)" stroke="var(--ink)" stroke-width="1.2"${join}/></marker>`
  );
}

/**
 * Returns the SVG element containing global marker + filter definitions.
 * The element is invisible (width/height = 0) but the defs are scoped to the
 * document so any subsequent `<svg>` can use `marker-end="url(#gArrow)"` etc.
 */
export function globalDefsSvg(): string {
  return (
    `<svg width="0" height="0" style="position:absolute" aria-hidden="true">` +
    `<defs>` +
    `<marker id="gArrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">` +
    `<path d="M0,0 L10,5 L0,10 z" fill="var(--charcoal)"/></marker>` +
    `<marker id="gSoft" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">` +
    `<path d="M0,0 L10,5 L0,10 z" fill="var(--gray)"/></marker>` +
    `<marker id="gErr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">` +
    `<path d="M0,0 L10,5 L0,10 z" fill="var(--negative)"/></marker>` +
    `<marker id="gTri" viewBox="0 0 14 14" refX="13" refY="7" markerWidth="14" markerHeight="14" orient="auto-start-reverse">` +
    `<path d="M1,1 L13,7 L1,13 z" fill="var(--paper)" stroke="var(--purple)" stroke-width="1.2"/></marker>` +
    // The skin's heads (DESIGN.md › Strokes and arrows): a small 6px filled
    // head in `muted`, an open head for returns / async, `negative`, `accent`.
    `<marker id="skArrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">` +
    `<path d="M0,0 L10,5 L0,10 z" fill="var(--muted)"/></marker>` +
    `<marker id="skOpen" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">` +
    `<path d="M1,1 L9,5 L1,9" fill="none" stroke="var(--muted)" stroke-width="1.6"/></marker>` +
    // The error head carries a cross on the line just behind it, so an error
    // edge still reads as one in greyscale and on paper, not by hue alone.
    `<marker id="skErr" viewBox="-16 0 26 10" refX="9" refY="5" markerWidth="15.6" markerHeight="6" orient="auto-start-reverse">` +
    `<path d="M0,0 L10,5 L0,10 z" fill="var(--negative)"/>` +
    `<path d="M-13,1.5 L-6,8.5 M-13,8.5 L-6,1.5" fill="none" stroke="var(--negative)" stroke-width="2" stroke-linecap="round"/></marker>` +
    `<marker id="skAccent" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">` +
    `<path d="M0,0 L10,5 L0,10 z" fill="var(--accent)"/></marker>` +
    // `sequence`: its heads end 8 along the line (the lifeline is 3px away).
    // The accent message is always a response, so its head is the open
    // return head in `accent` — the legend swatch draws the same stroke.
    head('sqArrow', 8, 'var(--muted)', false) +
    head('sqOpen', 8, 'var(--muted)', true) +
    head('sqErr', 8, 'var(--negative)', false) +
    head('sqAccent', 8, 'var(--accent)', true) +
    // `uml`: the hollow triangle, and the diamonds, which sit 6px outside the
    // box edge (refX past the tip), 10px long, so they never land on a
    // rounded corner.
    triangle('umlTri', 13, '') +
    `<marker id="umlDiaF" viewBox="0 0 20 12" refX="30" refY="6" markerWidth="11" markerHeight="7" markerUnits="userSpaceOnUse" orient="auto-start-reverse">` +
    `<path d="M1,6 L10,1 L19,6 L10,11 z" fill="var(--muted)"/></marker>` +
    `<marker id="umlDiaH" viewBox="0 0 20 12" refX="30" refY="6" markerWidth="11" markerHeight="7" markerUnits="userSpaceOnUse" orient="auto-start-reverse">` +
    `<path d="M1,6 L10,1 L19,6 L10,11 z" fill="var(--paper)" stroke="var(--muted)" stroke-width="1.2"/></marker>` +
    `<marker id="umlOpen" viewBox="0 0 12 12" refX="10" refY="6" markerWidth="12" markerHeight="12" markerUnits="userSpaceOnUse" orient="auto-start-reverse">` +
    `<path d="M1,1 L11,6 L1,11" fill="none" stroke="var(--muted)" stroke-width="1.3"/></marker>` +
    // `felogic`: the network-call head in `link`, and `implements` with the
    // UML hollow triangle (the same relation as in `uml`).
    head('feLink', 9, 'var(--link)', false) +
    triangle('feTri', 11, '') +
    // `usecase`: generalisation.
    triangle('ucTri', 13, ' stroke-linejoin="round"') +
    // `block` paths: a filled head and an open (async) head per hue.
    HUES.map((h) => head(`skPath-${h}`, 9, hueInk(h), false) + head(`skPathOpen-${h}`, 9, hueInk(h), true)).join('') +
    // `context`: the over-budget hatch — negative diagonals, open between,
    // so the segments under it still read.
    `<pattern id="ctxOver" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">` +
    `<rect width="6" height="6" fill="var(--paper)" fill-opacity="0.25"/>` +
    `<line x1="0" y1="0" x2="0" y2="6" stroke="var(--negative)" stroke-width="2.2"/></pattern>` +
    `<filter id="gshadow" x="-20%" y="-20%" width="140%" height="170%">` +
    `<feDropShadow dx="0" dy="2" stdDeviation="3" flood-color="var(--ink)" flood-opacity="0.13"/></filter>` +
    `</defs>` +
    `</svg>`
  );
}
