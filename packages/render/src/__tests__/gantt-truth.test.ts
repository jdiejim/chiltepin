/**
 * The gantt draws what the schedule says: a bar as long as its span, every
 * bar inside the plot (a cut mark where it runs past the periods), one place
 * per flag, and a legend that names what is drawn — no more, no less.
 */

import { parse, type HTMLElement } from 'node-html-parser';
import { describe, expect, it } from 'vitest';
import { renderGantt } from '../blocks/gantt.js';

type Gantt = Parameters<typeof renderGantt>[0];

const P = ['Q1', 'Q2', 'Q3', 'Q4'];
const n = (el: HTMLElement | null | undefined, attr: string): number => Number(el?.getAttribute(attr));

/** The plot's left and right edges: the first and the last period hairline. */
function plot(root: HTMLElement): { left: number; right: number; width: number } {
  const xs = root.querySelectorAll('line[data-decorative]').map((l) => n(l, 'x1'));
  const width = Number((root.querySelector('.diagram-stage svg')?.getAttribute('viewBox') ?? '').split(' ')[2]);
  return { left: Math.min(...xs), right: Math.max(...xs), width };
}

/** Task `i`'s bar. */
const bar = (root: HTMLElement, i: number): HTMLElement | null => root.querySelector(`g[data-bp="tasks.${i}"] > rect`);
const cutsOf = (root: HTMLElement, i: number): string[] => root.querySelectorAll(`g[data-bp="tasks.${i}"] > path.gt-cut`).map((p) => p.querySelector('title')?.text ?? '');

describe('gantt bars are drawn to scale', () => {
  it('a span under one period is as wide as its share of the column', () => {
    const root = parse(
      renderGantt({
        periods: P,
        tasks: [
          { label: 'full', start: 1, span: 1 },
          { label: 'half', start: 1, span: 0.5 },
          { label: 'quarter', start: 1.5, span: 0.25 },
          { label: 'sliver', start: 2, span: 0.05 },
          { label: 'two', start: 0, span: 2 },
          { label: 'default', start: 3 },
        ],
      }),
    );
    // A column is 64 wide here; a bar is inset 4 at each end.
    expect([0, 1, 2, 3, 4, 5].map((i) => n(bar(root, i), 'width'))).toEqual([56, 24, 8, 4, 120, 56]);
    // The half bar starts where the full bar starts; the quarter bar starts mid-column.
    expect(n(bar(root, 1), 'x')).toBe(n(bar(root, 0), 'x'));
    expect(n(bar(root, 2), 'x')).toBe(n(bar(root, 0), 'x') + 32);
  });
});

describe('gantt bars stay inside the plot', () => {
  const html = renderGantt({
    periods: P,
    tasks: [
      { label: 'inside', start: 1, span: 2 },
      { label: 'past the end', start: 3, span: 4 },
      { label: 'after the chart', start: 6, span: 2 },
      { label: 'before the start', start: -1, span: 2 },
      { label: 'before the chart', start: -3, span: 2 },
      { label: 'both', start: -1, span: 9, kind: 'active' },
      { label: 'to the edge', start: 2, span: 2 },
    ],
  });
  const root = parse(html);
  const { left, right, width } = plot(root);

  it('every bar lies between the first and the last period line, on whole pixels', () => {
    for (let i = 0; i < 7; i++) {
      const x = n(bar(root, i), 'x');
      const w = n(bar(root, i), 'width');
      expect(Number.isInteger(x) && Number.isInteger(w), `tasks.${i}`).toBe(true);
      expect(w, `tasks.${i}`).toBeGreaterThanOrEqual(4);
      expect(x, `tasks.${i}`).toBeGreaterThanOrEqual(left);
      expect(x + w, `tasks.${i}`).toBeLessThanOrEqual(right);
      expect(x + w, `tasks.${i}`).toBeLessThanOrEqual(width);
    }
  });

  it('a bar that runs past the periods ends in a cut mark on that side', () => {
    expect(cutsOf(root, 0)).toEqual([]);
    expect(cutsOf(root, 6)).toEqual([]);
    expect(cutsOf(root, 1)).toEqual(['Runs past the last period']);
    expect(cutsOf(root, 2)).toEqual(['Runs past the last period']);
    expect(cutsOf(root, 3)).toEqual(['Starts before the first period']);
    expect(cutsOf(root, 4)).toEqual(['Starts before the first period']);
    expect(cutsOf(root, 5)).toEqual(['Starts before the first period', 'Runs past the last period']);
  });

  it('the cut mark sits between the bar and the plot edge, in the bar\'s stroke', () => {
    const mark = root.querySelector('g[data-bp="tasks.1"] > path.gt-cut');
    const b = bar(root, 1);
    const xs = [...(mark?.getAttribute('d') ?? '').matchAll(/[ML](-?\d+),/g)].map((m) => Number(m[1]));
    expect(Math.min(...xs)).toBeGreaterThan(n(b, 'x') + n(b, 'width'));
    expect(Math.max(...xs)).toBeLessThan(right);
    expect(mark?.getAttribute('stroke')).toBe(b?.getAttribute('stroke'));
    expect(root.querySelector('g[data-bp="tasks.5"] > path.gt-cut')?.getAttribute('stroke')).toBe('var(--accent)');
  });

  it('the legend says what the mark means, only when one is drawn', () => {
    expect(root.querySelector('.diagram-legend')?.text).toContain('runs past the chart');
    const plain = renderGantt({ periods: P, tasks: [{ label: 'a', start: 0, kind: 'done' }, { label: 'b', start: 1 }] });
    expect(plain).not.toContain('gt-cut');
    expect(plain).not.toContain('runs past the chart');
  });
});

describe('gantt lane marks never share a place', () => {
  /** Every flag label and the now pill, as `text@x,y`. */
  const places = (data: Gantt): string[] =>
    parse(renderGantt(data))
      .querySelectorAll('text.gt-flag, text.gt-now')
      .map((t) => `${t.getAttribute('x') ?? ''},${t.getAttribute('y') ?? ''}`);
  const TASKS = [{ label: 'A', start: 0 }];

  it('two flags on the `now` line take two lanes under the pill', () => {
    const at = places({ periods: P, tasks: TASKS, now: 2, milestones: [{ at: 2, label: 'Pilot opens' }, { at: 2, label: 'Freeze ends' }] });
    expect(at).toHaveLength(3);
    expect(new Set(at).size).toBe(3);
  });

  it('three flags on one date take three lanes', () => {
    const at = places({ periods: P, tasks: TASKS, milestones: [{ at: 2, label: 'One' }, { at: 2, label: 'Two' }, { at: 2, label: 'Three' }] });
    expect(new Set(at).size).toBe(3);
    // Lanes are 18 apart, and none is left empty.
    const ys = at.map((p) => Number(p.split(',')[1])).sort((a, b) => a - b);
    expect(ys.map((y) => y - (ys[0] ?? 0))).toEqual([0, 18, 36]);
  });

  it('flags far apart still share the first lane', () => {
    const at = places({ periods: P, tasks: TASKS, milestones: [{ at: 0.5, label: 'One' }, { at: 3, label: 'Two' }] });
    expect(new Set(at.map((p) => p.split(',')[1])).size).toBe(1);
  });
});

describe('gantt legend names what is drawn', () => {
  const labels = (data: Gantt): string[] =>
    parse(renderGantt(data))
      .querySelectorAll('.diagram-legend .lg-label')
      .map((l) => l.text);
  const LEGEND = [
    { label: 'Build', hue: 'blue' as const },
    { label: 'Vendor', hue: 'amber' as const },
  ];

  it('a category whose only bar is the active one is not in the legend: no bar wears its look', () => {
    expect(labels({ periods: P, legend: LEGEND, tasks: [{ label: 'A', start: 0, cat: 'Build', kind: 'active' }, { label: 'B', start: 1, cat: 'Vendor' }] })).toEqual([
      'Vendor',
      'in progress',
    ]);
  });

  it('one category alone still gets its legend: its name is printed nowhere else', () => {
    expect(labels({ periods: P, legend: LEGEND, tasks: [{ label: 'A', start: 0, cat: 'Build' }, { label: 'B', start: 1, cat: 'Build' }] })).toEqual(['Build']);
  });

  it('one kind alone needs no key', () => {
    expect(labels({ periods: P, tasks: [{ label: 'A', start: 0 }, { label: 'B', start: 1 }] })).toEqual([]);
  });
});
