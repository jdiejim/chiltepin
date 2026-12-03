/**
 * The `exhibit` block in core: what the schema refuses (two contents in one
 * panel, a `cat` with no legend entry, a span past the grid, a broken nested
 * block), what the lints warn about (a legend colour no card uses, a connector
 * that joins nothing, one composition repeated), the density budget, and the
 * terse forms a nested block keeps.
 */

import { describe, expect, it } from 'vitest';
import { lintDensity } from '../density.js';
import { exhibitSignature, lintExhibits } from '../exhibitLints.js';
import { parseDocument } from '../parser.js';
import { validateDocument } from '../validate.js';

function doc(body: string): ReturnType<typeof parseDocument> {
  return parseDocument('```exhibit\n' + body.trim() + '\n```\n', 'tmp');
}

function schemaErrors(body: string): string[] {
  return validateDocument(doc(body), 'tmp.md')
    .filter((d) => d.code === 'E_SCHEMA')
    .map((d) => d.message);
}

const CHECKOUT = `
cols: [5, auto, 7]
legend:
  - { id: ai, label: A model reasons, hue: violet, mark: ai }
  - { id: code, label: Code decides }
panels:
  - eyebrow: What the assistant does
    h: 2
    cards:
      - { icon: search, title: Explain, body: Finds why an order failed, cat: ai }
      - { icon: refresh, title: Retry, body: Replays a failed webhook, cat: code }
  - arrow: right
    h: 2
  - eyebrow: What keeps it safe
    layout: grid
    cols: 2
    cards:
      - { num: "01", title: Read-only tools, body: The agent cannot write to the ledger }
      - { num: "02", title: Staged changes, body: A person saves every change, tone: focus }
  - tone: dark
    kicker: One harness
    title: Both controls in one place
    chips: [Guarded, Traced]
takeaway: The model proposes; a person saves the change.
`;

describe('exhibit schema', () => {
  it('a composed exhibit validates clean', () => {
    expect(validateDocument(doc(CHECKOUT), 'tmp.md')).toEqual([]);
  });

  it('every content kind validates: rows, columns, hub, text, list, block, nested panels', () => {
    const body = `
cols: 3
legend:
  - { id: team, label: Team owned, hue: green }
panels:
  - corner: Layer
    head: [{ text: What it holds, w: 2 }]
    side: { head: Who, items: [{ title: Platform team, h: 2 }] }
    rows:
      - { label: Apps, sub: One per team, cells: [{ title: Billing, cat: team }, Search] }
      - { label: Shared, cells: [{ title: Auth and logging, w: 2 }] }
  - columns:
      - { title: Plan, cards: [{ title: Scope }], foot: Plan reviewed }
      - { title: Build, tone: dark, cards: [{ title: Ship it }] }
  - hub: { kicker: Built once, title: Core, lines: ["Auth · Logs"] }
  - text: "**One sentence** with a fact."
  - list: [First point, Second point]
  - block: { type: chart, kind: bar, labels: [a, b], series: [{ label: n, values: [1, 2] }] }
  - tone: dashed
    eyebrow: Boundary
    cols: 2
    panels:
      - { tone: bar, kicker: Input guard, text: Screens every request }
      - { tone: bar, kicker: Output guard, text: Checks every number }
`;
    expect(schemaErrors(body)).toEqual([]);
  });

  it('a panel holds one content', () => {
    const errs = schemaErrors('panels:\n  - { text: one, list: [two] }');
    expect(errs.join('\n')).toMatch(/holds one content, and this one has text and list/);
  });

  it('an empty panel and an arrow panel with content are errors', () => {
    expect(schemaErrors('panels:\n  - { eyebrow: Nothing here }').join('\n')).toMatch(/the panel is empty/);
    expect(schemaErrors('panels:\n  - { arrow: right, text: no }').join('\n')).toMatch(/only a connector/);
  });

  it('a cat names a legend entry, by id or by label', () => {
    expect(schemaErrors('panels:\n  - cards: [{ title: A, cat: ai }]').join('\n')).toMatch(/declare the category in `legend`/);
    const body = 'legend: [{ id: ai, label: A model reasons }]\npanels:\n  - cards: [{ title: A, cat: robots }]';
    expect(schemaErrors(body).join('\n')).toMatch(/cat "robots" names no legend entry — use one of: ai/);
    const byLabel = 'legend: [{ id: ai, label: A model reasons }]\npanels:\n  - cards: [{ title: A, cat: a model reasons }]';
    expect(schemaErrors(byLabel)).toEqual([]);
  });

  it('keys that belong to one content need that content', () => {
    expect(schemaErrors('panels:\n  - { text: a, layout: grid }').join('\n')).toMatch(/`layout` arranges `cards`/);
    expect(schemaErrors('panels:\n  - { text: a, corner: Layer }').join('\n')).toMatch(/`corner` belongs to a matrix/);
    expect(schemaErrors('panels:\n  - { text: a, bracket: right }').join('\n')).toMatch(/a bracket joins a stack/);
    expect(schemaErrors('panels:\n  - { layout: grid, bracket: right, cards: [{ title: A }, { title: B }] }').join('\n')).toMatch(
      /a bracket joins a stack/,
    );
  });

  it('a span stays inside the grid', () => {
    expect(schemaErrors('cols: 2\npanels:\n  - { text: a, w: 3 }').join('\n')).toMatch(/w 3 is wider than the 2 columns/);
    expect(schemaErrors('cols: 2\npanels:\n  - { text: a, col: 2, w: 2 }').join('\n')).toMatch(/runs past the 2 columns/);
    expect(schemaErrors('cols: 2\npanels:\n  - { text: a, w: full }')).toEqual([]);
  });

  it('a nested block is checked by its own schema, and cannot be an exhibit', () => {
    const bad = schemaErrors('panels:\n  - block: { type: chart, kind: bar, labels: [a], wat: 1 }');
    expect(bad.length).toBeGreaterThan(0);
    expect(schemaErrors('panels:\n  - block: { type: exhibit, panels: [] }').join('\n')).toMatch(/cannot hold a `exhibit` block/);
    expect(schemaErrors('panels:\n  - block: { type: nope }').join('\n')).toMatch(/Unknown block type "nope"/);
  });

  it('panels nest one level only', () => {
    const body = 'panels:\n  - panels:\n      - panels:\n          - { text: deep }';
    expect(schemaErrors(body).length).toBeGreaterThan(0);
  });

  it('a nested block keeps its own terse forms', () => {
    const d = doc('panels:\n  - block:\n      type: flow\n      edges: ["a -> b: reads"]\n      nodes: [{ id: a, label: Cart }, { id: b, label: Ledger }]');
    expect(validateDocument(d, 'tmp.md')).toEqual([]);
    const seg = d.segments[0] as { data: { panels: Array<{ block: { edges: unknown[] } }> } };
    expect(seg.data.panels[0]?.block.edges[0]).toEqual({ from: 'a', to: 'b', label: 'reads' });
  });
});

describe('exhibit lints', () => {
  it('a clean exhibit draws no warning', () => {
    expect(lintExhibits(doc(CHECKOUT), 'tmp.md')).toEqual([]);
  });

  it('a legend entry no card uses is an orphan', () => {
    const body = 'legend: [{ id: ai, label: A model reasons }, { id: code, label: Code decides }]\npanels:\n  - cards: [{ title: A, cat: ai }]';
    const w = lintExhibits(doc(body), 'tmp.md');
    expect(w.map((d) => d.code)).toEqual(['W_ORPHAN_NODE']);
    expect(w[0]?.message).toMatch(/legend entry "Code decides" is used by no card/);
  });

  it('an arrow with no panel on one side, and a bracket on one item, join nothing', () => {
    const w = lintExhibits(doc('panels:\n  - { text: a }\n  - { arrow: right }\n  - bracket: right\n    cards: [{ title: Only }]'), 'tmp.md');
    expect(w.map((d) => d.message).join('\n')).toMatch(/joins one item/);
    const tail = lintExhibits(doc('panels:\n  - { text: a }\n  - { arrow: right }'), 'tmp.md');
    expect(tail.map((d) => d.message).join('\n')).toMatch(/has no panel after it/);
  });

  it('two exhibits in a row with one composition repeat the rhythm', () => {
    const same = '```exhibit\npanels:\n  - cards: [{ title: A }]\n  - { arrow: right }\n  - { layout: grid, cards: [{ title: B }] }\n```\n';
    const two = parseDocument(`## One\n\n${same}\n## Two\n\n${same}`, 'tmp');
    const w = lintExhibits(two, 'tmp.md').filter((d) => d.code === 'W_LAYOUT_REPEAT');
    expect(w).toHaveLength(1);
    expect(w[0]?.message).toMatch(/same composition as the exhibit at line 3 \(cards:stack \| arrow \| cards:grid\)/);
  });

  it('a different lens between them is no repeat, but a third use of one composition is', () => {
    const a = '```exhibit\npanels:\n  - cards: [{ title: A }]\n```\n';
    const b = '```exhibit\npanels:\n  - hub: { title: Core }\n```\n';
    const md = [a, b, a, b, a].map((x, i) => `## S${i}\n\n${x}`).join('\n');
    const w = lintExhibits(parseDocument(md, 'tmp'), 'tmp.md').filter((d) => d.code === 'W_LAYOUT_REPEAT');
    expect(w).toHaveLength(1);
    expect(w[0]?.message).toMatch(/third exhibit with the composition/);
  });

  it('the signature names each panel content in order', () => {
    expect(
      exhibitSignature({
        panels: [{ cards: [], layout: 'chain' }, { arrow: 'down' }, { rows: [] }, { tone: 'dark', title: 'x' }, { block: { type: 'chart' } }],
      }),
    ).toBe('cards:chain | arrow | rows | head/dark | block:chart');
  });
});

describe('exhibit density', () => {
  it('past 36 cards an exhibit warns, naming the count', () => {
    const cards = Array.from({ length: 40 }, (_, i) => `      - { title: Card ${i} }`).join('\n');
    const w = lintDensity(doc(`panels:\n  - layout: grid\n    cols: 4\n    cards:\n${cards}`), 'tmp.md');
    expect(w.map((d) => d.message).join('\n')).toMatch(/40 cards/);
  });

  it('nested panels count toward the panel budget', () => {
    const inner = Array.from({ length: 12 }, (_, i) => `      - { text: p${i} }`).join('\n');
    const w = lintDensity(doc(`panels:\n  - panels:\n${inner}`), 'tmp.md');
    expect(w.map((d) => d.message).join('\n')).toMatch(/13 panels/);
  });
});
