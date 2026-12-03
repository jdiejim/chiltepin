/**
 * A chart prints the numbers the author wrote: no unit the data does not
 * name, no small value rounded to "0", and no value dropped because the
 * `labels` list is shorter than a series.
 */

import { parse, type HTMLElement } from 'node-html-parser';
import { describe, expect, it } from 'vitest';
import { renderChart } from '../blocks/chart.js';
import { axisFormat, compactNum, exactNum, groupNum, valueFormat, zeroScale } from '../blocks/chartScale.js';

/** The text of every `<text>` in the drawing, tooltips left out. */
function texts(html: string): string[] {
  const svg = parse(html).querySelector('.diagram-stage svg') ?? parse(html);
  for (const t of svg.querySelectorAll('title')) t.remove();
  return svg.querySelectorAll('text').map((t) => t.text);
}

const num = (el: HTMLElement | undefined, attr: string): number => Number(el?.getAttribute(attr));

describe('waterfall: the unit is the author\'s', () => {
  const BRIDGE = [
    { label: 'Revenue 2025', value: 100 },
    { label: 'Churn', value: -15 },
  ];

  it('prints no unit when the chart names none', () => {
    const html = renderChart({ kind: 'waterfall', items: BRIDGE });
    expect(texts(html)).toEqual(expect.arrayContaining(['100', '−15', '85']));
    expect(html).not.toMatch(/\bms\b/);
  });

  it('prints the unit the chart names, a word unit after a space', () => {
    expect(texts(renderChart({ kind: 'waterfall', unit: 'ms', items: BRIDGE }))).toEqual(expect.arrayContaining(['100 ms', '−15 ms', '85 ms']));
    expect(texts(renderChart({ kind: 'waterfall', unit: '%', items: BRIDGE }))).toEqual(expect.arrayContaining(['100%', '85%']));
  });

  it('a budget chip and cap line carry no invented unit either', () => {
    const html = renderChart({ kind: 'waterfall', budget: 80, items: BRIDGE });
    expect(texts(html)).toEqual(expect.arrayContaining(['5 over', 'budget: 80']));
  });
});

describe('small values keep their digits', () => {
  it('a value below the rounding step never prints as 0', () => {
    expect(groupNum(0.004)).toBe('0.004');
    expect(groupNum(-0.0035)).toBe('−0.0035');
    expect(groupNum(0.0000002, 6)).toBe('0.0000002');
    expect(compactNum(0.001, '%')).toBe('0.001%');
    expect(exactNum(0.004, ' ms')).toBe('0.004 ms');
    // Zero is still zero, and ordinary values are as they were.
    expect(groupNum(0)).toBe('0');
    expect(groupNum(0.25)).toBe('0.25');
    expect(groupNum(1234.567)).toBe('1,234.57');
  });

  it('a bar chart of error rates labels each bar with its value, not "0"', () => {
    const html = renderChart({ kind: 'bar', labels: ['a', 'b', 'c'], series: [{ label: 'error rate', values: [0.001, 0.004, 0.003] }] });
    const root = parse(html);
    expect(root.querySelectorAll('g[data-bl="series"] text').map((t) => t.text)).toEqual(['0.001', '0.004', '0.003']);
    expect(root.querySelector('g[data-bp="series.0.values.1"] title')?.text).toContain('0.004');
  });

  it('a value label is one decimal finer than the axis step', () => {
    const fine = valueFormat(zeroScale(0, 0.018).ticks);
    expect([0.012, 0.018, 0.015].map(fine)).toEqual(['0.012', '0.018', '0.015']);
    // A whole-number axis keeps two decimals at most, as before.
    const whole = valueFormat(zeroScale(0, 240).ticks, 'ms');
    expect(whole(12.345)).toBe('12.35ms');
    expect(whole(240)).toBe('240ms');
  });

  it('a scale of millionths keeps its ticks and its bars', () => {
    const scale = zeroScale(0, 2e-7);
    expect(scale.hi).toBeGreaterThan(0);
    expect(new Set(scale.ticks).size).toBe(scale.ticks.length);
    expect(scale.ticks.map(axisFormat(scale.ticks))).toEqual(['0', '0.00000005', '0.0000001', '0.00000015', '0.0000002']);
    const root = parse(renderChart({ kind: 'bar', labels: ['a', 'b'], series: [{ label: 's', values: [1e-7, 2e-7] }] }));
    const bars = root.querySelectorAll('g[data-bl="series"] rect');
    expect(num(bars[1], 'height')).toBeCloseTo(num(bars[0], 'height') * 2, 0);
    expect(num(bars[0], 'height')).toBeGreaterThan(50);
  });

  it('ordinary scales are unchanged', () => {
    expect(zeroScale(0, 240).ticks).toEqual([0, 50, 100, 150, 200, 250]);
    expect(zeroScale(-7, 5).ticks).toEqual([-7.5, -5, -2.5, 0, 2.5, 5]);
    expect(zeroScale(0, 0.55).ticks).toEqual([0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6]);
  });
});

describe('a series longer than `labels` keeps every value', () => {
  const DATA = { labels: ['a', 'b'], series: [{ label: 's', values: [5, 6, 7, 8] }] };

  it.each(['bar', 'line', 'area', 'stacked'] as const)('%s draws the values past the last label, under their position', (kind) => {
    const html = renderChart({ kind, ...DATA });
    const root = parse(html);
    const marks = kind === 'bar' || kind === 'stacked' ? root.querySelectorAll('g[data-bl="series"] rect') : root.querySelectorAll('g[data-bl="series"] circle');
    expect(marks).toHaveLength(4);
    expect(root.querySelectorAll('g[data-bl="labels"] text').map((t) => t.text)).toEqual(['a', 'b', '3', '4']);
    // The axis holds the largest value, not only the labelled ones.
    expect(texts(html)).toContain('8');
  });

  it('labels and series of one length draw as before', () => {
    const html = renderChart({ kind: 'bar', labels: ['a', 'b'], series: [{ label: 's', values: [5, 6] }] });
    const root = parse(html);
    expect(root.querySelectorAll('g[data-bl="series"] rect')).toHaveLength(2);
    expect(root.querySelectorAll('g[data-bl="labels"] text').map((t) => t.text)).toEqual(['a', 'b']);
  });
});
