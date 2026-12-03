/**
 * Valid data never breaks a page: a word that happens to name a member of
 * `Object.prototype` is an ordinary word, an empty id is an id, and a flat or
 * empty data set still has a finite drawing.
 */

import { describe, expect, it } from 'vitest';
import { parseDocument } from 'chiltepin-core';
import { dagreKey } from '../blocks/autoLayout.js';
import { renderBlock } from '../blocks/blockGraph.js';
import { renderCluster } from '../blocks/cluster.js';
import { renderDfd } from '../blocks/dfd.js';
import { renderFelogic } from '../blocks/felogic.js';
import { renderFlow } from '../blocks/flow.js';
import { renderPercentiles } from '../blocks/percentiles.js';
import { renderState } from '../blocks/state.js';
import { renderTable } from '../blocks/table.js';
import { renderTiming } from '../blocks/timing.js';
import { renderUml } from '../blocks/uml.js';
import { flatSpan } from '../blocks/chartScale.js';
import { renderDocument } from '../document.js';
import { nodeSkin } from '../svg/blockStyle.js';
import { wordTable } from '../wordTable.js';

const PROTO_WORDS = ['constructor', 'toString', 'valueOf', '__proto__', 'hasOwnProperty'];

/** No coordinate, size or viewBox in `html` is NaN or infinite. */
function finite(html: string): void {
  expect(html).not.toMatch(/="[^"]*(NaN|Infinity)[^"]*"/);
}

describe('a word that names an Object member is an ordinary word', () => {
  it('a table of words: every own word, no inherited one', () => {
    const t = wordTable({ yes: 1 });
    expect(t['yes']).toBe(1);
    for (const w of PROTO_WORDS) expect(t[w], w).toBeUndefined();
  });

  it.each(PROTO_WORDS)('a check column prints "%s" as text', (word) => {
    const html = renderTable({ columns: ['Member', { label: 'Has it', type: 'check' }], rows: [['a', 'yes'], ['b', word]], foot: ['', word] });
    expect(html.match(/t-chk t-yes/g)).toHaveLength(1);
    // `__proto__` is also Markdown for a bold "proto"; either way it is text.
    const shown = word === '__proto__' ? '<strong>proto</strong>' : word;
    expect(html.split(`>${shown}</td>`)).toHaveLength(3);
  });

  it('the whole page renders (it used to fail on one cell)', () => {
    const md = ['```table', 'columns:', '  - Member', '  - { label: Own, type: check }', 'rows:', '  - [length, yes]', '  - [constructor, constructor]', '```'].join('\n');
    expect(renderDocument(parseDocument(md, 'x'))).toContain('>constructor</td>');
  });

  it.each(PROTO_WORDS)('a node `kind: %s` is an unknown kind: a plain node with the word as its chip', (word) => {
    expect(nodeSkin(word)).toEqual(nodeSkin('billing') === undefined ? undefined : { ...nodeSkin('billing'), chip: word.toUpperCase() });
    const nodes = [
      { id: 'a', col: 1, row: 1, name: 'A', kind: word },
      { id: 'b', col: 2, row: 1, name: 'B' },
    ];
    const edges = [{ from: 'a', to: 'b' }];
    for (const html of [renderBlock({ nodes, edges }), renderFelogic({ nodes, edges }), renderCluster({ clusters: [{ id: 'c', label: 'C' }], services: [{ id: 'a', cluster: 'c', label: 'A', kind: word }] })]) {
      expect(html).toContain('<svg');
      expect(html).not.toContain('[object');
      expect(html).not.toContain('native code');
      finite(html);
    }
  });
});

describe('any id lays out', () => {
  it('only an id dagre cannot hold changes its key', () => {
    for (const id of ['api', 'orders-db', '1', 'Order', 'a b']) expect(dagreKey(id)).toBe(id);
    const keys = ['', ...PROTO_WORDS].map(dagreKey);
    expect(new Set(keys).size).toBe(keys.length);
    for (const k of keys) expect(k in Object.prototype || k === '').toBe(false);
  });

  it.each(['', ...PROTO_WORDS])('a node with the id "%s" is laid out with the others', (id) => {
    const flow = renderFlow({ nodes: [{ id, label: 'Start', kind: 'start' }, { id: 'b', label: 'Work' }, { id: 'c', label: 'End', kind: 'end' }], edges: [{ from: id, to: 'b' }, { from: 'b', to: 'c' }] });
    const dfd = renderDfd({ nodes: [{ id, kind: 'external', name: 'Shop' }, { id: 'p', kind: 'process', name: 'Validate' }], edges: [{ from: id, to: 'p', label: 'order' }] });
    const state = renderState({ states: [{ id, name: 'Draft' }, { id: 'r', name: 'Review' }], transitions: [{ from: id, to: 'r', event: 'submit' }] });
    const uml = renderUml({ classes: [{ id, name: 'Order', attrs: ['id: UUID'] }, { id: 'i', name: 'Item' }], rels: [{ from: id, to: 'i', kind: 'composition' }] });
    for (const [name, html] of [['flow', flow], ['dfd', dfd], ['state', state], ['uml', uml]] as const) {
      expect(html, name).toContain('<svg');
      finite(html);
    }
    // The node is drawn, and so is the edge that leaves it.
    expect(flow).toContain('>Start<');
    expect(flow).toContain('data-bp="edges.0"');
    expect(uml).toContain('>Order<');
    expect(uml).toContain('data-bp="rels.0"');
  });
});

describe('flat and empty data still have a finite drawing', () => {
  it('a flat extent opens a window as wide as its value', () => {
    expect(flatSpan(0, 0)).toBe(1);
    expect(flatSpan(5, 5)).toBe(5);
    expect(flatSpan(-3, -3)).toBe(3);
    expect(flatSpan(2, 10)).toBe(8);
  });

  it('percentiles of an endpoint with no traffic (every value 0)', () => {
    const html = renderPercentiles({ unit: 'ms', rows: [{ label: 'GET /x', p50: 0, p90: 0, p95: 0, p99: 0, max: 0 }] });
    finite(html);
    expect(html).toContain('>GET /x<');
  });

  it('percentiles where every row holds one value', () => {
    finite(renderPercentiles({ unit: 'ms', rows: [{ label: 'a', p50: 7, p90: 7, p95: 7, p99: 7 }] }));
  });

  it('a timing lane that is one instant', () => {
    finite(renderTiming({ lanes: [{ label: 'A', states: [{ state: 'on', from: 0, to: 0 }] }] }));
    const html = renderTiming({ lanes: [{ label: 'A', states: [{ state: 'on', from: 5, to: 5 }] }] });
    finite(html);
    expect(html).toContain('>A<');
  });

  it('a class diagram with no classes', () => {
    for (const data of [{}, { classes: [], rels: [] }, { rels: [{ from: 'a', to: 'b', kind: 'association' as const }] }]) {
      const html = renderUml(data);
      finite(html);
      expect(html).toMatch(/viewBox="0 0 \d+ \d+"/);
    }
  });
});
