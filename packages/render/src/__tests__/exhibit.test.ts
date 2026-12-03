/**
 * The `exhibit` renderer: panels on a grid, the card atom, the matrix, phase
 * columns, the hub, the connectors (arrow panels, bracket rails, chain
 * arrows), nested blocks, and the furniture — plus how a deck shows an
 * exhibit (the whole stage, the tag in the slide header).
 */

import { parse } from 'node-html-parser';
import { describe, expect, it } from 'vitest';
import { parseDocument, type BlockDataMap } from 'chiltepin-core';
import { renderExhibit } from '../blocks/exhibit.js';
import { houseCss } from '../css.js';
import { blockWeight, renderSlides } from '../parts.js';
import { toSlides } from '../deck.js';

type Exhibit = BlockDataMap['exhibit'];

function html(data: Exhibit): ReturnType<typeof parse> {
  return parse(renderExhibit(data));
}

const LEGEND: Exhibit['legend'] = [
  { id: 'ai', label: 'A model reasons', hue: 'violet', mark: 'ai' },
  { id: 'code', label: 'Code decides' },
];

describe('exhibit: the board', () => {
  it('lays panels on the column template, an arrow in an auto track', () => {
    const root = html({
      cols: [5, 'auto', 7],
      panels: [{ cards: [{ title: 'Explain' }] }, { arrow: 'right' }, { text: 'Safe' }],
    });
    const grid = root.querySelector('.ex-grid');
    expect(grid?.getAttribute('style')).toBe('grid-template-columns:minmax(0,5fr) auto minmax(0,7fr)');
    expect(root.querySelectorAll('.ex-grid > *')).toHaveLength(3);
    expect(root.querySelector('.ex-arrow.ex-a-right svg')).not.toBeNull();
  });

  it('without cols, one row: a track per panel, auto for an arrow', () => {
    const root = html({ panels: [{ text: 'a' }, { arrow: 'right' }, { text: 'b' }] });
    expect(root.querySelector('.ex-grid')?.getAttribute('style')).toBe(
      'grid-template-columns:minmax(0,1fr) auto minmax(0,1fr)',
    );
  });

  it('places a panel by col, row, w and h through CSS variables (so a phone can stack it)', () => {
    const root = html({ cols: 3, panels: [{ text: 'a', col: 2, w: 2, h: 2 }, { text: 'b', w: 'full' }] });
    const [a, b] = root.querySelectorAll('.ex-panel');
    expect(a?.getAttribute('style')).toBe('--ex-c:2 / span 2;--ex-r:span 2');
    expect(b?.getAttribute('style')).toBe('--ex-c:span 3');
  });

  it('draws the furniture: tag, takeaway, legend, source', () => {
    const root = html({
      tag: 'Draft · for review',
      legend: LEGEND,
      panels: [{ cards: [{ title: 'A', cat: 'ai' }, { title: 'B', cat: 'code' }] }],
      takeaway: 'The model **proposes**; a person decides.',
      source: 'Source: design review.',
    });
    expect(root.querySelector('.ex-tag')?.text).toBe('Draft · for review');
    expect(root.querySelector('.ex-take strong')?.text).toBe('proposes');
    expect(root.querySelectorAll('.ex-lg-item').map((i) => i.text)).toEqual(['A model reasons', 'Code decides']);
    expect(root.querySelector('.ex-src')?.text).toBe('Source: design review.');
  });
});

describe('exhibit: the card atom', () => {
  it('takes its hue from its category, and the legend swatch is a copy of it', () => {
    const root = html({ legend: LEGEND, panels: [{ cards: [{ title: 'Plan', cat: 'ai' }] }] });
    const card = root.querySelector('.ex-card');
    expect(card?.classList.contains('ex-h-violet')).toBe(true);
    expect(card?.classList.contains('ex-cs-tint')).toBe(true);
    expect(card?.querySelector('.ex-ai')).not.toBeNull(); // mark: ai → the sparkle
    expect(root.querySelector('.ex-sw')?.classList.contains('ex-h-violet')).toBe(true);
  });

  it('a category without a hue draws a neutral outline, never a colour of its own', () => {
    const root = html({ legend: LEGEND, panels: [{ cards: [{ title: 'Check', cat: 'code' }] }] });
    const cls = root.querySelector('.ex-card')?.getAttribute('class') ?? '';
    expect(cls).toContain('ex-cs-outline');
    expect(cls).not.toMatch(/ex-h-/);
  });

  it('carries every part with its data path', () => {
    const root = html({
      panels: [
        {
          cards: [
            {
              title: 'Coordinator',
              kicker: 'Agent',
              body: 'Plans the steps',
              num: '01',
              badge: 2,
              quote: ['Why is it late?'],
              chips: ['T3'],
              output: { title: 'Plan', body: 'Four steps' },
            },
          ],
        },
      ],
    });
    const at = (p: string): string | undefined => root.querySelector(`[data-bp="${p}"]`)?.text;
    expect(at('panels.0.cards.0.title')).toBe('Coordinator');
    expect(at('panels.0.cards.0.kicker')).toBe('Agent');
    expect(at('panels.0.cards.0.num')).toBe('01');
    expect(at('panels.0.cards.0.badge')).toBe('2');
    expect(at('panels.0.cards.0.chips.0')).toBe('T3');
    expect(root.querySelector('.ex-out-title')?.text).toBe('Plan');
    expect(root.querySelector('.ex-rule')).not.toBeNull(); // the short rule over a numbered card
  });

  it('a dark card with sections splits: a navy head over a plain box', () => {
    const root = html({
      panels: [
        {
          layout: 'row',
          cards: [
            {
              title: 'Model access',
              kicker: 'Constraint',
              tone: 'dark',
              sections: [
                { label: 'What it means', text: 'Two models today.' },
                { label: 'How we handle it', text: 'Route by tier.' },
              ],
            },
          ],
        },
      ],
    });
    const card = root.querySelector('.ex-card');
    expect(card?.classList.contains('ex-split')).toBe(true);
    expect(card?.querySelector('.ex-card-head .ex-title')?.text).toBe('Model access');
    expect(card?.querySelectorAll('.ex-card-rest .ex-sec-label').map((l) => l.text)).toEqual(['What it means', 'How we handle it']);
  });

  it('focus is the accent: the one card the author marks', () => {
    const root = html({ panels: [{ layout: 'grid', cards: [{ title: 'A' }, { title: 'B', tone: 'focus' }] }] });
    expect(root.querySelectorAll('.ex-tone-focus')).toHaveLength(1);
    expect(houseCss).toMatch(/\.docskin \.ex-card\.ex-tone-focus\{border-color:var\(--accent\)/);
  });
});

describe('exhibit: connectors', () => {
  it('a bracket marks the first and last item, so the rail runs centre to centre', () => {
    const root = html({ panels: [{ bracket: 'right', cards: [{ title: 'A' }, { title: 'B' }, { title: 'C' }] }, { hub: { title: 'Core' } }] });
    expect(root.querySelector('.ex-panel')?.classList.contains('ex-br-right')).toBe(true);
    const items = root.querySelectorAll('.ex-br-item');
    expect(items).toHaveLength(3);
    expect(items[0]?.classList.contains('ex-br-first')).toBe(true);
    expect(items[2]?.classList.contains('ex-br-last')).toBe(true);
    // The hub draws the spoke toward the bracket that faces it, and only that one.
    const hub = root.querySelector('.ex-hub');
    expect(hub?.classList.contains('spoke-l')).toBe(true);
    expect(hub?.classList.contains('spoke-r')).toBe(false);
  });

  it('a chain sets each output under its card, a blank where a card has none', () => {
    const root = html({
      panels: [
        {
          layout: 'chain',
          cards: [
            { title: 'Screen', output: { title: 'Screened' } },
            { title: 'Plan' },
            { title: 'Decide', output: 'Saved' },
          ],
        },
      ],
    });
    const chain = root.querySelector('.ex-l-chain');
    expect(chain?.classList.contains('has-out')).toBe(true);
    const kids = chain?.childNodes.filter((n) => 'classList' in n) as unknown as Array<{ classList: { contains(c: string): boolean } }>;
    // card, output, card, blank, card, output — column-major.
    expect(kids.map((k) => (k.classList.contains('ex-card') ? 'card' : k.classList.contains('ex-out-none') ? 'blank' : 'out'))).toEqual([
      'card', 'out', 'card', 'blank', 'card', 'out',
    ]);
    expect(root.querySelectorAll('.ex-chain-last')).toHaveLength(1);
  });
});

describe('exhibit: matrix, columns, hub, nested block', () => {
  it('places heads, cells and side notes on explicit grid lines, spans included', () => {
    const root = html({
      panels: [
        {
          corner: 'Layer',
          head: [{ text: 'What it holds', w: 2 }],
          side: { head: 'Who', items: [{ title: 'Apps team' }, { title: 'Platform team', h: 2 }] },
          rows: [
            { label: 'Apps', cells: ['Billing', 'Search'] },
            { label: 'Shared', cells: [{ title: 'Auth · Logs', w: 2 }] },
            { label: 'Infra', cells: ['CI', 'Hosting'] },
          ],
        },
      ],
    });
    const mx = root.querySelector('.ex-mx');
    expect(mx?.getAttribute('style')).toContain('repeat(2,minmax(0,1fr))');
    expect(root.querySelector('.ex-mx-head')?.getAttribute('style')).toBe('grid-row:1 / span 1;grid-column:2 / span 2');
    const wide = root.querySelector('[data-bp="panels.0.rows.1.cells.0"]');
    expect(wide?.getAttribute('style')).toBe('grid-row:3 / span 1;grid-column:2 / span 2');
    const sides = root.querySelectorAll('.ex-mx-side');
    expect(sides.map((s) => s.getAttribute('style'))).toEqual([
      'grid-row:2 / span 1;grid-column:4 / span 1',
      'grid-row:3 / span 2;grid-column:4 / span 1',
    ]);
  });

  it('keeps every side note: one past the last row takes a row of its own under the matrix', () => {
    const three = html({
      panels: [
        {
          rows: [{ label: 'R1', cells: ['a'] }, { label: 'R2', cells: ['b'] }],
          side: { items: [{ title: 'One' }, { title: 'Two' }, { title: 'Three' }] },
        },
      ],
    });
    expect(three.querySelectorAll('.ex-mx-side-title').map((t) => t.text)).toEqual(['One', 'Two', 'Three']);
    expect(three.querySelectorAll('.ex-mx-side').map((s) => s.getAttribute('style'))).toEqual([
      'grid-row:1 / span 1;grid-column:3 / span 1',
      'grid-row:2 / span 1;grid-column:3 / span 1',
      'grid-row:3 / span 1;grid-column:3 / span 1',
    ]);
    // A note that already spans every row leaves the next one the row under them.
    const tall = html({
      panels: [
        {
          rows: [{ label: 'R1', cells: ['a'] }, { label: 'R2', cells: ['b'] }, { label: 'R3', cells: ['c'] }],
          side: { items: [{ title: 'All three', h: 3 }, { title: 'After' }] },
        },
      ],
    });
    expect(tall.querySelectorAll('.ex-mx-side').map((s) => s.getAttribute('style'))).toEqual([
      'grid-row:1 / span 3;grid-column:3 / span 1',
      'grid-row:4 / span 1;grid-column:3 / span 1',
    ]);
    // A span longer than the rows left is cut to them, never past the matrix.
    const long = html({
      panels: [{ rows: [{ label: 'R1', cells: ['a'] }, { label: 'R2', cells: ['b'] }], side: { items: [{ title: 'Long', h: 5 }] } }],
    });
    expect(long.querySelector('.ex-mx-side')?.getAttribute('style')).toBe('grid-row:1 / span 2;grid-column:3 / span 1');
  });

  it('a card grid takes its columns from `cols`: a count, or a list of weights', () => {
    const cards = [{ title: 'a' }, { title: 'b' }, { title: 'c' }];
    const grid = (cols: Exhibit['cols']): string | undefined =>
      html({ panels: [{ layout: 'grid', ...(cols !== undefined ? { cols } : {}), cards }] })
        .querySelector('.ex-l-grid')
        ?.getAttribute('style');
    expect(grid([1, 1, 1])).toBe('--n:3;grid-template-columns:minmax(0,1fr) minmax(0,1fr) minmax(0,1fr)');
    expect(grid([2, 1])).toBe('--n:2;grid-template-columns:minmax(0,2fr) minmax(0,1fr)');
    expect(grid(3)).toBe('--n:3');
    expect(grid(undefined)).toBe('--n:2');
  });

  it('a row with a category draws its label as a card; pills draw dates', () => {
    const root = html({
      legend: [{ id: 'pilot', label: 'Pilot', hue: 'violet' }],
      panels: [{ rows: [{ label: 'Billing', sub: 'First', cat: 'pilot', cells: ['Refunds'] }] }],
    });
    expect(root.querySelector('.ex-mx-label')?.classList.contains('ex-card')).toBe(true);
    const pills = html({ panels: [{ labels: 'pill', rows: [{ label: 'Oct 6', tone: 'dark', cells: ['Kick off', 'Team'] }] }] });
    expect(pills.querySelector('.ex-mx-pill.ex-tone-dark')?.text).toBe('Oct 6');
    expect(pills.querySelectorAll('.ex-mx-on')).toHaveLength(2);
  });

  it('columns align heads, bodies and feet in three rows', () => {
    const root = html({
      panels: [{ columns: [{ title: 'Plan', cards: [{ title: 'Scope' }], foot: 'Reviewed' }, { title: 'Build', tone: 'dark' }] }],
    });
    const cols = root.querySelector('.ex-columns');
    expect(cols?.classList.contains('has-foot')).toBe(true);
    expect(root.querySelectorAll('.ex-col-head')).toHaveLength(2);
    expect(root.querySelector('.ex-ct-dark')?.text).toBe('Build');
    expect(root.querySelectorAll('.ex-col-foot-none')).toHaveLength(1);
  });

  it('a nested block renders through its own renderer, inside the panel', () => {
    const root = html({ panels: [{ block: { type: 'chart', kind: 'bar', labels: ['a', 'b'], series: [{ label: 'n', values: [1, 2] }] } }] });
    expect(root.querySelector('.ex-embed-chart svg')).not.toBeNull();
    // The panel has no frame head of its own; css hides the nested frame's head too.
    expect(houseCss).toContain('.docskin .ex-embed .diagram-head{display:none;}');
  });

  it('nested panels form a sub-grid with their own columns', () => {
    const root = html({ panels: [{ tone: 'dashed', cols: 2, panels: [{ text: 'a' }, { text: 'b' }] }] });
    expect(root.querySelector('.ex-pt-dashed .ex-sub')?.getAttribute('style')).toBe('grid-template-columns:repeat(2,minmax(0,1fr))');
    expect(root.querySelectorAll('.ex-sub > .ex-panel')).toHaveLength(2);
  });
});

describe('exhibit in a deck', () => {
  const MD = [
    '```meta\ntitle: Demo\n```',
    '## The assistant proposes and a person decides',
    '```exhibit\ntag: Draft\npanels:\n  - cards: [{ title: Plan }]\n  - { arrow: right }\n  - { text: Decide }\n```',
  ].join('\n\n');

  it('is a hero: it takes a slide of its own', () => {
    const doc = parseDocument(MD, 'demo');
    const seg = doc.segments.find((s) => s.kind === 'exhibit');
    expect(seg !== undefined && blockWeight(seg as Parameters<typeof blockWeight>[0])).toBeGreaterThanOrEqual(8);
  });

  it('moves its tag into the slide header corner, beside the action title', () => {
    const { slides } = renderSlides(parseDocument(MD, 'demo'));
    expect(slides[1]?.tag).toBe('Draft');
    const deck = toSlides(parseDocument(MD, 'demo'));
    expect(deck).toContain('<div class="slide-hd-r"><span class="slide-tag">Draft</span></div>');
    // The stage lays out at full width and scales; it never stacks like a phone.
    expect(deck).toContain('.slide-inner:has(.ex){width:1032px;max-width:none;flex:none;}');
    expect(deck).toContain('.docskin.slide .ex{margin:0;container-type:normal;');
    // The fitter reflows an exhibit across a few layout widths and keeps the largest fit.
    expect(deck).toContain("if(inner.querySelector('.ex')){");
    expect(deck).toMatch(/\.slide-hd-l\{font-family:var\(--font-serif\)/);
  });

  it('a deck with no headings still prints the tag and the lede in the slide header', () => {
    // One slide per block: the section head and the exhibit's own tag are
    // hidden on a slide, so the header is the only place left for them.
    const md = [
      '```meta\ntitle: Demo\n```',
      '```exhibit\ntitle: Operating model\nlede: The model proposes and a person decides.\ntag: Internal draft\npanels:\n  - { text: Decide }\n```',
      '```table\ntitle: Costs\nlede: Storage is the largest line.\ncolumns: [a]\nrows:\n  - [b]\n```',
    ].join('\n\n');
    const { slides } = renderSlides(parseDocument(md, 'demo'));
    expect(slides.map((s) => [s.label, s.title, s.tag, s.lede])).toEqual([
      ['Cover', 'Demo', undefined, undefined],
      ['Exhibit', 'Operating model', 'Internal draft', 'The model proposes and a person decides.'],
      ['Comparison', 'Costs', undefined, 'Storage is the largest line.'],
    ]);
    const headers = parse(toSlides(parseDocument(md, 'demo'))).querySelectorAll('.slide-hd');
    expect(headers[0]?.querySelector('.slide-tag')?.text).toBe('Internal draft');
    expect(headers[0]?.querySelector('.slide-hd-sub')?.text).toBe('The model proposes and a person decides.');
    expect(headers[1]?.querySelector('.slide-tag')).toBeNull();
    expect(headers[1]?.querySelector('.slide-hd-sub')?.text).toBe('Storage is the largest line.');
  });
});
