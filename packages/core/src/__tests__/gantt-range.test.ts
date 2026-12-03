/**
 * A gantt bar outside the periods draws off the chart: the row looks empty,
 * or the bar seems to end at the last period. The schema already refused a
 * band, a milestone, and `now` past the last period; a task gets the same
 * check.
 */

import { describe, expect, it } from 'vitest';
import { parseDocument } from '../parser.js';
import { validateDocument } from '../validate.js';

function errors(body: string): string[] {
  const doc = parseDocument('```gantt\n' + body + '\n```\n', 'g');
  return validateDocument(doc, 'g.md')
    .filter((d) => d.level === 'error')
    .map((d) => d.message);
}

const PERIODS = 'periods: [Q1, Q2, Q3, Q4]\n';

describe('gantt: a task must sit inside the periods', () => {
  it('accepts bars that start and end inside the range, whole or fractional', () => {
    expect(errors(PERIODS + 'tasks:\n  - { label: A, start: 0, span: 4 }\n  - { label: B, start: 3 }\n  - { label: C, start: 1.5, span: 0.5 }\n  - { label: D }')).toEqual([]);
  });

  it('refuses a bar that starts past the last period', () => {
    const found = errors(PERIODS + 'tasks:\n  - { label: Late, start: 6, span: 2 }');
    expect(found).toHaveLength(1);
    expect(found[0]).toContain('tasks.0.start');
    expect(found[0]).toContain('the bar starts past the last period');
  });

  it('refuses a bar that ends past the last period, and names the field to change', () => {
    const spanned = errors(PERIODS + 'tasks:\n  - { label: Long, start: 3, span: 4 }');
    expect(spanned).toHaveLength(1);
    expect(spanned[0]).toContain('tasks.0.span');
    expect(spanned[0]).toContain('7 is past the last period');
  });

  it('refuses a bar that starts before the first period', () => {
    const found = errors(PERIODS + 'tasks:\n  - { label: Early, start: -3 }');
    expect(found).toHaveLength(1);
    expect(found[0]).toContain('-3 is before the first period');
  });

  it('leaves a group row and a chart with no periods alone', () => {
    expect(errors(PERIODS + 'tasks:\n  - { label: Platform, group: true }\n  - { label: A, start: 1 }')).toEqual([]);
    expect(errors('tasks:\n  - { label: A, start: 9, span: 9 }')).toEqual([]);
  });
});
