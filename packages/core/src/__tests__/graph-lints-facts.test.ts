/**
 * Two graph-lint false positives (`graphLints.ts`). A false positive is a
 * bug: the writer deletes a line the diagram needs.
 *
 * - `W_DUP_EDGE` compared `from`, `to` and the label only. The same hop at
 *   two steps of a request, or drawn solid and then dashed, is two facts.
 * - `W_ERROR_INTO_SUCCESS` told the writer to move an error edge away from
 *   an end that reads as a failure, when a plain edge reached that end too.
 */

import { describe, expect, it } from 'vitest';
import { lintGraphs } from '../graphLints.js';
import { parseDocument } from '../parser.js';

const fence = (type: string, body: string) => '```' + type + '\n' + body + '\n```\n';
const codes = (md: string, code: string) => lintGraphs(parseDocument(md, 't'), 't.md').filter((d) => d.code === code);

describe('W_DUP_EDGE', () => {
  const NODES = 'nodes:\n  - api: Orders API\n  - cache: Redis cache\n  - db: orders-db\nedges:\n';

  it('is silent for the same hop at two steps of a request', () => {
    const md = fence('block', NODES + '  - 1. api -> cache: read\n  - 2. api -> db: query\n  - 3. api -> cache: read');
    expect(codes(md, 'W_DUP_EDGE')).toEqual([]);
  });

  it('is silent for a solid and a dashed edge between the same nodes', () => {
    expect(codes(fence('block', NODES + '  - api -> cache\n  - api --> cache'), 'W_DUP_EDGE')).toEqual([]);
    expect(codes(fence('flow', 'nodes: [Receive, Ship]\nedges:\n  - Receive -> Ship: ok\n  - Receive -x-> Ship: ok'), 'W_DUP_EDGE')).toEqual([]);
  });

  it('still flags the same step written twice, and names the step', () => {
    const md = fence('block', NODES + '  - 1. api -> cache: read\n  - 1. api -> cache: read');
    const d = codes(md, 'W_DUP_EDGE');
    expect(d.map((x) => x.message)).toEqual(['block: the edge `1. api -> cache: read` is written twice']);
    expect(d[0]?.line).toBe(8);
  });

  it('still flags the same dashed edge written twice', () => {
    const d = codes(fence('block', NODES + '  - api --> cache\n  - api --> cache'), 'W_DUP_EDGE');
    expect(d.map((x) => x.message)).toEqual(['block: the edge `api --> cache` is written twice']);
  });

  it('still flags a plain copy, as before', () => {
    const d = codes(fence('block', NODES + '  - api -> db\n  - api -> db: reads\n  - api -> db'), 'W_DUP_EDGE');
    expect(d.map((x) => x.message)).toEqual(['block: the edge `api -> db` is written twice']);
  });
});

describe('W_ERROR_INTO_SUCCESS', () => {
  const flow = (bad: string, edges: string) =>
    fence(
      'flow',
      'nodes:\n  - { id: s, kind: start, label: Order placed }\n  - { id: pay, label: Charge card }\n  - { id: rev, label: Manual review }\n' +
        `  - { id: ok, kind: end, label: Order confirmed }\n  - { id: bad, kind: end, label: ${bad} }\nedges:\n` +
        edges,
    );
  const MIXED = '  - s -> pay\n  - pay -> ok\n  - pay -x-> bad\n  - s -> rev\n  - rev -> bad: timed out';

  it.each(['Order cancelled', 'Order rejected', 'Payment failed', 'Request timed out'])(
    'is silent when an error edge and a plain edge both reach the failure end "%s"',
    (label) => {
      expect(codes(flow(label, MIXED), 'W_ERROR_INTO_SUCCESS')).toEqual([]);
    },
  );

  it('still flags an error edge that joins the success end', () => {
    const d = codes(flow('Order cancelled', '  - s -> pay\n  - pay -> ok\n  - s -x-> ok\n  - pay -x-> bad'), 'W_ERROR_INTO_SUCCESS');
    expect(d.map((x) => x.message)).toEqual([
      'flow: the error edge `s -x-> ok` joins the end "Order confirmed", which the other paths reach as success',
    ]);
  });

  it('still flags an error edge that joins an end with a neutral name', () => {
    const d = codes(flow('Archived', MIXED), 'W_ERROR_INTO_SUCCESS');
    expect(d.map((x) => x.message)).toEqual([
      'flow: the error edge `pay -x-> bad` joins the end "Archived", which the other paths reach as success',
    ]);
  });

  it('still flags a failure end that no error edge reaches', () => {
    const d = codes(flow('Order cancelled', '  - s -> pay\n  - pay -> ok\n  - s -> bad'), 'W_ERROR_INTO_SUCCESS');
    expect(d.map((x) => x.message)).toEqual([
      'flow: the end "Order cancelled" reads as a failure, but no error edge reaches it, so it draws as the happy path',
    ]);
  });
});
