/**
 * A chart kind reads its own fields. Data in a field the kind does not read
 * drew nothing: a `kind: bar` given `items` rendered an empty frame, and
 * `check` passed. Both the missing data and the unread field are errors that
 * name the fields the kind reads.
 */

import { describe, expect, it } from 'vitest';
import { parseDocument } from '../parser.js';
import { validateDocument } from '../validate.js';

function errors(body: string): string[] {
  const doc = parseDocument('```chart\n' + body.trim() + '\n```\n', 'tmp');
  return validateDocument(doc, 'tmp.md')
    .filter((d) => d.level === 'error')
    .map((d) => d.message);
}

describe('chart: fields per kind', () => {
  it('a bar chart given items is an error that names labels and series', () => {
    const errs = errors('kind: bar\nitems:\n  - { label: a, value: 1 }\n  - { label: b, value: 2 }').join('\n');
    expect(errs).toMatch(/kind: bar does not read `items` — it reads `labels`, `series`, `max`; `items` belongs to kind: donut/);
    expect(errs).toMatch(/kind: bar has nothing to draw — give it `series`/);
  });

  it('a bar chart with no kind is a bar chart, and reads series', () => {
    expect(errors('items:\n  - { label: a, value: 1 }').join('\n')).toMatch(/kind: bar does not read `items`/);
    expect(errors('labels: [a, b]\nseries:\n  - { label: n, values: [1, 2] }')).toEqual([]);
  });

  it('a donut given series is an error; given items it draws', () => {
    expect(errors('kind: donut\nlabels: [a]\nseries:\n  - { label: n, values: [1] }').join('\n')).toMatch(
      /kind: donut does not read `labels`/,
    );
    expect(errors('kind: donut\nitems:\n  - { label: a, value: 3 }')).toEqual([]);
  });

  it('a kind with two inputs takes either one', () => {
    expect(errors('kind: histogram\nvalues: [1, 2, 2, 3]')).toEqual([]);
    expect(errors('kind: histogram\nlabels: [0-1, 1-2]\nseries:\n  - { label: n, values: [3, 4] }')).toEqual([]);
    expect(errors('kind: bell\nmean: 10\nsd: 2')).toEqual([]);
    expect(errors('kind: bell\nmean: 10').join('\n')).toMatch(/give it `values`, or `mean` \+ `sd`/);
    expect(errors('kind: scatter\npoints:\n  - { x: 1, y: 2 }')).toEqual([]);
  });

  it('chrome fields are free on every kind', () => {
    expect(errors('kind: pie\ntitle: Share\nlede: One line.\nunit: "%"\nitems:\n  - { label: a, value: 3 }')).toEqual([]);
  });
});
